// Kawalan akses ikut peranan.
//
// - Admin utama (akaun tanpa nama staf) dan akaun doktor (akaun staf yang dipautkan
//   kepada doktor aktif) boleh melihat SEMUA bahagian.
// - Staf biasa hanya dibenarkan bahagian yang ditanda admin di halaman Staff.
//   Dashboard giliran (panggil / selesai / tunda), kehadiran sendiri dan penanda
//   kehadiran doktor sentiasa dibenarkan kerana itulah kerja harian di kaunter.
// - Bahagian pentadbiran (Staff, Tetapan, Laporan Kewangan, Panel, Log Aktiviti,
//   Sandaran Data, senarai Doktor, lokasi klinik) hanya untuk admin utama / doktor
//   dan tidak boleh diberi kepada staf biasa.

export type KunciModul = 'pesakit' | 'rekod' | 'bayaran' | 'temujanji' | 'susulan' | 'ubat' | 'pembekal';

export interface Modul {
  kunci: KunciModul;
  label: string;
  awalan: string[];
}

export const MODUL: Modul[] = [
  { kunci: 'pesakit', label: 'Pesakit (Senarai Pelanggan)', awalan: ['/admin/pelanggan'] },
  { kunci: 'rekod', label: 'Rekod Perubatan', awalan: ['/admin/rekod'] },
  { kunci: 'bayaran', label: 'Bayaran, Resit dan Cuti Sakit', awalan: ['/admin/bayaran', '/admin/resit', '/admin/mc', '/admin/mc-berjaya'] },
  { kunci: 'temujanji', label: 'Temujanji', awalan: ['/admin/temujanji'] },
  { kunci: 'susulan', label: 'Susulan Pesakit', awalan: ['/admin/susulan'] },
  { kunci: 'ubat', label: 'Stok Ubat', awalan: ['/admin/ubat'] },
  { kunci: 'pembekal', label: 'Pembekal dan Bekalan Ubat', awalan: ['/admin/supplier', '/admin/pembekalan'] },
];

// Bahagian yang dibenarkan untuk staf baharu (admin boleh ubah di halaman Staff).
export const IZIN_LALAI: KunciModul[] = ['pesakit', 'bayaran', 'temujanji', 'susulan'];

// Hanya admin utama / doktor.
const AWALAN_PENUH_SAHAJA = [
  '/admin/doktor',
  '/admin/akaun',
  '/admin/staff',
  '/admin/tetapan',
  '/admin/log',
  '/admin/sandaran',
  '/admin/panel',
  '/admin/kehadiran/lokasi',
];

export interface Akses {
  sah: boolean;
  /** Akaun utama (tiada staff_id). */
  pemilik: boolean;
  /** Akaun staf yang dipautkan kepada doktor aktif. */
  doktor: boolean;
  /** Pemilik atau doktor: semua bahagian. */
  penuh: boolean;
  izin: KunciModul[];
  staffId: number | null;
  nama: string;
}

export const TIADA_AKSES: Akses = { sah: false, pemilik: false, doktor: false, penuh: false, izin: [], staffId: null, nama: '' };

const KUNCI_SAH = new Set<string>(MODUL.map((m) => m.kunci));

// Lajur izin disimpan sebagai teks dipisah koma. NULL = belum ditetapkan -> lalai.
// Teks kosong ('') = sengaja tiada bahagian tambahan.
export function bacaIzin(mentah: unknown): KunciModul[] {
  if (mentah === null || mentah === undefined) return [...IZIN_LALAI];
  return String(mentah).split(',').map((s) => s.trim()).filter((s): s is KunciModul => KUNCI_SAH.has(s));
}

export function simpanIzin(senarai: Iterable<unknown>): string {
  const sah = new Set<string>();
  for (const s of senarai) { const k = String(s).trim(); if (KUNCI_SAH.has(k)) sah.add(k); }
  return MODUL.map((m) => m.kunci).filter((k) => sah.has(k)).join(',');
}

function padanAwalan(laluan: string, awalan: string): boolean {
  return laluan === awalan || laluan.startsWith(awalan + '/');
}

// Kunci modul bagi satu laluan; 'penuh' = hanya admin utama / doktor; null = sentiasa dibenarkan.
export function modulUntukLaluan(laluanMentah: string): KunciModul | 'penuh' | null {
  const laluan = String(laluanMentah || '').toLowerCase().replace(/\/+$/, '') || '/';
  for (const a of AWALAN_PENUH_SAHAJA) if (padanAwalan(laluan, a)) return 'penuh';
  for (const m of MODUL) for (const a of m.awalan) if (padanAwalan(laluan, a)) return m.kunci;
  return null;
}

export function bolehLaluan(akses: Akses, laluan: string): boolean {
  if (!akses.sah) return false;
  if (akses.penuh) return true;
  const perlu = modulUntukLaluan(laluan);
  if (perlu === null) return true;
  if (perlu === 'penuh') return false;
  return akses.izin.includes(perlu);
}

export function bolehModul(akses: Akses | undefined, kunci: KunciModul): boolean {
  return !!akses && akses.sah && (akses.penuh || akses.izin.includes(kunci));
}
