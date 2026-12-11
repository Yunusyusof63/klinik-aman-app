import { neon } from '@neondatabase/serverless';

export type Env = {
  DATABASE_URL: string;
  APP_NAME: string;
  AI: Ai;
};

export function sql(env: Env) {
  return neon(env.DATABASE_URL);
}

export type TetapanKlinik = {
  nama_klinik: string;
  alamat: string;
  no_telefon: string;
  logo_url: string;
  // Versi bersih logo khas untuk PDF (tanpa bingkai, latar telus). Pilihan: jika kosong, PDF guna logo_url.
  logo_pdf_url?: string | null;
  nama_doktor: string;
  no_pendaftaran_klinik: string;
  lokasi_lat: number | null;
  lokasi_lng: number | null;
  radius_meter: number;
  qr_bayaran_url: string | null;
  doktor_hadir: boolean;
  doktor_tiada_sejak: string | null;
  doktor_dijangka_tiba: string | null;
  tandatangan_doktor_url: string | null;
  cop_klinik_url: string | null;
  // Bilangan bilik rawatan (1 = tiada pilihan bilik; 2–9 = pilih bilik semasa Panggil).
  bilangan_bilik: number;
  // Bilik automatik: bilangan bilik mengikut doktor yang Tanda Masuk hari ini (lihat src/bilik_auto.ts).
  bilik_auto?: boolean;
  // Masa purata seorang pesakit (minit, 1–60) untuk anggaran masa menunggu; null = automatik ikut data klinik.
  minit_seorang?: number | null;
};

export async function getTetapan(env: Env): Promise<TetapanKlinik> {
  const db = sql(env);
  const rows = await db`SELECT nama_klinik, alamat, no_telefon, logo_url, logo_pdf_url, nama_doktor, no_pendaftaran_klinik, lokasi_lat, lokasi_lng, radius_meter, qr_bayaran_url, doktor_hadir, doktor_tiada_sejak, doktor_dijangka_tiba, tandatangan_doktor_url, cop_klinik_url, bilangan_bilik, bilik_auto, minit_seorang FROM tetapan_klinik WHERE id = 1`;
  const t = rows[0] as TetapanKlinik;
  if (t && doktorLewatHariLepas(t)) {
    // Hari klinik baharu: tanda "Doktor Belum Sampai" yang dibiarkan semalam dilaraskan kembali kepada "Sudah Sampai"
    // supaya pesakit tidak nampak notis lewat yang basi. Syarat dalam SQL menjamin hanya tanda sebelum hari ini
    // (waktu Malaysia) yang dilaraskan; jika UPDATE gagal, paparan tetap betul untuk permintaan ini.
    t.doktor_hadir = true;
    t.doktor_tiada_sejak = null;
    t.doktor_dijangka_tiba = null;
    try {
      await db`UPDATE tetapan_klinik SET doktor_hadir = true, doktor_tiada_sejak = NULL, doktor_dijangka_tiba = NULL
               WHERE id = 1 AND doktor_hadir = false AND doktor_tiada_sejak IS NOT NULL
                 AND doktor_tiada_sejak < (date_trunc('day', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur')`;
    } catch {
      /* dilaras semula pada permintaan seterusnya */
    }
  }
  return t;
}

const FORMAT_HARI_MY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' });

// Doktor ditanda "belum sampai" pada hari kalendar Malaysia yang sudah lepas (bukan hari ini)?
export function doktorLewatHariLepas(t: { doktor_hadir: boolean; doktor_tiada_sejak: string | null }, kini: Date = new Date()): boolean {
  if (t.doktor_hadir !== false || !t.doktor_tiada_sejak) return false;
  const sejak = new Date(t.doktor_tiada_sejak);
  if (Number.isNaN(sejak.getTime())) return false;
  return FORMAT_HARI_MY.format(sejak) < FORMAT_HARI_MY.format(kini);
}
