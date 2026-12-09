// Notifikasi panggilan giliran — supaya pesakit tahu giliran mereka walaupun
// skrin tiket sudah ditutup. Dua saluran, kedua-duanya percuma:
//   1. Web Push  — notifikasi telefon (bunyi + getar) melalui service worker.
//   2. Telegram  — mesej daripada bot klinik (token bot disimpan di Tetapan admin).
import { buildPushPayload, type PushSubscription } from '@block65/webcrypto-web-push';
import { sql, type Env } from './db';
import { bilikSah, labelBilik } from './bilik';

type Db = ReturnType<typeof sql>;

function kePangkalan64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function daripada64Url(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Kunci VAPID (pengenalan pelayan untuk Web Push) dijana SEKALI sahaja pada
// permintaan pertama, lalu disimpan dalam DB. Kunci persendirian tak pernah
// dihantar ke pelayar.
export async function dapatkanVapid(db: Db): Promise<{ publicKey: string; privateKey: string }> {
  const baca = async () => {
    const rows = await db`SELECT vapid_public, vapid_private FROM tetapan_klinik WHERE id = 1`;
    const r = rows[0] as any;
    return r?.vapid_public && r?.vapid_private ? { publicKey: r.vapid_public as string, privateKey: r.vapid_private as string } : null;
  };
  const ada = await baca();
  if (ada) return ada;

  const pasangan = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', pasangan.privateKey)) as JsonWebKey;
  const x = daripada64Url(jwk.x!);
  const y = daripada64Url(jwk.y!);
  const awam = new Uint8Array(65);
  awam[0] = 4; // format tak dimampatkan: 0x04 || x || y
  awam.set(x, 1);
  awam.set(y, 33);
  // Simpan hanya jika masih kosong — kalau dua permintaan tiba serentak,
  // yang kedua tak menimpa kunci yang pertama.
  await db`UPDATE tetapan_klinik SET vapid_public = ${kePangkalan64Url(awam)}, vapid_private = ${jwk.d!} WHERE id = 1 AND vapid_public IS NULL`;
  return (await baca())!;
}

export async function dapatkanTokenNotif(db: Db, giliranId: number | string): Promise<string | null> {
  const rows = await db`SELECT notif_token FROM pesakit_giliran WHERE id = ${giliranId}`;
  if (!rows.length) return null;
  const ada = (rows[0] as any).notif_token as string | null;
  if (ada) return ada;
  const baru = crypto.randomUUID().replace(/-/g, '');
  await db`UPDATE pesakit_giliran SET notif_token = ${baru} WHERE id = ${giliranId} AND notif_token IS NULL`;
  const lagi = await db`SELECT notif_token FROM pesakit_giliran WHERE id = ${giliranId}`;
  return ((lagi[0] as any)?.notif_token as string) || null;
}

type Mesej = { tajuk: string; mesej: string; url: string; tag: string };

async function hantarTelegram(token: string, chatId: string, teks: string): Promise<boolean> {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: teks, disable_web_page_preview: true }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

// Hantar satu mesej kepada SEMUA langganan sesuatu tiket (push + Telegram).
// Mesej dibina ikut bahasa yang pesakit pilih semasa melanggan. Langganan push
// yang sudah tamat tempoh (404/410) dibuang secara automatik.
async function catatDiag(db: Db, giliranId: number | string, acara: string, butiran: string): Promise<void> {
  try {
    await db`INSERT INTO diag_tiket (giliran_id, acara, butiran, ua) VALUES (${giliranId}, ${acara}, ${butiran.slice(0, 300)}, 'pelayan')`;
  } catch {
    // Rekod diagnostik tak patut ganggu tindakan admin.
  }
}

// Hantar satu mesej kepada SEMUA langganan sesuatu tiket (push + Telegram).
// Mesej dibina ikut bahasa yang pesakit pilih semasa melanggan. Langganan push
// yang sudah tamat tempoh (404/410) dibuang secara automatik. Keputusan setiap
// hantaran direkod dalam diag_tiket (acara 'push_hantar') supaya kalau
// notifikasi tak sampai, puncanya boleh dibaca terus.
async function hantarKeTiket(env: Env, db: Db, giliranId: number | string, bina: (bahasa: 'bm' | 'en') => Mesej): Promise<void> {
  const langganan = (await db`SELECT id, jenis, endpoint, p256dh, auth, chat_id, bahasa FROM notif_langganan WHERE giliran_id = ${giliranId}`) as any[];
  if (!langganan.length) {
    await catatDiag(db, giliranId, 'push_hantar', 'tiada langganan untuk tiket ini');
    return;
  }
  const tet = ((await db`SELECT vapid_public, vapid_private, telegram_bot_token FROM tetapan_klinik WHERE id = 1`)[0] || {}) as any;

  await Promise.all(
    langganan.map(async (l) => {
      const m = bina(l.bahasa === 'en' ? 'en' : 'bm');
      try {
        if (l.jenis === 'push' && tet.vapid_public && tet.vapid_private) {
          const sub: PushSubscription = { endpoint: l.endpoint, expirationTime: null, keys: { p256dh: l.p256dh, auth: l.auth } };
          const muatan = await buildPushPayload(
            { data: { tajuk: m.tajuk, mesej: m.mesej, url: m.url, tag: m.tag }, options: { ttl: 3600, urgency: 'high' } },
            sub,
            { subject: 'mailto:admin@bookmyride.com.mx', publicKey: tet.vapid_public, privateKey: tet.vapid_private },
          );
          const res = await fetch(sub.endpoint, muatan);
          let isi = '';
          if (!res.ok) { try { isi = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 160); } catch { /* abaikan */ } }
          await catatDiag(db, giliranId, 'push_hantar', `push ${res.status}${isi ? ' ' + isi : ''} (${new URL(sub.endpoint).host})`);
          if (res.status === 404 || res.status === 410) {
            await db`DELETE FROM notif_langganan WHERE id = ${l.id}`;
          }
        } else if (l.jenis === 'push') {
          await catatDiag(db, giliranId, 'push_hantar', 'push dilangkau: kunci VAPID tiada');
        } else if (l.jenis === 'telegram' && tet.telegram_bot_token) {
          const ok = await hantarTelegram(tet.telegram_bot_token, l.chat_id, `${m.tajuk}\n${m.mesej}`);
          await catatDiag(db, giliranId, 'push_hantar', ok ? 'telegram ok' : 'telegram gagal');
        }
      } catch (e: any) {
        // Satu saluran gagal tak patut halang saluran lain / tindakan admin.
        await catatDiag(db, giliranId, 'push_hantar', `ralat ${String((e && e.message) || e).slice(0, 200)}`);
      }
    }),
  );
}

