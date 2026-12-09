// Modul Temujanji (janji temu pesakit): pengesahan borang, format tarikh/masa dan
// mesej peringatan WhatsApp. Logik tulen di sini supaya mudah diuji; laluan
// (route) dan SQL berada dalam routes/admin.ts.
import type { Lang } from './i18n';
import { nomborWaSah } from './telefon';

export const TARIKH_SAH = /^\d{4}-\d{2}-\d{2}$/;
export const MASA_SAH = /^([01]\d|2[0-3]):[0-5]\d$/;
// Tarikh paling jauh yang dibenarkan (hari dari hari ini) — tangkap salah taip tahun.
export const HARI_MAKS_KEDEPAN = 730;

// Tarikh kalendar di Malaysia "YYYY-MM-DD" (temujanji ikut kalendar biasa,
// bukan "hari klinik" bermula 7 pagi yang dipakai untuk giliran).
export function hariIniMy(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(d);
}

function tarikhWujud(s: string): boolean {
  if (!TARIKH_SAH.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function tambahHari(tarikh: string, hari: number): string {
  const d = new Date(tarikh + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + hari);
  return d.toISOString().slice(0, 10);
}

export type NilaiTemujanji = {
  nama: string;
  no_telefon: string;
  tarikh: string;
  masa: string; // HH:MM (24 jam)
  doktorIdRaw: string; // '' = tiada / lalai
  catatan: string;
};

// Sahkan input borang. Pulang nilai yang sudah dibersihkan + mesej ralat (BM,
// dibalut t() ketika paparan) atau null jika semuanya sah.
export function semakTemujanji(
  mentah: { nama?: unknown; no_telefon?: unknown; tarikh?: unknown; masa?: unknown; doktor_id?: unknown; catatan?: unknown },
  hariIni: string,
): { nilai: NilaiTemujanji; ralat: string | null } {
  const nilai: NilaiTemujanji = {
    nama: String(mentah.nama ?? '').trim().slice(0, 120),
    no_telefon: String(mentah.no_telefon ?? '').trim().slice(0, 30),
    tarikh: String(mentah.tarikh ?? '').trim(),
    masa: String(mentah.masa ?? '').trim(),
    doktorIdRaw: /^\d{1,9}$/.test(String(mentah.doktor_id ?? '').trim()) ? String(mentah.doktor_id).trim() : '',
    catatan: String(mentah.catatan ?? '').trim().slice(0, 300),
  };
  let ralat: string | null = null;
  if (nilai.nama.length < 2 || !/\p{L}/u.test(nilai.nama)) ralat = 'Sila isi nama pesakit.';
  else if (!nomborWaSah(nilai.no_telefon)) ralat = 'Sila isi no. telefon bimbit yang sah, contoh 012-3456789.';
  else if (!tarikhWujud(nilai.tarikh)) ralat = 'Sila pilih tarikh temujanji.';
  else if (nilai.tarikh < hariIni) ralat = 'Tarikh temujanji tidak boleh sebelum hari ini.';
  else if (nilai.tarikh > tambahHari(hariIni, HARI_MAKS_KEDEPAN)) ralat = 'Tarikh terlalu jauh. Sila semak tahun.';
  else if (!MASA_SAH.test(nilai.masa)) ralat = 'Sila pilih masa temujanji (jam, minit, AM/PM).';
  return { nilai, ralat };
}

// "21:00" -> "9:00 PM" (paparan 12 jam, sama seperti modul Doktor).
export function fmtMasa12(tm: string | null | undefined): string {
  if (!tm) return '';
  const [hh, mm] = String(tm).slice(0, 5).split(':');
  const h = parseInt(hh, 10);
  if (isNaN(h)) return String(tm).slice(0, 5);
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h >= 12 ? 'PM' : 'AM'}`;
}

// "2026-12-09" -> "Rabu, 9 Dis 2026" / "Wed, 9 Dec 2026".
export function fmtTarikhTemujanji(lang: Lang, tarikh: string): string {
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ms-MY', {
    weekday: lang === 'en' ? 'short' : 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(tarikh + 'T00:00:00Z'));
}

// Pecah "HH:MM" kepada nilai pemilih 12 jam (jam 1-12, minit, AM/PM).
export function masaKePemilih(tm: string | null | undefined): { jam: string; minit: string; ampm: 'AM' | 'PM' } | null {
  if (!tm || !MASA_SAH.test(String(tm).slice(0, 5))) return null;
  const [hh, mm] = String(tm).slice(0, 5).split(':');
  const h = parseInt(hh, 10);
  return { jam: String(h % 12 === 0 ? 12 : h % 12), minit: mm, ampm: h >= 12 ? 'PM' : 'AM' };
}

// Mesej peringatan untuk pesakit (dihantar melalui wa.me).
export function binaMesejTemujanji(o: { lang: Lang; nama: string; namaKlinik: string; tarikh: string; masa: string }): string {
  const tarikhPapar = fmtTarikhTemujanji(o.lang, o.tarikh);
  const masaPapar = fmtMasa12(o.masa);
  return o.lang === 'en'
    ? `Hi ${o.nama}, this is a reminder of your appointment at ${o.namaKlinik} on ${tarikhPapar} at ${masaPapar}. Please arrive 10 minutes early. If you cannot make it, please let us know. Thank you.`
    : `Salam ${o.nama}, ini peringatan temujanji anda di ${o.namaKlinik} pada ${tarikhPapar}, jam ${masaPapar}. Sila hadir 10 minit lebih awal. Jika tidak dapat hadir, sila maklumkan kepada kami. Terima kasih.`;
}

// Status paparan: temujanji "dijadual" yang tarikhnya sudah lepas dipaparkan
// sebagai "tidak hadir" (status dalam pangkalan data tidak diubah).
export type StatusPapar = 'dijadual' | 'hadir' | 'batal' | 'tidak_hadir';
export function statusPapar(status: string, tarikh: string, hariIni: string): StatusPapar {
  if (status === 'hadir') return 'hadir';
  if (status === 'batal') return 'batal';
  return tarikh < hariIni ? 'tidak_hadir' : 'dijadual';
}
