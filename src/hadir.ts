// Pembantu paparan kehadiran: waktu 12 jam dengan AM/PM (5:33 PM, bukan "05:33 PTG"), tempoh
// bertugas dan tarikh pendek. Semua mengikut zon waktu Malaysia (UTC+8, tiada DST).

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

// 205 -> "3 j 25 m", 45 -> "45 m", 120 -> "2 j".
export function formatMinit(minit: number): string {
  const m = Math.max(0, Math.round(minit));
  const j = Math.floor(m / 60);
  const baki = m % 60;
  if (j === 0) return `${baki} m`;
  return baki === 0 ? `${j} j` : `${j} j ${baki} m`;
}

// Tempoh bertugas: masuk hingga keluar, atau hingga sekarang jika belum keluar. Kosong jika belum masuk.
export function tempohBertugas(masuk: unknown, keluar: unknown, kini: number = Date.now()): string {
  const a = masaMs(masuk);
  if (a === null) return '';
  const b = masaMs(keluar) ?? kini;
  return formatMinit(Math.max(0, Math.round((b - a) / 60000)));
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
