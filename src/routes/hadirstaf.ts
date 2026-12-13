import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { getLang, t, butangTukarBahasa, type Lang } from '../i18n';
import { getCookie, setCookie, clearCookie } from '../auth';
import { nomborWaSah, formatNoPapar } from '../telefon';
import { catatLog } from '../log';
import { tambahHari } from '../temujanji';
import { tarikhPendek, bulanSah, jarakMeter, tarikhMalaysiaPenuh, petakHadirHtml, binaJadualBulanan } from '../hadir';

// Kehadiran staf tanpa log masuk admin.
// - Admin utama mendaftar staf (nama + no. telefon) di Tetapan → "Staf Kehadiran".
// - Staf buka /hadir: kali pertama taip no. telefon yang didaftarkan; peranti diingati (kuki), selepas itu
//   terus tekan Masuk / Keluar (GPS mesti dalam jarak klinik). Orang lain tidak boleh tanda untuk staf lain.
// - Semua staf berdaftar boleh melihat rekod kehadiran di /hadir/rekod.

export const NAMA_ADMIN_UTAMA_HADIR = 'Admin Utama';
const KUKI_PERANTI = 'hadir_peranti';
const HARI_KUKI = 365;
const MAKS_PERANTI = 3;
const MAKS_NAMA = 60;
const TINDAKAN_GAGAL_NOMBOR = 'Gagal nombor kehadiran';
const HAD_GAGAL_IP = 8;
const HAD_GAGAL_SEMUA = 60;

export type StafHadir = { id: number; nama: string };
type RekodHari = { masa_masuk: any; masa_keluar: any } | undefined;

const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
export function tokenPerantiBaru(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}
export async function cincangToken(tok: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tok))));
}
export const tokenBentukSah = (s: string | undefined): s is string => !!s && /^[0-9a-f]{64}$/.test(s);

// Nama staf: ruang berlebihan dibuang; kosong / terlalu panjang / sama "Admin Utama" ditolak.
export function semakNamaStaf(mentah: unknown): string | null {
  const n = String(mentah ?? '').replace(/\s+/g, ' ').trim();
  if (!n || n.length > MAKS_NAMA) return null;
  if (n.toLowerCase() === NAMA_ADMIN_UTAMA_HADIR.toLowerCase()) return null;
  if (/[<>]/.test(n)) return null;
  return n;
}

async function kenaliPeranti(c: any, db: any): Promise<StafHadir | null> {
  const tok = getCookie(c, KUKI_PERANTI);
  if (!tokenBentukSah(tok)) return null;
  const h = await cincangToken(tok);
  const r = await db`SELECT s.id, s.nama FROM staf_hadir_peranti p JOIN staf_hadir s ON s.id = p.staf_id WHERE p.token_hash = ${h} AND s.aktif = true`;
  return r[0] ? { id: Number((r[0] as any).id), nama: String((r[0] as any).nama) } : null;
}

async function terkunciNombor(db: any, ip: string): Promise<boolean> {
  try {
    const r = await db`SELECT COUNT(*) FILTER (WHERE butiran = ${ip})::int AS ip_ini, COUNT(*)::int AS semua
      FROM log_aktiviti WHERE tindakan = ${TINDAKAN_GAGAL_NOMBOR} AND masa > now() - interval '15 minutes'`;
    return Number((r[0] as any)?.ip_ini ?? 0) >= HAD_GAGAL_IP || Number((r[0] as any)?.semua ?? 0) >= HAD_GAGAL_SEMUA;
  } catch {
    return false;
  }
}

const ipSemasa = (c: any) => 'IP ' + String(c.req.header('cf-connecting-ip') || '?').slice(0, 45);
const tarikhMy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function tindakanSeterusnya(r: RekodHari): 'masuk' | 'keluar' | null {
  if (!r || !r.masa_masuk) return 'masuk';
  if (!r.masa_keluar) return 'keluar';
  return null;
}

// ===================== Halaman awam untuk staf =====================
export const hadirRoute = new Hono<{ Bindings: Env }>();