// Dipanggil bila admin tekan "Panggil": maklumkan pesakit yang dipanggil, dan
// pesakit yang giliran sudah dekat (baki 3 — sama seperti amaran awal di skrin).
export async function hantarPanggilan(env: Env, giliranId: number | string, urlAsas: string): Promise<void> {
  const db = sql(env);
  const rows = await db`SELECT no_giliran, bilik FROM pesakit_giliran WHERE id = ${giliranId}`;
  if (!rows.length) return;
  const { no_giliran } = rows[0] as any;
  const bilik = bilikSah((rows[0] as any).bilik);
  const klinik = (((await db`SELECT nama_klinik FROM tetapan_klinik WHERE id = 1`)[0] as any)?.nama_klinik as string) || 'Klinik';
  const pautan = `${urlAsas}/giliran/status/${giliranId}`;

  await hantarKeTiket(env, db, giliranId, (b) => ({
    tajuk: b === 'en' ? `🔔 ${klinik} — your turn now!` : `🔔 ${klinik} — giliran anda sekarang!`,
    mesej: bilik
      ? (b === 'en'
        ? `No. ${no_giliran}, you are being called. Please go to ${labelBilik('en', bilik)}.`
        : `No. ${no_giliran}, anda dipanggil. Sila masuk ke ${labelBilik('bm', bilik)} sekarang.`)
      : (b === 'en'
        ? `No. ${no_giliran}, you are being called. Please come into the clinic.`
        : `No. ${no_giliran}, anda dipanggil. Sila masuk ke klinik sekarang.`),
    url: pautan,
    tag: 'giliran-' + giliranId,
  }));

  // Amaran awal: tiket menunggu hari ini yang akan jadi "baki 3".
  const hampir = await db`
    SELECT id, no_giliran FROM pesakit_giliran
    WHERE status = 'menunggu' AND no_giliran = ${Number(no_giliran) + 3}
      AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
  `;
  for (const h of hampir as any[]) {
    await hantarKeTiket(env, db, h.id, (b) => ({
      tajuk: b === 'en' ? `⏳ ${klinik} — almost your turn` : `⏳ ${klinik} — giliran anda hampir tiba`,
      mesej: b === 'en'
        ? `3 people ahead of you (your number: ${h.no_giliran}). Please head to the clinic now.`
        : `Tinggal 3 giliran sebelum anda (no. anda: ${h.no_giliran}). Sila bergerak ke klinik sekarang.`,
      url: `${urlAsas}/giliran/status/${h.id}`,
      tag: 'hampir-' + h.id,
    }));
  }
}

// ---- Telegram ----

export async function telegramApi(token: string, kaedah: string, badan: unknown): Promise<any> {
  const r = await fetch(`https://api.telegram.org/bot${token}/${kaedah}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(badan),
  });
  return r.json().catch(() => ({ ok: false }));
}

export { hantarTelegram };
