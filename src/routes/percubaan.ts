import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { getLang, t, butangTukarBahasa, type Lang } from '../i18n';
import { semakHash } from '../auth';
import { catatLog } from '../log';
import { hariIniMy, tambahHari } from '../temujanji';
import { kosongkanCachePercubaan, bakiHariPercubaan, tarikhTamatPapar } from '../percubaan';

// Halaman pemilik sistem untuk menukar tempoh percubaan percuma (/percubaan).
// - Hanya wujud untuk klinik percubaan (ada baris dalam jadual `percubaan`); klinik tetap mendapat 404.
// - Dilindungi KOD RAHSIA pemilik sistem (hash PBKDF2 dalam lajur `kod_hash`), bukan kata laluan admin klinik,
//   supaya klinik tidak boleh menyambung tempoh sendiri. Boleh dicapai walaupun tempoh sudah tamat.
// - Cubaan kod yang salah dihadkan (8 setiap IP / 30 semua, dalam 15 minit).

const TINDAKAN_GAGAL_KOD = 'Gagal kod percubaan';
const HAD_GAGAL_IP = 8;
const HAD_GAGAL_SEMUA = 30;
const HARI_SAMBUNG = 30;
const MAKS_HUBUNGI = 40;
const TARIKH_MIN = '2020-01-01';

export const percubaanRoute = new Hono<{ Bindings: Env }>();

type Baris = { tamat: string; hubungi: string; kod_hash: string | null };

async function bacaBaris(env: Env): Promise<Baris | null> {
  try {
    const r = await sql(env)`SELECT tamat::text AS tamat, hubungi, kod_hash FROM percubaan WHERE id = 1`;
    const b: any = r[0];
    if (!b || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.tamat ?? ''))) return null;
    return { tamat: String(b.tamat), hubungi: String(b.hubungi ?? ''), kod_hash: b.kod_hash ? String(b.kod_hash) : null };
  } catch {
    return null;
  }
}

const ipSemasa = (c: any) => 'IP ' + String(c.req.header('cf-connecting-ip') || '?').slice(0, 45);

async function terkunciKod(env: Env, ip: string): Promise<boolean> {
  try {
    const r = await sql(env)`SELECT COUNT(*) FILTER (WHERE butiran = ${ip})::int AS ip_ini, COUNT(*)::int AS semua
      FROM log_aktiviti WHERE tindakan = ${TINDAKAN_GAGAL_KOD} AND masa > now() - interval '15 minutes'`;
    return Number((r[0] as any)?.ip_ini ?? 0) >= HAD_GAGAL_IP || Number((r[0] as any)?.semua ?? 0) >= HAD_GAGAL_SEMUA;
  } catch {
    return false;
  }
}

