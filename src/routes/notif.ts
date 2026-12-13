import { Hono } from 'hono';
import type { Env } from '../db';
import { sql } from '../db';
import { getLang } from '../i18n';
import { dapatkanVapid, dapatkanTokenNotif, hantarTelegram } from '../notif';
import { binaPengumuman, teksPengumumanMs, teksPengumumanEn } from '../suara';
import { janaGoogle, keBase64 } from '../suara_tts';

export const notifRoute = new Hono<{ Bindings: Env }>();

// Service worker untuk Web Push. Mesti dihidang dari akar domain (/sw.js)
// supaya skopnya meliputi seluruh app. Ia hanya menerima mesej push dan
// memaparkan notifikasi (bunyi + getar); tiada caching halaman.
const SW_JS = `
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
function catat(url, e, d) {
  var m = /\\/giliran\\/status\\/(\\d+)/.exec(url || '');
  if (!m) return Promise.resolve();
  return fetch('/giliran/status/' + m[1] + '/diag', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e: e, d: d }) }).catch(function () {});
}
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) {}
  var papar = self.registration.showNotification(d.tajuk || 'Klinik', {
    body: d.mesej || '',
    tag: d.tag || 'giliran',
    renotify: true,
    requireInteraction: true,
    vibrate: [400, 150, 400, 150, 800],
    data: { url: d.url || '/' }
  }).then(function () { return catat(d.url, 'sw_push', 'notifikasi dipaparkan'); }, function (err) { return catat(d.url, 'sw_push', 'gagal papar ' + (err && err.name)); });
  e.waitUntil(papar);
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(catat(url, 'sw_klik', 'notifikasi diketuk').then(function () { return self.clients.matchAll({ type: 'window', includeUncontrolled: true }); }).then(function (senarai) {
    for (var i = 0; i < senarai.length; i++) {
      if (senarai[i].url.indexOf('/giliran/status/') !== -1 || senarai[i].url.indexOf('/p/') !== -1) return senarai[i].focus();
    }
    return self.clients.openWindow(url);
  }));
});
`;

notifRoute.get('/sw.js', (c) => {
  return new Response(SW_JS, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Service-Worker-Allowed': '/',
      'Cache-Control': 'no-store',
    },
  });
});

// Maklumat untuk tiket ini: kunci awam VAPID (untuk melanggan push) + pautan
// Telegram (kalau bot sudah disambung di Tetapan) + status langganan semasa.
notifRoute.get('/giliran/status/:id/notif-info', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (isNaN(id)) return c.json({ error: 'tidak_sah' }, 400);
  const db = sql(c.env);
  const rows = await db`SELECT id, no_telefon, status FROM pesakit_giliran WHERE id = ${id}`;
  if (!rows.length) return c.json({ error: 'tiada_rekod' }, 404);
  const giliran = rows[0] as any;

  const vapid = await dapatkanVapid(db);
  const tet = ((await db`SELECT telegram_bot_token, telegram_bot_username FROM tetapan_klinik WHERE id = 1`)[0] || {}) as any;

  let telegram: string | null = null;
  let telegramSambung = false;
  if (tet.telegram_bot_token && tet.telegram_bot_username) {
    const token = await dapatkanTokenNotif(db, id);
    telegram = `https://t.me/${tet.telegram_bot_username}?start=${token}`;
    let ada = await db`SELECT 1 FROM notif_langganan WHERE giliran_id = ${id} AND jenis = 'telegram' LIMIT 1`;
    if (!ada.length) {
      // Pesakit ini pernah sambung Telegram pada lawatan lepas → sambungkan
      // tiket baharu secara automatik, tak payah tekan Start lagi.
      const profil = await db`SELECT telegram_chat_id FROM pesakit_profil WHERE no_telefon = ${giliran.no_telefon} AND telegram_chat_id IS NOT NULL LIMIT 1`;
      if (profil.length) {
        await db`INSERT INTO notif_langganan (giliran_id, jenis, chat_id, bahasa) VALUES (${id}, 'telegram', ${(profil[0] as any).telegram_chat_id}, ${getLang(c)}) ON CONFLICT (giliran_id, chat_id) WHERE jenis = 'telegram' DO NOTHING`;
        ada = [1] as any;
      }
    }
    telegramSambung = ada.length > 0;
  }

  const push = await db`SELECT 1 FROM notif_langganan WHERE giliran_id = ${id} AND jenis = 'push' LIMIT 1`;
  return c.json({ vapid: vapid.publicKey, telegram, telegramSambung, pushAktif: push.length > 0, status: giliran.status });
});

