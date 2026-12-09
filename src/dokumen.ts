// Dokumen satu lawatan (resit bayaran + sijil cuti sakit) — dimuat berdasarkan
// giliran_id supaya kedua-duanya boleh dihantar dalam SATU mesej WhatsApp.
import { binaMesejDokumen, fmtTarikhPendek, type DokResit, type DokMc } from './pesanwa';
import type { Lang } from './i18n';

export type MaklumatMc = { id: number; token: string; bilanganHari: number; mula: string; akhir: string };
export type MaklumatResit = { noResit: string; jumlahRm: number };

// Sijil cuti sakit TERKINI untuk lawatan ini (null jika tiada).
export async function muatMcLawatan(db: any, giliranId: number | string): Promise<MaklumatMc | null> {
  const rows = await db`
    SELECT id, token::text AS token, bilangan_hari, tarikh_mula::text AS mula, tarikh_akhir::text AS akhir
    FROM sijil_mc WHERE giliran_id = ${giliranId} ORDER BY dicipta_pada DESC, id DESC LIMIT 1`;
  if (!rows || rows.length === 0) return null;
  const r = rows[0] as any;
  return { id: Number(r.id), token: String(r.token), bilanganHari: Number(r.bilangan_hari), mula: String(r.mula), akhir: String(r.akhir) };
}

// Resit bayaran TERKINI untuk lawatan ini (null jika belum bayar).
export async function muatResitLawatan(db: any, giliranId: number | string): Promise<MaklumatResit | null> {
  const rows = await db`
    SELECT no_resit, jumlah_rm FROM bayaran WHERE giliran_id = ${giliranId} ORDER BY dicipta_pada DESC, id DESC LIMIT 1`;
  if (!rows || rows.length === 0) return null;
  const r = rows[0] as any;
  return { noResit: String(r.no_resit), jumlahRm: Number(r.jumlah_rm) };
}

// Kunci penanda WhatsApp (jadual wa_dihantar) untuk dokumen.
export function kunciResit(noResit: string): string {
  return ('resit:' + noResit.toLowerCase().replace(/[^a-z0-9_-]/g, '_')).slice(0, 60);
}
export function kunciMc(idMc: number): string {
  return 'mc:' + idMc;
}

// Mesej + pautan wa.me untuk lawatan ini. Resit dan/atau sijil — apa yang ada
// sahaja dimasukkan; keduanya ada → satu mesej gabungan.
export function binaPautanWaDokumen(o: {
  lang: Lang; origin: string; nama: string; namaKlinik: string; noWa: string;
  resit: MaklumatResit | null; mc: MaklumatMc | null;
}): { mesej: string; pautanWa: string; kunciUtama: string; kunciLain: string[] } {
  const resit: DokResit | null = o.resit ? { no: o.resit.noResit, jumlahRm: o.resit.jumlahRm, pautan: `${o.origin}/resit/${o.resit.noResit}` } : null;
  const mc: DokMc | null = o.mc
    ? { bilanganHari: o.mc.bilanganHari, mula: fmtTarikhPendek(o.lang, o.mc.mula + 'T00:00:00Z'), akhir: fmtTarikhPendek(o.lang, o.mc.akhir + 'T00:00:00Z'), pautan: `${o.origin}/sijil/${o.mc.token}` }
    : null;
  const mesej = binaMesejDokumen({ lang: o.lang, nama: o.nama, namaKlinik: o.namaKlinik, resit, mc });
  const kunci: string[] = [];
  if (o.resit) kunci.push(kunciResit(o.resit.noResit));
  if (o.mc) kunci.push(kunciMc(o.mc.id));
  return {
    mesej,
    pautanWa: `https://wa.me/${o.noWa}?text=${encodeURIComponent(mesej)}`,
    kunciUtama: kunci[0] || '',
    kunciLain: kunci.slice(1),
  };
}
