// Anggaran masa menunggu (minit) untuk tiket pesakit dan skrin TV.
//
// "Selang" = purata minit antara dua panggilan berturut-turut dalam SATU bilik.
//   1. Kalau admin isi "Masa purata seorang pesakit (minit)" di Tetapan -> guna nombor itu.
//   2. Kalau tidak, ambil MEDIAN selang sebenar klinik sendiri (14 hari lepas), hanya daripada
//      panggilan yang pesakit seterusnya SUDAH menunggu (barisan tak kosong; kalau tak, selang
//      itu cuma masa menunggu pesakit datang, bukan kelajuan klinik) dan selang 1–40 minit
//      (rehat / doktor tiada tak dikira). Perlu sekurang-kurangnya 8 selang; kurang daripada
//      itu TIADA anggaran (lebih baik tak papar daripada papar nombor teka-teka).
// Anggaran = baki × selang ÷ bilangan bilik. Dipapar bundar ke 5 minit terdekat.
//
// Keputusan disimpan sementara dalam ingatan selama 2 minit (tiket pesakit & TV poll setiap
// beberapa saat; satu pertanyaan serentak untuk semua). Semua ralat -> tiada anggaran; halaman
// tiket/TV tak pernah gagal kerana anggaran.
import type { sql } from './db';
import type { Lang } from './i18n';
import { bilikN } from './bilik';

type Db = ReturnType<typeof sql>;

export type Selang = { minit: number; bilik: number } | null;

export const SAMPEL_MIN = 8;
export const SELANG_MIN = 2;
export const SELANG_MAKS = 30;
const TTL_LALAI_MS = 120_000;

let simpanan: { pada: number; nilai: Selang } | null = null;

/** Masa purata seorang pesakit yang diisi admin: integer 1..60, selain itu null (= automatik). */
export function bacaMinitSeorang(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 60 ? n : null;
}

/** Selang minit setiap pesakit setiap bilik + bilangan bilik semasa; null = tiada anggaran. */
export async function selangPanggilan(db: Db): Promise<Selang> {
  const ttl = Number((globalThis as any).__anggaranTtlMs ?? TTL_LALAI_MS);
  const kini = Date.now();
  if (simpanan && kini - simpanan.pada < ttl) return simpanan.nilai;
  let nilai: Selang = null;
  try {
    const rows = (await db`
      WITH p AS (
        SELECT COALESCE(bilik, 0) AS b, dicipta_pada, dipanggil_pada,
               ((dipanggil_pada AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date AS hari
        FROM pesakit_giliran
        WHERE dipanggil_pada IS NOT NULL AND dipanggil_pada > now() - interval '14 days'
      ), g AS (
        SELECT extract(epoch FROM (dipanggil_pada - lag(dipanggil_pada) OVER w)) / 60.0 AS minit,
               dicipta_pada <= lag(dipanggil_pada) OVER w AS beratur
        FROM p WINDOW w AS (PARTITION BY b, hari ORDER BY dipanggil_pada)
      ), s AS (
        SELECT count(*)::int AS sampel, percentile_cont(0.5) WITHIN GROUP (ORDER BY minit) AS median
        FROM g WHERE beratur AND minit BETWEEN 1 AND 40
      )
      SELECT s.sampel, s.median,
             (SELECT minit_seorang FROM tetapan_klinik WHERE id = 1) AS manual,
             (SELECT bilangan_bilik FROM tetapan_klinik WHERE id = 1) AS bilik
      FROM s
    `) as any[];
    const r = rows && rows[0];
    if (r) {
      const bilik = bilikN({ bilangan_bilik: r.bilik });
      const manual = bacaMinitSeorang(r.manual);
      const median = Number(r.median);
      if (manual !== null) nilai = { minit: manual, bilik };
      else if (Number(r.sampel) >= SAMPEL_MIN && Number.isFinite(median) && median > 0) {
        nilai = { minit: Math.min(SELANG_MAKS, Math.max(SELANG_MIN, median)), bilik };
      }
    }
  } catch {
    nilai = null;
  }
  simpanan = { pada: kini, nilai };
  return nilai;
}

/** Kosongkan ingatan (cth. selepas admin ubah Tetapan) supaya perubahan nampak serta-merta. */
export function kosongkanSimpananAnggaran(): void {
  simpanan = null;
}

/** Anggaran minit sebelum giliran dipanggil bagi pesakit dengan `baki` orang sebelumnya; null = tiada. */
export function anggaranMinit(baki: unknown, selang: Selang): number | null {
  const b = Number(baki);
  if (!selang || !Number.isFinite(b) || b < 1) return null;
  const m = (b * selang.minit) / Math.max(1, selang.bilik);
  return Number.isFinite(m) && m > 0 ? m : null;
}

/** Anggaran untuk pesakit BAHARU yang akan ambil nombor sekarang (skrin TV). Tiada orang menunggu = tiada. */
export function anggaranPesakitBaharu(menunggu: unknown, selang: Selang): number | null {
  const n = Number(menunggu);
  if (!Number.isFinite(n) || n < 1) return null;
  return anggaranMinit(n + 1, selang);
}

/** Teks paparan: "kira-kira 15 minit" / "kurang 5 minit" / "lebih 2 jam"; kosong jika tiada anggaran. */
export function labelAnggaran(lang: Lang, minit: number | null): string {
  if (minit === null || !Number.isFinite(minit) || minit <= 0) return '';
  const en = lang === 'en';
  if (minit < 5) return en ? 'under 5 minutes' : 'kurang 5 minit';
  const r = Math.round(minit / 5) * 5;
  if (r >= 120) return en ? 'over 2 hours' : 'lebih 2 jam';
  if (r >= 60) {
    const j = Math.floor(r / 60);
    const mnt = r % 60;
    return en ? `about ${j} hr${mnt ? ` ${mnt} min` : ''}` : `kira-kira ${j} jam${mnt ? ` ${mnt} minit` : ''}`;
  }
  return en ? `about ${r} minutes` : `kira-kira ${r} minit`;
}