// Pelayar pesakit hantar langganan push (endpoint + kunci) untuk tiket ini.
notifRoute.post('/giliran/status/:id/push', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (isNaN(id)) return c.json({ error: 'tidak_sah' }, 400);
  const sub = (await c.req.json().catch(() => null)) as any;
  const endpoint = String(sub?.endpoint || '');
  const p256dh = String(sub?.keys?.p256dh || '');
  const auth = String(sub?.keys?.auth || '');
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
    return c.json({ error: 'langganan_tidak_sah' }, 400);
  }
  const db = sql(c.env);
  const ada = await db`SELECT 1 FROM pesakit_giliran WHERE id = ${id}`;
  if (!ada.length) return c.json({ error: 'tiada_rekod' }, 404);
  await db`
    INSERT INTO notif_langganan (giliran_id, jenis, endpoint, p256dh, auth, bahasa)
    VALUES (${id}, 'push', ${endpoint}, ${p256dh}, ${auth}, ${getLang(c)})
    ON CONFLICT (giliran_id, endpoint) WHERE jenis = 'push' DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, bahasa = EXCLUDED.bahasa
  `;
  return c.json({ ok: true });
});

// Webhook bot Telegram. Dipasang oleh admin di Tetapan (setWebhook dengan
// secret_token) — permintaan tanpa token rahsia yang betul ditolak.
notifRoute.post('/telegram/webhook', async (c) => {
  const db = sql(c.env);
  const tet = ((await db`SELECT telegram_bot_token, telegram_rahsia FROM tetapan_klinik WHERE id = 1`)[0] || {}) as any;
  if (!tet.telegram_bot_token || !tet.telegram_rahsia) return c.text('tidak aktif', 404);
  if (c.req.header('X-Telegram-Bot-Api-Secret-Token') !== tet.telegram_rahsia) return c.text('dilarang', 403);

  const update = (await c.req.json().catch(() => null)) as any;
  const mesej = update?.message;
  const chatId = mesej?.chat?.id;
  if (chatId === undefined || chatId === null) return c.json({ ok: true });
  const teks = String(mesej?.text || '').trim();
  const balas = (t: string) => hantarTelegram(tet.telegram_bot_token, String(chatId), t);

  const padan = teks.match(/^\/start(?:@\w+)?\s+([A-Za-z0-9]{8,64})$/);
  if (padan) {
    const rows = await db`SELECT id, no_giliran, no_telefon FROM pesakit_giliran WHERE notif_token = ${padan[1]}`;
    if (!rows.length) {
      await balas('Pautan ini tidak sah atau sudah tamat. Sila tekan butang Telegram di skrin tiket giliran anda sekali lagi.\nThis link is invalid or expired. Please tap the Telegram button on your queue ticket again.');
    } else {
      const g = rows[0] as any;
      await db`INSERT INTO notif_langganan (giliran_id, jenis, chat_id, bahasa) VALUES (${g.id}, 'telegram', ${String(chatId)}, 'bm') ON CONFLICT (giliran_id, chat_id) WHERE jenis = 'telegram' DO NOTHING`;
      // Ingat Telegram pesakit ini untuk lawatan akan datang (ikut no. telefon).
      await db`UPDATE pesakit_profil SET telegram_chat_id = ${String(chatId)} WHERE no_telefon = ${g.no_telefon}`;
      await balas(`✅ Berjaya! Anda akan dimaklumkan di sini bila No. ${g.no_giliran} hampir tiba dan bila dipanggil. Anda boleh tutup skrin tiket.\n\n✅ Done! You will be notified here when No. ${g.no_giliran} is almost up and when you are called.`);
    }
  } else {
    await balas('Hai! Untuk terima notifikasi giliran, buka tiket giliran anda di laman klinik dan tekan butang Telegram.\nHi! To get queue notifications, open your queue ticket on the clinic page and tap the Telegram button.');
  }
  return c.json({ ok: true });
});

// Diagnostik ringkas: halaman tiket melaporkan apa yang berlaku di telefon
// pesakit (bunyi dibuka kunci? loceng/suara berjaya atau ralat apa?) supaya
// punca "senyap" boleh dilihat terus tanpa meneka. Tiada data peribadi
// (hanya jenis acara + User-Agent); had 80 baris untuk setiap tiket.
// Fail audio pengumuman giliran (loceng + suara) — dimainkan melalui elemen
// <audio> di telefon pesakit kerana speechSynthesis disenyapkan oleh suis senyap
// iPhone. Kandungan hanya bergantung pada bahasa + nombor, jadi boleh di-cache.
function hidangWav(c: any, bilikMentah: string | undefined) {
  const bahasa = c.req.param('bahasa') === 'en' ? 'en' : 'ms';
  const no = Number(c.req.param('no'));
  let bilik: number | undefined;
  if (bilikMentah !== undefined) {
    if (!/^[1-9]$/.test(bilikMentah)) return c.text('Bilik tidak sah', 404);
    bilik = Number(bilikMentah);
  }
  const wav = binaPengumuman(bahasa, no, bilik);
  if (!wav) return c.text('Nombor tidak sah', 404);
  return new Response(wav, { headers: { 'Content-Type': 'audio/wav', 'Content-Length': String(wav.length), 'Cache-Control': 'public, max-age=86400' } });
}
notifRoute.get('/giliran/suara/:bahasa/:no', (c) => hidangWav(c, undefined));
notifRoute.get('/giliran/suara/:bahasa/:no/:bilik', (c) => hidangWav(c, c.req.param('bilik')));