// Tarikh YYYY-MM-DD yang benar-benar wujud dan munasabah.
export function tarikhPercubaanSah(s: unknown): string | null {
  const v = String(s ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return null;
  if (v < TARIKH_MIN || v > tambahHari(hariIniMy(), 3650)) return null;
  return v;
}

function bersihHubungi(s: unknown): string {
  return String(s ?? '').replace(/[\r\n\t<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAKS_HUBUNGI);
}

function kotakMesej(jenis: 'ok' | 'ralat', teks: string): string {
  return `<div style="margin-bottom:10px;padding:10px 12px;border-radius:10px;font-weight:600;${jenis === 'ok' ? 'background:var(--brand-pale);color:var(--brand-dark);' : 'background:#fdecea;color:var(--danger);'}">${teks}</div>`;
}

async function papar(c: any, b: Baris, flash = '', status = 200) {
  const lang: Lang = getLang(c);
  const tetapan = await getTetapan(c.env);
  const baki = bakiHariPercubaan(b.tamat);
  const keadaan = baki < 0
    ? `<b style="color:var(--danger);">${t(lang, 'Tempoh percubaan SUDAH TAMAT')}</b> (${-baki} ${t(lang, 'hari lepas')})`
    : baki === 0
      ? `<b>${t(lang, 'Percubaan percuma tamat HARI INI.')}</b>`
      : `${t(lang, 'tinggal')} <b>${baki}</b> ${t(lang, 'hari')}`;
  const sahSetKod = !!b.kod_hash;
  const amaranBuang = JSON.stringify(t(lang, 'Buang had percubaan? Klinik ini akan jadi klinik tetap dan tidak akan dikunci lagi. Tindakan ini tidak boleh diundur.'));
  const body = `
    <h1>${t(lang, 'Tetapan Percubaan Percuma')}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    ${flash}
    <div class="card">
      <p style="margin:0;">${escapeHtml(tetapan.nama_klinik)}</p>
      <p style="margin:6px 0 0;">${t(lang, 'Tamat pada')} <b>${escapeHtml(tarikhTamatPapar(b.tamat, lang))}</b> — ${keadaan}</p>
      <p class="muted" style="margin:6px 0 0;font-size:.85rem;">${t(lang, 'Hari tamat masih boleh digunakan; hari berikutnya sistem dikunci.')}</p>
    </div>
    ${sahSetKod ? `
    <div class="card">
      <form method="post" action="/percubaan" autocomplete="off">
        <label>${t(lang, 'Kod rahsia pemilik sistem')}</label>
        <input name="kod" type="password" autocomplete="off" required />
        <label>${t(lang, 'Tarikh akhir percubaan (hari terakhir klinik boleh guna)')}</label>
        <input name="tamat" type="date" value="${escapeHtml(b.tamat)}" />
        <label>${t(lang, 'No. untuk dihubungi')}</label>
        <input name="hubungi" maxlength="${MAKS_HUBUNGI}" value="${escapeHtml(b.hubungi)}" />
        <button type="submit" name="tindakan" value="simpan" style="width:100%;">${t(lang, 'Simpan tarikh')}</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
          <button type="submit" name="tindakan" value="hari30" class="btn-secondary" style="flex:1;margin:0;">${t(lang, 'Mula 30 hari dari hari ini')}</button>
          <button type="submit" name="tindakan" value="sambung30" class="btn-secondary" style="flex:1;margin:0;">${t(lang, 'Sambung 30 hari')}</button>
        </div>
        <button type="submit" name="tindakan" value="buang" formnovalidate class="btn-secondary" style="width:100%;margin-top:14px;color:var(--danger);" onclick="return confirm(${escapeHtml(amaranBuang)})">${t(lang, 'Jadikan klinik tetap (buang had percubaan)')}</button>
      </form>
    </div>` : `<div class="card"><p style="margin:0;color:var(--danger);font-weight:700;">${t(lang, 'Kod pemilik sistem belum ditetapkan untuk klinik ini.')}</p></div>`}
  `;
  c.status(status);
  return c.html(page({ title: t(lang, 'Tetapan Percubaan Percuma'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
}

percubaanRoute.get('/percubaan', async (c) => {
  const b = await bacaBaris(c.env);
  if (!b) return c.text('Halaman tidak dijumpai', 404);
  const lang = getLang(c);
  const m = c.req.query('m') || '';
  const flash = m === 'ok' ? kotakMesej('ok', t(lang, '✅ Tarikh percubaan disimpan.')) : '';
  return papar(c, b, flash);
});

percubaanRoute.post('/percubaan', async (c) => {
  const b = await bacaBaris(c.env);
  if (!b) return c.text('Halaman tidak dijumpai', 404);
  const lang = getLang(c);
  const ip = ipSemasa(c);
  if (!b.kod_hash) return papar(c, b, kotakMesej('ralat', t(lang, 'Kod pemilik sistem belum ditetapkan untuk klinik ini.')), 403);
  if (await terkunciKod(c.env, ip)) {
    return papar(c, b, kotakMesej('ralat', t(lang, 'Terlalu banyak cubaan yang gagal. Sila cuba lagi selepas 15 minit.')), 429);
  }
  const form = await c.req.formData();
  const kod = String(form.get('kod') || '').slice(0, 100);
  if (!kod || !(await semakHash(kod, b.kod_hash))) {
    await catatLog(c.env, 'Percubaan', TINDAKAN_GAGAL_KOD, ip);
    return papar(c, b, kotakMesej('ralat', t(lang, 'Kod tidak betul.')), 403);
  }

  const tindakan = String(form.get('tindakan') || 'simpan');
  const db = sql(c.env);

  if (tindakan === 'buang') {
    await db`DELETE FROM percubaan WHERE id = 1`;
    kosongkanCachePercubaan();
    await catatLog(c.env, 'Pemilik sistem', 'Had percubaan dibuang', ip);
    const tetapan = await getTetapan(c.env);
    const body = `<div class="card" style="text-align:center;margin-top:24px;"><h2 style="margin-top:0;">${escapeHtml(tetapan.nama_klinik)}</h2>${kotakMesej('ok', t(lang, '✅ Had percubaan dibuang. Klinik ini kini klinik tetap.'))}<a class="btn" href="/admin">${t(lang, 'Ke admin')}</a></div>`;
    return c.html(page({ title: t(lang, 'Tetapan Percubaan Percuma'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }

  let tamatBaharu: string | null;
  if (tindakan === 'hari30') tamatBaharu = tambahHari(hariIniMy(), HARI_SAMBUNG);
  else if (tindakan === 'sambung30') tamatBaharu = tambahHari(b.tamat > hariIniMy() ? b.tamat : hariIniMy(), HARI_SAMBUNG);
  else if (tindakan === 'simpan') tamatBaharu = tarikhPercubaanSah(form.get('tamat'));
  else tamatBaharu = null;
  if (!tamatBaharu) return papar(c, b, kotakMesej('ralat', t(lang, 'Tarikh tidak sah.')), 400);

  const hubungi = form.has('hubungi') ? bersihHubungi(form.get('hubungi')) : b.hubungi;
  await db`UPDATE percubaan SET tamat = ${tamatBaharu}::date, hubungi = ${hubungi} WHERE id = 1`;
  kosongkanCachePercubaan();
  await catatLog(c.env, 'Pemilik sistem', 'Tempoh percubaan diubah', `tamat ${tamatBaharu}`);
  return c.redirect('/percubaan?m=ok', 303);
});
