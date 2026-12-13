// Pembantu paparan kehadiran: waktu 12 jam dengan AM/PM (5:33 PM, bukan "05:33 PTG"), tempoh
// bertugas dan tarikh pendek. Semua mengikut zon waktu Malaysia (UTC+8, tiada DST).

import { t, type Lang } from './i18n';
import { escapeHtml } from './layout';

const BULAN_BM = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const BULAN_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HARI_BM = ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'];
const HARI_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const FORMAT_JAM = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kuala_Lumpur' });

// 2026-12-11T09:33:43Z -> "17:33". Kosong jika tiada nilai atau tidak sah.
export function jam24(tm: unknown): string {
  if (!tm) return '';
  const d = new Date(tm as any);
  if (Number.isNaN(d.getTime())) return '';
  return FORMAT_JAM.format(d);
}

const FORMAT_JAM12 = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kuala_Lumpur' });

// Pecah waktu 12 jam: 2026-12-11T09:33:43Z -> { jam: "5:33", ampm: "PM" }. null jika tiada/tidak sah.
function pecah12(tm: unknown): { jam: string; ampm: string } | null {
  if (!tm) return null;
  const d = new Date(tm as any);
  if (Number.isNaN(d.getTime())) return null;
  const bahagian = FORMAT_JAM12.formatToParts(d);
  const ambil = (jenis: string) => bahagian.find((b) => b.type === jenis)?.value || '';
  const ampm = ambil('dayPeriod').toUpperCase().replace(/\./g, '');
  return { jam: `${ambil('hour')}:${ambil('minute')}`, ampm };
}

// "5:33 PM" (12 jam, AM/PM). Kosong jika tiada nilai atau tidak sah. Tengah malam = "12:05 AM", tengah hari = "12:05 PM".
export function jam12(tm: unknown): string {
  const p = pecah12(tm);
  return p ? `${p.jam} ${p.ampm}` : '';
}

// Untuk petak besar: "5:33" dengan AM/PM kecil di sebelahnya supaya muat pada skrin telefon.
export function jam12Html(tm: unknown): string {
  const p = pecah12(tm);
  return p ? `${p.jam}<span class="hadir-ampm"> ${p.ampm}</span>` : '';
}

function masaMs(tm: unknown): number | null {
  if (!tm) return null;
  const n = new Date(tm as any).getTime();
  return Number.isFinite(n) ? n : null;
}

// Minit antara masuk dan keluar. Null jika salah satu tiada. Tidak pernah negatif.
export function minitBertugas(masuk: unknown, keluar: unknown): number | null {
  const a = masaMs(masuk);
  const b = masaMs(keluar);
  if (a === null || b === null) return null;
  return Math.max(0, Math.round((b - a) / 60000));
}

// 205 -> "3 j 25 m" (BM) / "3 h 25 m" (EN), 45 -> "45 m", 120 -> "2 j" / "2 h".
export function formatMinit(minit: number, lang: Lang = 'bm'): string {
  const m = Math.max(0, Math.round(minit));
  const j = Math.floor(m / 60);
  const baki = m % 60;
  const u = lang === 'en' ? 'h' : 'j';
  if (j === 0) return `${baki} m`;
  return baki === 0 ? `${j} ${u}` : `${j} ${u} ${baki} m`;
}

// Tempoh bertugas: masuk hingga keluar, atau hingga sekarang jika belum keluar. Kosong jika belum masuk.
export function tempohBertugas(masuk: unknown, keluar: unknown, lang: Lang = 'bm', kini: number = Date.now()): string {
  const a = masaMs(masuk);
  if (a === null) return '';
  const b = masaMs(keluar) ?? kini;
  return formatMinit(Math.max(0, Math.round((b - a) / 60000)), lang);
}

// "2026-12-11" -> "Jum, 11 Dis" (BM) atau "Fri, 11 Dec" (EN).
export function tarikhPendek(tarikh: string, lang: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tarikh);
  if (!m) return tarikh;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const en = lang === 'en';
  return `${(en ? HARI_EN : HARI_BM)[d.getUTCDay()]}, ${d.getUTCDate()} ${(en ? BULAN_EN : BULAN_BM)[d.getUTCMonth()]}`;
}

// Bulan sah (YYYY-MM) atau ganti dengan bulan semasa.
export function bulanSah(mentah: unknown, bulanSemasa: string): string {
  const s = String(mentah || '').trim();
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : bulanSemasa;
}


// ---- Pembantu kongsi: halaman Kehadiran admin dan halaman awam /hadir (staf tanpa login) ----