function halaman(c: any, lang: Lang, tetapan: any, tajuk: string, body: string, status = 200) {
  c.status(status);
  return c.html(page({ title: tajuk, appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
}

function borangNombor(lang: Lang, ralat: string): string {
  return `
    <div class="card" style="text-align:center;">
      <h2 style="margin-top:0;">${t(lang, 'Kehadiran Staf')}</h2>
      <p class="muted">${t(lang, 'Kali pertama sahaja: taip no. telefon anda yang didaftarkan oleh admin. Selepas ini terus tekan Masuk / Keluar.')}</p>
      ${ralat ? `<p style="color:var(--danger);font-weight:700;">${ralat}</p>` : ''}
      <form method="post" action="/hadir/daftar">
        <label>${t(lang, 'No. Telefon')}</label>
        <input name="telefon" type="tel" inputmode="tel" autocomplete="tel" placeholder="012-345 6789" required style="text-align:center;font-size:1.2rem;" />
        <button type="submit" style="width:100%;margin-top:8px;padding:16px 12px;font-size:1.2rem;">${t(lang, 'Sahkan')}</button>
      </form>
    </div>`;
}

hadirRoute.get('/hadir', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const staf = await kenaliPeranti(c, db);
  if (!staf) {
    if (getCookie(c, KUKI_PERANTI)) c.header('Set-Cookie', clearCookie(KUKI_PERANTI));
    return halaman(c, lang, tetapan, t(lang, 'Kehadiran Staf'), `<h1>${escapeHtml(tetapan.nama_klinik)}</h1>${borangNombor(lang, '')}`);
  }
  const lokasiDitetapkan = tetapan.lokasi_lat !== null && tetapan.lokasi_lng !== null;
  const rekod = (await db`SELECT masa_masuk, masa_keluar FROM kehadiran WHERE nama_staff = ${staf.nama} AND tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date`)[0] as RekodHari;
  const tindakan = tindakanSeterusnya(rekod);

  const ok = c.req.query('ok');
  const ralat = c.req.query('ralat') || '';
  const m = /^\d{1,7}$/.test(c.req.query('m') || '') ? c.req.query('m') : '';
  const mesejRalat: Record<string, string> = {
    tiada_gps: t(lang, 'Gagal dapatkan lokasi GPS peranti anda. Sila benarkan akses lokasi dan cuba lagi.'),
    jauh: m
      ? `${t(lang, 'Anda kira-kira ')}${m}${t(lang, ' m dari klinik (had ')}${tetapan.radius_meter}${t(lang, ' m). Sila berada berhampiran klinik untuk tanda kehadiran.')}`
      : t(lang, 'Lokasi anda terlalu jauh dari klinik. Sila berada berhampiran klinik untuk tanda kehadiran.'),
    lokasi_belum_ditetapkan: t(lang, 'Lokasi klinik belum ditetapkan oleh admin. Tidak boleh tanda kehadiran sehingga lokasi ditetapkan.'),
  };
  const notis = ok === 'masuk' ? `✅ ${t(lang, 'Masuk direkodkan.')}` : ok === 'keluar' ? `✅ ${t(lang, 'Keluar direkodkan.')}` : '';

  const status = tindakan === 'masuk'
    ? `<span class="badge badge-menunggu">${t(lang, 'Belum masuk hari ini')}</span>`
    : tindakan === 'keluar'
      ? `<span class="badge badge-dipanggil">${t(lang, 'Sedang bertugas')}</span>`
      : `<span class="badge badge-selesai">&#10003; ${t(lang, 'Selesai hari ini')}</span>`;

  const butang = !lokasiDitetapkan
    ? `<p style="color:var(--danger);font-weight:700;">${mesejRalat.lokasi_belum_ditetapkan}</p>`
    : tindakan === null
      ? `<p style="color:var(--brand);font-weight:700;font-size:1.1rem;">&#10003; ${t(lang, 'Kehadiran hari ini lengkap. Terima kasih!')}</p>`
      : `<p id="gps-status" class="muted" style="min-height:2.6em;">${t(lang, 'Mencari lokasi anda...')}</p>
        <form id="borang-hadir" method="post" action="/hadir/tanda">
          <input type="hidden" name="tindakan" value="${tindakan}" />
          <input type="hidden" name="lat" id="in-lat" />
          <input type="hidden" name="lng" id="in-lng" />
          <button id="btn-hadir" type="button" disabled style="width:100%;padding:26px 12px;font-size:1.5rem;margin-top:4px;">${tindakan === 'masuk' ? t(lang, 'Tanda Masuk') : t(lang, 'Tanda Keluar')}</button>
        </form>
        <button id="btn-semula" type="button" class="btn-secondary" style="display:none;width:100%;">${t(lang, 'Cari lokasi semula')}</button>`;

  const skrip = lokasiDitetapkan && tindakan !== null ? `
    <script>
      (function () {
        var KLAT = ${Number(tetapan.lokasi_lat)}, KLNG = ${Number(tetapan.lokasi_lng)}, HAD = ${Number(tetapan.radius_meter)};
        var S = document.getElementById('gps-status'), B = document.getElementById('btn-hadir'), R = document.getElementById('btn-semula');
        var posisi = null, waktu = 0, menghantar = false;
        var T = ${JSON.stringify({
          cari: t(lang, 'Mencari lokasi anda...'),
          sedia: t(lang, 'Lokasi disahkan — tekan butang di bawah.'),
          dekat: t(lang, ' m dari klinik'),
          jauh1: t(lang, 'Anda kira-kira '),
          jauh2: t(lang, ' m dari klinik (had '),
          jauh3: t(lang, ' m). Sila dekati klinik kemudian tekan "Cari lokasi semula".'),
          gagal: t(lang, 'Gagal dapatkan lokasi GPS peranti anda. Sila benarkan akses lokasi dan cuba lagi.'),
          tiadaGps: t(lang, 'Peranti ini tidak menyokong GPS. Sila guna peranti lain.'),
          hantar: t(lang, 'Menghantar...'),
        })};
        function jarak(a, b, c, d) {
          var r = 6371000, k = Math.PI / 180, x = (c - a) * k, y = (d - b) * k;
          var h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * k) * Math.cos(c * k) * Math.sin(y / 2) * Math.sin(y / 2);
          return r * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
        }
        function hantar() {
          menghantar = true; B.disabled = true; B.textContent = T.hantar;
          document.getElementById('in-lat').value = posisi.latitude;
          document.getElementById('in-lng').value = posisi.longitude;
          document.getElementById('borang-hadir').submit();
        }
        function cari(terusHantar) {
          if (!navigator.geolocation) { S.textContent = T.tiadaGps; return; }
          B.disabled = true; R.style.display = 'none'; S.textContent = T.cari;
          navigator.geolocation.getCurrentPosition(function (p) {
            posisi = p.coords; waktu = Date.now();
            var m = Math.round(jarak(posisi.latitude, posisi.longitude, KLAT, KLNG));
            if (m > HAD) { S.textContent = T.jauh1 + m + T.jauh2 + HAD + T.jauh3; S.style.color = 'var(--danger)'; R.style.display = 'block'; return; }
            S.style.color = ''; S.textContent = '\\u2705 ' + T.sedia + ' (' + m + T.dekat + ')';
            B.disabled = false;
            if (terusHantar) hantar();
          }, function () { S.textContent = T.gagal; S.style.color = 'var(--danger)'; R.style.display = 'block'; },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 });
        }
        B.addEventListener('click', function () {
          if (menghantar) return;
          if (!posisi || Date.now() - waktu > 90000) { cari(true); return; }
          hantar();
        });
        R.addEventListener('click', function () { cari(false); });
        cari(false);
      })();
    </script>` : '';

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    ${notis ? `<div class="info-strip" style="color:var(--brand);font-weight:700;">${notis}</div>` : ''}
    ${ralat && mesejRalat[ralat] ? `<p style="color:var(--danger);font-weight:700;">${mesejRalat[ralat]}</p>` : ''}
    <div class="card" style="text-align:center;">
      <h2 style="margin-top:0;">${t(lang, 'Kehadiran Saya')}</h2>
      <p style="font-size:1.15rem;margin:4px 0;"><b>${escapeHtml(staf.nama)}</b></p>
      <p class="muted" style="margin:0 0 8px;">${tarikhMalaysiaPenuh(lang)}</p>
      <p style="margin:0 0 10px;">${status}</p>
      ${petakHadirHtml(lang, rekod?.masa_masuk, rekod?.masa_keluar)}
      ${butang}
    </div>
    <p class="top-link" style="text-align:center;"><a href="/hadir/rekod">${t(lang, 'Lihat rekod kehadiran')}</a></p>
    <p class="muted" style="text-align:center;font-size:.85rem;">${t(lang, 'Tip: tambah halaman ini ke skrin utama telefon (menu pelayar → Tambah ke skrin utama) supaya satu ketukan terus ke sini.')}</p>
    <form method="post" action="/hadir/lupa" style="text-align:center;" onsubmit="return confirm(${JSON.stringify(t(lang, 'Keluarkan telefon ini daripada kehadiran? Anda perlu taip no. telefon semula nanti.'))})">
      <button type="submit" class="btn-secondary" style="font-size:.8rem;padding:6px 12px;">${t(lang, 'Bukan saya / keluarkan telefon ini')}</button>
    </form>
    ${skrip}
  `;
  return halaman(c, lang, tetapan, t(lang, 'Kehadiran Saya'), body);
});

hadirRoute.post('/hadir/daftar', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const ip = ipSemasa(c);
  const paparRalat = (mesej: string, status = 200) => halaman(c, lang, tetapan, t(lang, 'Kehadiran Staf'), `<h1>${escapeHtml(tetapan.nama_klinik)}</h1>${borangNombor(lang, mesej)}`, status);

  if (await terkunciNombor(db, ip)) {
    return paparRalat(t(lang, 'Terlalu banyak cubaan yang gagal. Sila cuba lagi selepas 15 minit.'), 429);
  }
  const form = await c.req.formData();
  const wa = nomborWaSah(String(form.get('telefon') || '').slice(0, 30));
  const staf = wa ? (await db`SELECT id, nama FROM staf_hadir WHERE no_telefon = ${wa} AND aktif = true`)[0] as any : null;
  if (!staf) {
    await catatLog(c.env, 'Kehadiran', TINDAKAN_GAGAL_NOMBOR, ip);
    return paparRalat(t(lang, 'No. telefon ini tidak berdaftar. Minta admin daftarkan nombor anda dahulu.'));
  }
  const token = tokenPerantiBaru();
  await db`INSERT INTO staf_hadir_peranti (token_hash, staf_id) VALUES (${await cincangToken(token)}, ${Number(staf.id)})`;
  // Simpan hanya peranti terkini (maksimum MAKS_PERANTI) bagi setiap staf.
  await db`DELETE FROM staf_hadir_peranti WHERE staf_id = ${Number(staf.id)} AND token_hash NOT IN (
    SELECT token_hash FROM staf_hadir_peranti WHERE staf_id = ${Number(staf.id)} ORDER BY dicipta_pada DESC, token_hash LIMIT ${MAKS_PERANTI})`;
  await catatLog(c.env, String(staf.nama), 'Peranti kehadiran didaftarkan', ip);
  c.header('Set-Cookie', setCookie(KUKI_PERANTI, token, HARI_KUKI));
  return c.redirect('/hadir', 303);
});

hadirRoute.post('/hadir/lupa', async (c) => {
  const tok = getCookie(c, KUKI_PERANTI);
  if (tokenBentukSah(tok)) {
    try { await sql(c.env)`DELETE FROM staf_hadir_peranti WHERE token_hash = ${await cincangToken(tok)}`; } catch { /* terbaik-usaha */ }
  }
  c.header('Set-Cookie', clearCookie(KUKI_PERANTI));
  return c.redirect('/hadir', 303);
});

hadirRoute.post('/hadir/tanda', async (c) => {
  const tetapan = await getTetapan(c.env);
  const db = sql(c.env);
  const staf = await kenaliPeranti(c, db);
  if (!staf) return c.redirect('/hadir', 303);
  const form = await c.req.formData();
  const tindakan = String(form.get('tindakan') || '');
  const lat = parseFloat(String(form.get('lat') || ''));
  const lng = parseFloat(String(form.get('lng') || ''));
  const balik = (q: string) => c.redirect(`/hadir${q}`, 303);

  if (tetapan.lokasi_lat === null || tetapan.lokasi_lng === null) return balik('?ralat=lokasi_belum_ditetapkan');
  if ((tindakan !== 'masuk' && tindakan !== 'keluar') || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return balik('?ralat=tiada_gps');
  const jarak = jarakMeter(lat, lng, tetapan.lokasi_lat, tetapan.lokasi_lng);
  if (jarak > tetapan.radius_meter) return balik(`?ralat=jauh&m=${Math.round(jarak)}`);

  if (tindakan === 'masuk') {
    const baru = await db`
      INSERT INTO kehadiran (staff_id, nama_staff, tarikh, masa_masuk, masuk_lat, masuk_lng)
      VALUES (NULL, ${staf.nama}, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, now(), ${lat}, ${lng})
      ON CONFLICT (nama_staff, tarikh) DO NOTHING RETURNING id`;
    return balik(baru.length ? '?ok=masuk' : '');
  }
  // Keluar: hanya jika sudah masuk, belum keluar, dan bukan ketukan berganda (< 1 minit selepas masuk).
  const kemas = await db`
    UPDATE kehadiran SET masa_keluar = now(), keluar_lat = ${lat}, keluar_lng = ${lng}
    WHERE nama_staff = ${staf.nama} AND tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
      AND masa_keluar IS NULL AND masa_masuk < now() - interval '1 minute'
    RETURNING id`;
  return balik(kemas.length ? '?ok=keluar' : '');
});

// Rekod kehadiran untuk semua staf berdaftar: senarai harian + rekod bulanan semua orang.
hadirRoute.get('/hadir/rekod', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const staf = await kenaliPeranti(c, db);
  if (!staf) return c.redirect('/hadir', 303);

  const tarikhSemasa = tarikhMy();
  const tq = (c.req.query('tarikh') || '').trim();
  const tarikh = /^\d{4}-\d{2}-\d{2}$/.test(tq) && !isNaN(new Date(tq + 'T00:00:00Z').getTime()) ? tq : tarikhSemasa;
  const isHariIni = tarikh === tarikhSemasa;
  const bulan = bulanSah(c.req.query('bulan'), tarikhSemasa.slice(0, 7));
  const namaTapis = (c.req.query('nama') || '').trim().slice(0, 100);
  const mulaBulan = `${bulan}-01`;

  const [rekodHari, rekodBulan, roster, akaun] = await Promise.all([
    db`SELECT nama_staff, masa_masuk, masa_keluar FROM kehadiran WHERE tarikh = ${tarikh}`,
    db`SELECT tarikh::text AS tarikh, nama_staff, masa_masuk, masa_keluar FROM kehadiran
       WHERE tarikh >= ${mulaBulan}::date AND tarikh < (${mulaBulan}::date + interval '1 month')::date
         AND (${namaTapis}::text = '' OR nama_staff = ${namaTapis}::text)
       ORDER BY tarikh DESC, nama_staff ASC, masa_masuk DESC LIMIT 600`,
    db`SELECT nama FROM staf_hadir WHERE aktif = true ORDER BY nama ASC`,
    db`SELECT nama FROM admin_staff WHERE aktif = true ORDER BY nama ASC`,
  ]);
  const rekodMap = new Map((rekodHari as any[]).map((r: any) => [r.nama_staff, r]));
  // Orang yang dipaparkan: staf berdaftar + akaun staf + sesiapa yang ada rekod pada hari itu (termasuk Admin Utama).
  const nama: string[] = [];
  const lihat = new Set<string>();
  for (const n of [...(roster as any[]).map((r) => String(r.nama)), ...(akaun as any[]).map((r) => String(r.nama)), ...(rekodHari as any[]).map((r) => String(r.nama_staff))]) {
    if (!lihat.has(n.toLowerCase())) { lihat.add(n.toLowerCase()); nama.push(n); }
  }
  const papar = (n: string) => (n === NAMA_ADMIN_UTAMA_HADIR ? t(lang, 'Admin Utama') : n);

  const pautan = (ganti: Record<string, string>): string => {
    const q = new URLSearchParams({ tarikh, bulan, ...(namaTapis ? { nama: namaTapis } : {}), ...ganti });
    if (!q.get('nama')) q.delete('nama');
    return '/hadir/rekod?' + q.toString();
  };
  const sembunyi = (...kunci: string[]) => kunci.map((k) => {
    const nilai = k === 'tarikh' ? tarikh : k === 'bulan' ? bulan : namaTapis;
    return nilai ? `<input type="hidden" name="${k}" value="${escapeHtml(nilai)}" />` : '';
  }).join('');

  const senarai = nama.map((n) => {
    const r: any = rekodMap.get(n);
    const masuk = r?.masa_masuk || null;
    const keluar = r?.masa_keluar || null;
    const badge = !masuk
      ? (isHariIni ? `<span class="badge badge-menunggu">${t(lang, 'Belum masuk hari ini')}</span>` : `<span class="muted">${t(lang, 'Tiada rekod')}</span>`)
      : !keluar
        ? (isHariIni ? `<span class="badge badge-dipanggil">${t(lang, 'Sedang bertugas')}</span>` : `<span class="hadir-lewat">${t(lang, 'Tiada rekod keluar')}</span>`)
        : `<span class="badge badge-selesai">&#10003; ${t(lang, 'Lengkap')}</span>`;
    return `<div class="hadir-orang">
      <div class="hadir-kepala" style="margin-bottom:6px;"><b>${escapeHtml(papar(n))}</b>${badge}</div>
      ${petakHadirHtml(lang, masuk, keluar, true)}
    </div>`;
  }).join('');

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/hadir">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2 style="margin-top:0;">${t(lang, 'Kehadiran Staff')}</h2>
      <div class="hadir-tarikh">
        <a class="btn btn-secondary" href="${pautan({ tarikh: tambahHari(tarikh, -1) })}" aria-label="${t(lang, 'Hari sebelum')}">&lsaquo;</a>
        <form method="get" action="/hadir/rekod">
          ${sembunyi('bulan', 'nama')}
          <input name="tarikh" type="date" value="${tarikh}" onchange="this.form.submit()" />
        </form>
        <a class="btn btn-secondary" href="${pautan({ tarikh: tambahHari(tarikh, 1) })}" aria-label="${t(lang, 'Hari berikut')}">&rsaquo;</a>
      </div>
      <p style="margin:0 0 10px;"><b>${tarikhPendek(tarikh, lang)} ${tarikh.slice(0, 4)}</b>${isHariIni ? '' : ` &nbsp;<a href="${pautan({ tarikh: tarikhSemasa })}">${t(lang, 'Hari ini')}</a>`}</p>
      ${senarai}
    </div>
    <div class="card">
      <h2 style="margin-top:0;">${t(lang, 'Rekod Bulanan')}</h2>
      <p class="muted">${t(lang, 'Tarikh, waktu masuk, waktu keluar dan tempoh bertugas.')}</p>
      <form method="get" action="/hadir/rekod" class="hadir-penapis">
        ${sembunyi('tarikh')}
        <input name="bulan" type="month" value="${bulan}" onchange="this.form.submit()" />
        <select name="nama" onchange="this.form.submit()">
          <option value="">${t(lang, 'Semua staf')}</option>
          ${nama.map((n) => `<option value="${escapeHtml(n)}"${n === namaTapis ? ' selected' : ''}>${escapeHtml(papar(n))}</option>`).join('')}
        </select>
      </form>
      ${binaJadualBulanan(lang, rekodBulan as any[], tarikhSemasa, NAMA_ADMIN_UTAMA_HADIR)}
    </div>
  `;
  return halaman(c, lang, tetapan, t(lang, 'Rekod Kehadiran'), body);
});

// ===================== Halaman admin utama: urus senarai staf kehadiran =====================
export async function muatRosterAktif(db: any): Promise<string[]> {
  try {
    const r = await db`SELECT nama FROM staf_hadir WHERE aktif = true ORDER BY nama ASC`;
    return (r as any[]).map((x) => String(x.nama));
  } catch {
    return [];
  }
}

export function pasangRouteHadirStaf(route: Hono<{ Bindings: Env }>, requireOwner: any) {
  route.use('/admin/tetapan/staf-hadir', requireOwner);
  route.use('/admin/tetapan/staf-hadir/*', requireOwner);

  const balik = (c: any, kod: string) => c.redirect(`/admin/tetapan/staf-hadir?m=${kod}`, 303);

  route.get('/admin/tetapan/staf-hadir', async (c) => {
    const tetapan = await getTetapan(c.env);
    const lang = getLang(c);
    const db = sql(c.env);
    const senarai = await db`SELECT s.id, s.nama, s.no_telefon, s.aktif,
        (SELECT COUNT(*)::int FROM staf_hadir_peranti p WHERE p.staf_id = s.id) AS peranti
      FROM staf_hadir s ORDER BY s.aktif DESC, s.nama ASC`;
    const mesej: Record<string, [string, string]> = {
      ok: ['ok', t(lang, '✅ Staf ditambah.')],
      kemas: ['ok', t(lang, '✅ Disimpan.')],
      nama: ['ralat', t(lang, 'Nama tidak sah. Guna 1–60 huruf dan bukan "Admin Utama".')],
      telefon: ['ralat', t(lang, 'No. telefon tidak sah. Guna nombor telefon bimbit, contoh 012-345 6789.')],
      ganda: ['ralat', t(lang, 'Nama atau no. telefon ini sudah didaftarkan.')],
    };
    const mm = mesej[c.req.query('m') || ''];
    const flash = mm ? `<div style="margin-bottom:10px;padding:10px 12px;border-radius:10px;font-weight:600;${mm[0] === 'ok' ? 'background:var(--brand-pale);color:var(--brand-dark);' : 'background:#fdecea;color:var(--danger);'}">${mm[1]}</div>` : '';
    const pautanStaf = new URL(c.req.url).origin + '/hadir';
    const baris = (senarai as any[]).length
      ? (senarai as any[]).map((s) => `
        <div class="card" style="margin:8px 0;${s.aktif ? '' : 'opacity:.7;'}">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">
            <div><b>${escapeHtml(String(s.nama))}</b><br /><span class="muted">${escapeHtml(formatNoPapar(String(s.no_telefon)))}</span></div>
            <div>${s.aktif ? `<span class="badge badge-selesai">${t(lang, 'Aktif')}</span>` : `<span class="badge badge-menunggu">${t(lang, 'Tidak aktif')}</span>`}</div>
          </div>
          <p class="muted" style="margin:6px 0;font-size:.85rem;">${Number(s.peranti)} ${t(lang, 'telefon didaftarkan')}</p>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${Number(s.peranti) > 0 ? `<form method="post" action="/admin/tetapan/staf-hadir/${Number(s.id)}/peranti" onsubmit="return confirm(${escapeHtml(JSON.stringify(t(lang, 'Padam semua telefon yang didaftarkan untuk staf ini? Staf perlu taip no. telefon semula.')))})" style="margin:0;"><button type="submit" class="btn-secondary" style="margin:0;padding:8px 12px;">${t(lang, 'Set semula telefon')}</button></form>` : ''}
            <form method="post" action="/admin/tetapan/staf-hadir/${Number(s.id)}/aktif" style="margin:0;"><button type="submit" class="btn-secondary" style="margin:0;padding:8px 12px;">${s.aktif ? t(lang, 'Nyahaktifkan') : t(lang, 'Aktifkan')}</button></form>
            <form method="post" action="/admin/tetapan/staf-hadir/${Number(s.id)}/padam" onsubmit="return confirm(${escapeHtml(JSON.stringify(t(lang, 'Padam staf ini daripada senarai? Rekod kehadiran lama kekal.')))})" style="margin:0;"><button type="submit" class="btn-secondary" style="margin:0;padding:8px 12px;color:var(--danger);">${t(lang, 'Padam')}</button></form>
          </div>
        </div>`).join('')
      : `<p class="muted">${t(lang, 'Belum ada staf didaftarkan.')}</p>`;

    const body = `
      <h1>${t(lang, 'Staf Kehadiran')}</h1>
      <p class="top-link"><a href="/admin/tetapan">${t(lang, 'Kembali')}</a></p>
      ${flash}
      <div class="card">
        <h2 style="margin-top:0;">${t(lang, 'Tambah Staf')}</h2>
        <p class="muted" style="margin:0 0 8px;">${t(lang, 'Daftar nama dan no. telefon staf. Staf buka pautan di bawah, taip no. telefon sekali sahaja, kemudian terus tekan Masuk / Keluar tanpa log masuk admin.')}</p>
        <form method="post" action="/admin/tetapan/staf-hadir/tambah">
          <label>${t(lang, 'Nama')}</label>
          <input name="nama" maxlength="${MAKS_NAMA}" required />
          <label>${t(lang, 'No. Telefon')}</label>
          <input name="telefon" type="tel" inputmode="tel" placeholder="012-345 6789" required />
          <button type="submit">${t(lang, 'Tambah')}</button>
        </form>
      </div>
      <div class="card">
        <h2 style="margin-top:0;">${t(lang, 'Pautan untuk Staf')}</h2>
        <p style="word-break:break-all;margin:0 0 8px;"><b>${escapeHtml(pautanStaf)}</b></p>
        <a class="btn btn-secondary" href="/hadir">${t(lang, 'Buka halaman staf')}</a>
        <p class="muted" style="margin:8px 0 0;font-size:.85rem;">${t(lang, 'Rekod kehadiran semua staf boleh dilihat oleh staf berdaftar di halaman ini dan oleh anda di Kehadiran.')}</p>
      </div>
      <h2>${t(lang, 'Senarai Staf')}</h2>
      ${baris}
    `;
    return c.html(page({ title: t(lang, 'Staf Kehadiran'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  });

  route.post('/admin/tetapan/staf-hadir/tambah', async (c) => {
    const db = sql(c.env);
    const form = await c.req.formData();
    const nama = semakNamaStaf(form.get('nama'));
    if (!nama) return balik(c, 'nama');
    const wa = nomborWaSah(String(form.get('telefon') || '').slice(0, 30));
    if (!wa) return balik(c, 'telefon');
    const ada = await db`SELECT 1 FROM staf_hadir WHERE no_telefon = ${wa} OR lower(nama) = lower(${nama})`;
    if (ada.length) return balik(c, 'ganda');
    try {
      await db`INSERT INTO staf_hadir (nama, no_telefon) VALUES (${nama}, ${wa})`;
    } catch {
      return balik(c, 'ganda');
    }
    return balik(c, 'ok');
  });

  const idSah = (c: any): number | null => {
    const n = Number(c.req.param('id'));
    return Number.isInteger(n) && n > 0 ? n : null;
  };

  route.post('/admin/tetapan/staf-hadir/:id/aktif', async (c) => {
    const id = idSah(c);
    if (id) {
      const db = sql(c.env);
      const r = await db`UPDATE staf_hadir SET aktif = NOT aktif WHERE id = ${id} RETURNING aktif`;
      // Staf dinyahaktifkan → telefonnya tidak lagi diterima.
      if (r.length && (r[0] as any).aktif === false) await db`DELETE FROM staf_hadir_peranti WHERE staf_id = ${id}`;
    }
    return balik(c, 'kemas');
  });

  route.post('/admin/tetapan/staf-hadir/:id/peranti', async (c) => {
    const id = idSah(c);
    if (id) await sql(c.env)`DELETE FROM staf_hadir_peranti WHERE staf_id = ${id}`;
    return balik(c, 'kemas');
  });

  route.post('/admin/tetapan/staf-hadir/:id/padam', async (c) => {
    const id = idSah(c);
    if (id) await sql(c.env)`DELETE FROM staf_hadir WHERE id = ${id}`;
    return balik(c, 'kemas');
  });
}
