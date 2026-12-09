// Bilik rawatan. Klinik yang ada beberapa doktor boleh tetapkan 2–9 bilik di Tetapan;
// setiap kali admin tekan "Panggil" mereka pilih bilik, dan skrin TV, tiket pesakit,
// notifikasi serta suara menyebut "sila masuk Bilik N". Bilangan bilik = 1 (lalai)
// bermakna TIADA pilihan bilik — semua kekal seperti sebelum ciri ini ada.
import type { Lang } from './i18n';

export const BILIK_MAKS = 9;

/** Bilangan bilik klinik (1..9). Nilai tiada/tak sah dianggap 1 (tiada pilihan bilik). */
export function bilikN(tetapan: { bilangan_bilik?: unknown } | null | undefined): number {
  const n = Number(tetapan?.bilangan_bilik);
  return Number.isInteger(n) && n >= 1 && n <= BILIK_MAKS ? n : 1;
}

/** Baca nombor bilik daripada input: mesti digit tunggal 1..n; selain itu null. */
export function bacaBilik(mentah: unknown, n: number): number | null {
  const s = String(mentah ?? '').trim();
  if (!/^[1-9]$/.test(s)) return null;
  const b = parseInt(s, 10);
  return b <= n ? b : null;
}

/** Nombor bilik yang sah daripada pangkalan data (1..9) atau null. */
export function bilikSah(v: unknown): number | null {
  const b = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isInteger(b) && b >= 1 && b <= BILIK_MAKS ? b : null;
}

export const labelBilik = (lang: Lang, b: number): string => (lang === 'en' ? `Room ${b}` : `Bilik ${b}`);
