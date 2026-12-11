import type { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { getLang, t, butangTukarBahasa, type Lang } from '../i18n';
import { nomborWaSah, formatNoPapar } from '../telefon';
import { muatWaDihantar, kelasWa, atrWa, waTandaSnippet } from '../watanda';
import { bolehModul } from '../akses';
import { hariIniMy, tambahHari, fmtTarikhTemujanji, TARIKH_SAH } from '../temujanji';

// Susulan rawatan: doktor/staf tetapkan "tarikh susulan" pada rekod perubatan; halaman
// Susulan Pesakit menyenaraikan yang lewat, hari ini dan 7 hari akan datang, dengan
// butang WhatsApp (wa.me, mesej siap ditulis) — sama seperti peringatan temujanji.

const HARI_LEWAT = 14;
const HARI_DEPAN = 7;
const HAD_BELAKANG = 30;
const HAD_KEDEPAN = 730;

export function tarikhWujud(s: string): boolean {
  if (!TARIKH_SAH.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Nilai borang → tarikh sah | null (kosong = kosongkan) | undefined (tidak sah = jangan ubah).
export function bacaTarikhSusulan(mentah: unknown, hariIni: string): string | null | undefined {
  const s = String(mentah ?? '').trim();
  if (s === '') return null;
  if (!tarikhWujud(s)) return undefined;
  if (s < tambahHari(hariIni, -HAD_BELAKANG) || s > tambahHari(hariIni, HAD_KEDEPAN)) return undefined;
  return s;
}

// Tarikh susulan sedia ada bagi satu lawatan. Jika lajur belum wujud / ralat → null.
export async function muatTarikhSusulan(db: any, giliranId: string | number): Promise<string | null> {
  try {
    const r = (await db`SELECT tarikh_susulan::text AS tarikh_susulan FROM rekod_perubatan WHERE giliran_id = ${giliranId}`) as any[];
    return r[0]?.tarikh_susulan ? String(r[0].tarikh_susulan).slice(0, 10) : null;
  } catch {
    return null;
  }
}

export async function simpanTarikhSusulan(db: any, giliranId: string | number, tarikh: string | null): Promise<void> {
  try {
    await db`UPDATE rekod_perubatan SET tarikh_susulan = ${tarikh} WHERE giliran_id = ${giliranId}`;
  } catch {
    /* lajur belum wujud — rekod lain tetap tersimpan */
  }
}

export function binaMesejSusulan(o: { lang: Lang; nama: string; namaKlinik: string; tarikh: string }): string {
  const tarikhPapar = fmtTarikhTemujanji(o.lang, o.tarikh);
  return o.lang === 'en'
    ? `Hi ${o.nama}, this is a reminder of your follow-up visit at ${o.namaKlinik} on ${tarikhPapar}. Please contact us to arrange a time. Thank you.`
    : `Salam ${o.nama}, ini peringatan susulan rawatan anda di ${o.namaKlinik} pada ${tarikhPapar}. Sila hubungi kami untuk mengatur masa. Terima kasih.`;
}

export function pasangRouteSusulan(route: Hono<{ Bindings: Env }>) {
  route.get('/admin/susulan', async (c) => {
    const lang = getLang(c);
    const db = sql(c.env);
    const hariIni = hariIniMy();
    const dari = tambahHari(hariIni, -HARI_LEWAT);
    const hingga = tambahHari(hariIni, HARI_DEPAN);
    const [tetapan, rows, waSudah] = await Promise.all([
      getTetapan(c.env),
      db`SELECT r.giliran_id, r.tarikh_susulan::text AS tarikh, g.nama, g.no_telefon
         FROM rekod_perubatan r JOIN pesakit_giliran g ON g.id = r.giliran_id
         WHERE r.tarikh_susulan >= ${dari}::date AND r.tarikh_susulan <= ${hingga}::date
         ORDER BY r.tarikh_susulan ASC, g.nama ASC LIMIT 300`,
      muatWaDihantar(db),
    ]) as [any, any[], Set<string>];

    const kad = (r: any): string => {
      const tarikh = String(r.tarikh).slice(0, 10);
      const noWa = nomborWaSah(r.no_telefon);
      const kunciWa = `susulan:${r.giliran_id}:${tarikh}`;
      const mesej = binaMesejSusulan({ lang, nama: String(r.nama), namaKlinik: tetapan.nama_klinik, tarikh });
      const butang = noWa
        ? `<a class="btn btn-secondary${kelasWa(waSudah, kunciWa)}" ${atrWa(kunciWa)} style="background:#25D366;border-color:#1ebe57;color:#fff;" target="_blank" rel="noopener" href="https://wa.me/${noWa}?text=${encodeURIComponent(mesej)}">${t(lang, '💬 Hantar peringatan susulan')}</a>`
        : `<span class="muted" style="font-size:.8rem;">${t(lang, 'No. telefon tidak sah — tiada butang WhatsApp')}</span>`;
      return `<div class="card" style="padding:14px;">
        <div><b>${escapeHtml(String(r.nama))}</b> <span class="muted">· ${escapeHtml(fmtTarikhTemujanji(lang, tarikh))}</span></div>
        <div class="muted" style="margin-top:4px;">${escapeHtml(noWa ? formatNoPapar(noWa) : String(r.no_telefon || ''))}</div>
        <div class="actions">${butang}${bolehModul((c as any).get('akses'), 'rekod') ? `<a class="btn btn-secondary" href="/admin/rekod/${Number(r.giliran_id)}">${t(lang, 'Rekod')}</a>` : ''}</div>
      </div>`;
    };
    const bahagian = (tajuk: string, senarai: any[], kosong: string) =>
      `<h2>${tajuk} (${senarai.length})</h2>${senarai.length ? senarai.map(kad).join('') : `<p class="muted">${kosong}</p>`}`;

    const lewat = rows.filter((r) => String(r.tarikh).slice(0, 10) < hariIni);
    const hariNi = rows.filter((r) => String(r.tarikh).slice(0, 10) === hariIni);
    const akan = rows.filter((r) => String(r.tarikh).slice(0, 10) > hariIni);
    const body = `
      <h1>${t(lang, 'Susulan Pesakit')}</h1>
      <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
      <p class="muted">${t(lang, 'Tetapkan tarikh susulan pada Rekod Perubatan pesakit. Senarai ini menunjukkan susulan yang lewat (14 hari), hari ini dan 7 hari akan datang.')}</p>
      ${bahagian(t(lang, 'Hari Ini'), hariNi, t(lang, 'Tiada susulan hari ini.'))}
      ${bahagian(t(lang, 'Akan Datang (7 hari)'), akan, t(lang, 'Tiada susulan akan datang.'))}
      ${bahagian(t(lang, 'Lewat (14 hari)'), lewat, t(lang, 'Tiada susulan yang lewat.'))}
      ${waTandaSnippet()}
    `;
    return c.html(page({ title: t(lang, 'Susulan Pesakit'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  });
}
