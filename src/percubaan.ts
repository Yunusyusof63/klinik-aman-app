import type { Env } from './db';
import { sql } from './db';
import { page, escapeHtml } from './layout';
import { t, type Lang } from './i18n';
import { hariIniMy } from './temujanji';

// Percubaan percuma: jika jadual `percubaan` ada satu baris (id = 1) dengan tarikh tamat, klinik boleh guna
// sehingga tarikh itu (termasuk hari tamat). Hari berikutnya semua halaman dikunci kecuali log masuk,
// log keluar dan Sandaran Data (supaya klinik boleh muat turun datanya). Jadual kosong / tiada = bukan percubaan
// (klinik sebenar tidak terjejas). Tarikh dilanjutkan dengan mengemas kini lajur `tamat`.

export type Percubaan = { tamat: string; hubungi: string } | null;

const TTL_LALAI_MS = 60000;
let cache: { at: number; v: Percubaan } | null = null;

// Selepas tarikh diubah di /percubaan, buang salinan sementara supaya perubahan ketara serta-merta
// (pada instans lain ia dikemas kini dalam masa kurang seminit).
export function kosongkanCachePercubaan(): void {
  cache = null;
}

export async function muatPercubaan(env: Env): Promise<Percubaan> {
  const kini = Date.now();
  const ttl = Number((globalThis as any).__percubaanTtlMs ?? TTL_LALAI_MS);
  if (cache && kini - cache.at < ttl) return cache.v;
  let v: Percubaan = null;
  try {
    const r = await sql(env)`SELECT tamat::text AS tamat, hubungi FROM percubaan WHERE id = 1`;
    const b: any = r[0];
    if (b && /^\d{4}-\d{2}-\d{2}$/.test(String(b.tamat ?? ''))) v = { tamat: String(b.tamat), hubungi: String(b.hubungi ?? '') };
  } catch {
    v = null; // jadual belum wujud / pangkalan data tidak dapat dicapai → jangan kunci
  }
  cache = { at: kini, v };
  return v;
}

const HARI_MS = 86400000;
// Baki hari sehingga hari tamat (0 = hari terakhir, negatif = sudah tamat).
export function bakiHariPercubaan(tamat: string, hariIni: string = hariIniMy()): number {
  return Math.round((Date.parse(tamat + 'T00:00:00Z') - Date.parse(hariIni + 'T00:00:00Z')) / HARI_MS);
}
export const percubaanTamat = (p: Percubaan, hariIni: string = hariIniMy()) => !!p && bakiHariPercubaan(p.tamat, hariIni) < 0;

// Laluan yang masih boleh dicapai selepas tamat.
export function laluanBolehSelepasTamat(path: string): boolean {
  return path === '/admin/login' || path === '/admin/logout' || path === '/admin/sandaran' || path.startsWith('/admin/sandaran/')
    || path === '/percubaan' || path.startsWith('/ikon/') || path.startsWith('/bahasa/') || path === '/manifest.webmanifest' || path === '/manifest-admin.webmanifest';
}

const BULAN = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const BULAN_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function tarikhTamatPapar(tamat: string, lang: string = 'bm'): string {
  const [y, m, d] = tamat.split('-').map(Number);
  return `${d} ${(lang === 'en' ? BULAN_EN : BULAN)[m - 1]} ${y}`;
}

// Jalur peringatan di atas halaman admin semasa percubaan masih berjalan.
export function sepanduPercubaanHtml(lang: Lang, p: NonNullable<Percubaan>, hariIni: string = hariIniMy()): string {
  const baki = bakiHariPercubaan(p.tamat, hariIni);
  const lewat = baki <= 7;
  const teks = baki === 0
    ? t(lang, 'Percubaan percuma tamat HARI INI.')
    : `${t(lang, 'Percubaan percuma — tamat pada')} ${escapeHtml(tarikhTamatPapar(p.tamat, lang))} (${t(lang, 'tinggal')} ${baki} ${t(lang, 'hari')}).`;
  return `<div style="background:${lewat ? '#fdecea' : '#fff8e1'};color:${lewat ? '#b3261e' : '#7a5b00'};text-align:center;padding:8px 12px;font-size:.85rem;font-weight:700;">${teks}${p.hubungi ? ` ${t(lang, 'Hubungi')} ${escapeHtml(p.hubungi)}.` : ''}</div>`;
}

export function halamanTamatPercubaan(lang: Lang, p: NonNullable<Percubaan>, namaKlinik: string): string {
  const body = `
    <div class="card" style="text-align:center;margin-top:24px;">
      <h1 style="margin-top:0;">${escapeHtml(namaKlinik)}</h1>
      <h2>${t(lang, 'Tempoh percubaan percuma telah tamat')}</h2>
      <p class="muted">${t(lang, 'Perkhidmatan ini tidak tersedia buat sementara waktu. Data klinik masih disimpan.')}</p>
      <p>${t(lang, 'Pentadbir klinik: untuk terus menggunakan sistem, sila hubungi')} <b>${escapeHtml(p.hubungi || '—')}</b>.</p>
      <p style="margin-top:16px;"><a class="btn btn-secondary" href="/admin/sandaran">${t(lang, 'Muat turun Sandaran Data')}</a></p>
      <p class="muted" style="font-size:.85rem;">${t(lang, 'Tamat pada')} ${escapeHtml(tarikhTamatPapar(p.tamat, lang))}</p>
      <p style="font-size:.8rem;margin:12px 0 0;"><a href="/percubaan" class="muted">${t(lang, 'Pemilik sistem: tukar tempoh percubaan')}</a></p>
    </div>`;
  return page({ title: t(lang, 'Tempoh percubaan tamat'), appName: namaKlinik, body, lang });
}