// Suara perempuan Melayu untuk pengumuman (iPhone dan telefon tanpa suara Melayu):
// sebutan "Nombor N, sila masuk bilik rawatan." diambil sekali daripada
// perkhidmatan TTS Google Translate (percuma, tanpa kunci) lalu disimpan dalam
// pangkalan data — selepas itu tiada panggilan keluar lagi. Hanya ayat tetap
// dihantar ke Google; nama/data pesakit TIDAK dihantar. Jika Google gagal, halaman
// tiket jatuh balik ke suara espeak (/giliran/suara/...). Klinik berbilik banyak:
// "...bilik rawatan dua." disimpan berasingan untuk setiap pasangan nombor+bilik.
async function hidangSuaraMs(c: any, bilikMentah: string | undefined, bahasa: 'ms' | 'en' = 'ms') {
  const no = Number(c.req.param('no'));
  let bilik: number | undefined;
  if (bilikMentah !== undefined) {
    if (!/^[1-9]$/.test(bilikMentah)) return c.text('Bilik tidak sah', 404);
    bilik = Number(bilikMentah);
  }
  const teks = bahasa === 'en' ? teksPengumumanEn(no, bilik) : teksPengumumanMs(no, bilik);
  if (!teks) return c.text('Nombor tidak sah', 404);
  const db = sql(c.env);
  const kunci = (bahasa === 'en' ? 'en-google-v1/' : no >= 100 ? 'ms-google-v2/' : 'ms-google-v1/') + no + (bilik ? '/b' + bilik : '');
  let b64: string | null = null;
  try {
    const r = await db`SELECT mp3_b64 FROM suara_cache WHERE kunci = ${kunci}`;
    if (r.length) b64 = (r[0] as any).mp3_b64 as string;
  } catch {}
  if (!b64) {
    try {
      const { bytes } = await janaGoogle(teks, 1, bahasa);
      b64 = keBase64(bytes);
      try { await db`INSERT INTO suara_cache (kunci, mp3_b64) VALUES (${kunci}, ${b64}) ON CONFLICT (kunci) DO NOTHING`; } catch {}
    } catch (e: any) {
      return c.text('Suara tidak tersedia: ' + String(e?.message || e).slice(0, 100), 502);
    }
  }
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Response(u8, { headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(u8.length), 'Cache-Control': 'public, max-age=86400' } });
}
notifRoute.get('/giliran/suara-ms/:no', (c) => hidangSuaraMs(c, undefined));
notifRoute.get('/giliran/suara-ms/:no/:bilik', (c) => hidangSuaraMs(c, c.req.param('bilik')));
// Versi English (suara perempuan Google yang jelas, ganti suara robot espeak).
notifRoute.get('/giliran/suara-en/:no', (c) => hidangSuaraMs(c, undefined, 'en'));
notifRoute.get('/giliran/suara-en/:no/:bilik', (c) => hidangSuaraMs(c, c.req.param('bilik'), 'en'));

notifRoute.post('/giliran/status/:id/diag', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (isNaN(id)) return c.json({ ok: false }, 400);
  let b: any = null;
  try { b = await c.req.json(); } catch { return c.json({ ok: false }, 400); }
  const acara = String((b && b.e) || '').slice(0, 40);
  const butiran = String((b && b.d) || '').slice(0, 300);
  if (!acara) return c.json({ ok: false }, 400);
  const ua = (c.req.header('user-agent') || '').slice(0, 160);
  const db = sql(c.env);
  const ada = await db`SELECT 1 FROM pesakit_giliran WHERE id = ${id}`;
  if (!ada.length) return c.json({ ok: false }, 404);
  const bil = await db`SELECT count(*)::int AS n FROM diag_tiket WHERE giliran_id = ${id}`;
  if (((bil[0] as any).n as number) >= 80) return c.json({ ok: true });
  await db`INSERT INTO diag_tiket (giliran_id, acara, butiran, ua) VALUES (${id}, ${acara}, ${butiran}, ${ua})`;
  return c.json({ ok: true });
});