// Jarak (meter) antara dua titik GPS (haversine).
export function jarakMeter(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function tarikhMalaysiaPenuh(lang: Lang = 'bm'): string {
  const en = lang === 'en';
  const HARI = en
    ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    : ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
  const BULAN = en
    ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
  const my = new Date(Date.now() + 8 * 3600000);
  return `${HARI[my.getUTCDay()]}, ${my.getUTCDate()} ${BULAN[my.getUTCMonth()]} ${my.getUTCFullYear()}`;
}

// Tiga petak: Masuk, Keluar, Tempoh bertugas. Waktu 12 jam dengan AM/PM (5:33 PM) supaya tidak keliru.
export function petakHadirHtml(lang: Lang, masuk: any, keluar: any, kecil = false): string {
  const kosong = '<b class="hadir-masa hadir-kosong">&ndash;</b>';
  const tempoh = masuk ? tempohBertugas(masuk, keluar, lang) : '';
  return `<div class="hadir-petak${kecil ? ' hadir-petak-kecil' : ''}">
      <div><span class="hadir-label">${t(lang, 'Masuk')}</span>${masuk ? `<b class="hadir-masa">${jam12Html(masuk)}</b>` : kosong}</div>
      <div><span class="hadir-label">${t(lang, 'Keluar')}</span>${keluar ? `<b class="hadir-masa">${jam12Html(keluar)}</b>` : kosong}</div>
      <div><span class="hadir-label">${t(lang, 'Tempoh')}</span>${tempoh ? `<b class="hadir-masa hadir-masa-kecil">${tempoh}</b>` : kosong}</div>
    </div>`;
}

export type BarisHadir = { tarikh: string; nama_staff: string; masa_masuk: any; masa_keluar: any };

// Jadual rekod bulanan + jumlah hari dan jam setiap orang. namaAdmin = nama simpanan akaun admin utama
// (dipaparkan sebagai "Admin Utama" mengikut bahasa).
export function binaJadualBulanan(lang: Lang, baris: BarisHadir[], tarikhSemasa: string, namaAdmin: string): string {
  const banyakNama = new Set(baris.map((r) => r.nama_staff)).size > 1;
  const jumlah = new Map<string, { hari: number; minit: number }>();
  for (const r of baris) {
    const j = jumlah.get(r.nama_staff) || { hari: 0, minit: 0 };
    j.hari += 1;
    j.minit += minitBertugas(r.masa_masuk, r.masa_keluar) || 0;
    jumlah.set(r.nama_staff, j);
  }
  const namaPapar = (n: string) => (n === namaAdmin ? t(lang, 'Admin Utama') : n);
  if (!baris.length) return `<p class="muted">${t(lang, 'Tiada rekod kehadiran bagi bulan ini.')}</p>`;
  return `<table class="hadir-jadual">
        <thead><tr><th>${t(lang, 'Tarikh')}</th>${banyakNama ? `<th>${t(lang, 'Nama')}</th>` : ''}<th>${t(lang, 'Masuk')}</th><th>${t(lang, 'Keluar')}</th><th>${t(lang, 'Tempoh')}</th></tr></thead>
        <tbody>${baris.map((r) => {
          const masihBuka = r.masa_masuk && !r.masa_keluar;
          const lepas = r.tarikh < tarikhSemasa;
          return `<tr>
            <td>${tarikhPendek(r.tarikh, lang)}</td>
            ${banyakNama ? `<td>${escapeHtml(namaPapar(r.nama_staff))}</td>` : ''}
            <td><b>${jam12(r.masa_masuk) || '&ndash;'}</b></td>
            <td>${r.masa_keluar ? `<b>${jam12(r.masa_keluar)}</b>` : (masihBuka && lepas ? `<span class="hadir-lewat">${t(lang, 'Tiada rekod keluar')}</span>` : '&ndash;')}</td>
            <td>${r.masa_keluar ? tempohBertugas(r.masa_masuk, r.masa_keluar, lang) : (masihBuka && !lepas ? tempohBertugas(r.masa_masuk, null, lang) : '&ndash;')}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
      <h3 style="margin:16px 0 4px;font-size:.95rem;">${t(lang, 'Jumlah bulan ini')}</h3>
      ${[...jumlah.entries()].map(([nama, j]) => `<div class="row"><span>${escapeHtml(namaPapar(nama))}</span><span><b>${j.hari}</b> ${t(lang, 'hari')} &middot; <b>${formatMinit(j.minit, lang)}</b></span></div>`).join('')}
      <p class="muted" style="margin:8px 0 0;font-size:.8rem;">${t(lang, 'Jumlah jam hanya dikira bagi hari yang ada waktu Masuk dan Keluar.')}</p>`;
}
