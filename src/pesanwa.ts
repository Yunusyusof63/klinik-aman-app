// Mesej WhatsApp dokumen pesakit: resit bayaran dan/atau sijil cuti sakit.
// wa.me hanya boleh bawa TEKS, jadi dokumen dihantar sebagai pautan awam dalam
// satu mesej. Bila kedua-dua dokumen wujud untuk lawatan yang sama, ia
// digabungkan dalam SATU mesej.
import type { Lang } from './i18n';

export type DokResit = { no: string; jumlahRm: number; pautan: string };
export type DokMc = { bilanganHari: number; mula: string; akhir: string; pautan: string };

export function binaMesejDokumen(o: { lang: Lang; nama: string; namaKlinik: string; resit?: DokResit | null; mc?: DokMc | null }): string {
  const en = o.lang === 'en';
  const { nama, namaKlinik, resit, mc } = o;
  const rm = resit ? Number(resit.jumlahRm).toFixed(2) : '';
  if (resit && mc) {
    return en
      ? `Hi ${nama}, here are your documents from ${namaKlinik}:\n\n1) Payment receipt (RM ${rm}, Receipt No.: ${resit.no}):\n${resit.pautan}\n\n2) Medical leave certificate (${mc.bilanganHari} day(s), ${mc.mula} to ${mc.akhir}):\n${mc.pautan}`
      : `Salam ${nama}, berikut dokumen anda dari ${namaKlinik}:\n\n1) Resit pembayaran (RM ${rm}, No. Resit: ${resit.no}):\n${resit.pautan}\n\n2) Sijil cuti sakit (${mc.bilanganHari} hari, ${mc.mula} hingga ${mc.akhir}):\n${mc.pautan}`;
  }
  if (mc) {
    return en
      ? `Hi ${nama}, here is your medical leave certificate from ${namaKlinik} (${mc.bilanganHari} day(s), ${mc.mula} to ${mc.akhir}). View/download the certificate at: ${mc.pautan}`
      : `Salam ${nama}, berikut sijil cuti sakit anda dari ${namaKlinik} (${mc.bilanganHari} hari, ${mc.mula} hingga ${mc.akhir}). Lihat/muat turun sijil di: ${mc.pautan}`;
  }
  if (resit) {
    return en
      ? `Hi ${nama}, here is your payment receipt at ${namaKlinik} (RM ${rm}, Receipt No.: ${resit.no}). View/download the receipt at: ${resit.pautan}`
      : `Salam ${nama}, berikut resit pembayaran anda di ${namaKlinik} (RM ${rm}, No. Resit: ${resit.no}). Lihat/muat turun resit di: ${resit.pautan}`;
  }
  return '';
}

export const TOKEN_MC_SAH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function fmtTarikhPendek(lang: Lang, d: Date | string): string {
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ms-MY', { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(d));
}
