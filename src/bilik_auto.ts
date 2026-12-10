// Bilik automatik. Bila dihidupkan di Tetapan (tetapan_klinik.bilik_auto), bilangan bilik klinik
// TIDAK ditetapkan tangan: ia mengikut doktor yang sedang bertugas hari ini.
//   • Doktor (akaun staf yang dipautkan kepada doktor) tekan Tanda Masuk → dapat bilik kosong terendah.
//   • Tanda Keluar → bilik itu kosong semula.
//   • bilangan_bilik = bilik tertinggi yang ada doktor hari ini (sekurang-kurangnya 1), dan tidak
//     diturunkan di bawah bilik yang masih ada pesakit sedang dilayan (supaya "Bilik N" pesakit itu
//     tidak hilang daripada skrin TV/tiket di tengah-tengah rawatan). Hanya pesakit yang dipanggil
//     dalam 2 jam lepas dikira — baris yang terlupa ditekan "Selesai" tidak menahan bilik sepanjang hari.
// Bilik ialah bilik fizikal: bila doktor di bilik rendah keluar, doktor di bilik tinggi TIDAK dipindahkan.
// Semua lain (TV, tiket, panggilan, borang) terus membaca bilangan_bilik seperti biasa; fail ini hanya
// mengemaskininya. Setiap pertanyaan ialah satu pernyataan (atau satu transaksi) dan selamat diulang.
//
// Hari klinik bertukar pukul 7 pagi (waktu Malaysia): ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
// — ditaip penuh dalam setiap SQL kerana templat SQL hanya menerima nilai, bukan cebisan SQL.
import { BILIK_MAKS } from './bilik';

export type InfoDoktorStaf = { doktorId: number | null; auto: boolean };

/** Doktor (aktif) yang dipautkan pada akaun staf ini + sama ada mod bilik automatik hidup. */
export async function infoDoktorStaf(db: any, staffId: number | null): Promise<InfoDoktorStaf> {
  const r = await db`
    SELECT d.id AS doktor_id, t.bilik_auto
    FROM tetapan_klinik t
    LEFT JOIN admin_staff st ON st.id = ${staffId}::int AND st.aktif = true
    LEFT JOIN doktor d ON d.id = st.doktor_id AND d.aktif = true
    WHERE t.id = 1`;
  const baris = (r[0] || {}) as any;
  const id = Number(baris.doktor_id);
  const sah = baris.doktor_id !== null && baris.doktor_id !== undefined && Number.isInteger(id) && id > 0;
  return { doktorId: sah ? id : null, auto: baris.bilik_auto === true };
}

/** Bilik doktor ini hari ini (atau null). */
export async function bilikDoktorHariIni(db: any, doktorId: number): Promise<number | null> {
  const r = await db`SELECT bilik FROM bilik_doktor WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date AND doktor_id = ${doktorId}::int ORDER BY bilik ASC LIMIT 1`;
  return r.length ? Number((r[0] as any).bilik) : null;
}

/**
 * Beri doktor bilik kosong terendah hari ini. Jika dia sudah ada bilik, bilik itu dikekalkan.
 * Dua doktor serentak: kunci utama (tarikh, bilik) menolak yang kedua → cuba lagi (maks 3 kali).
 * Pulangkan nombor bilik, atau null jika semua bilik (9) sudah penuh.
 */
export async function berikanBilik(db: any, doktorId: number): Promise<number | null> {
  for (let cuba = 0; cuba < 3; cuba++) {
    const ada = await bilikDoktorHariIni(db, doktorId);
    if (ada !== null) return ada;
    const r = await db`
      INSERT INTO bilik_doktor (tarikh, bilik, doktor_id)
      SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date, x.n, ${doktorId}::int
      FROM (SELECT MIN(g)::int AS n FROM generate_series(1, ${BILIK_MAKS}::int) g
            WHERE g NOT IN (SELECT bilik FROM bilik_doktor WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date)) x
      WHERE x.n IS NOT NULL
      ON CONFLICT (tarikh, bilik) DO NOTHING
      RETURNING bilik`;
    if (r.length) return Number((r[0] as any).bilik);
  }
  return null;
}

/** Kosongkan bilik doktor ini hari ini (Tanda Keluar). */
export async function lepaskanBilik(db: any, doktorId: number): Promise<void> {
  await db`DELETE FROM bilik_doktor WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date AND doktor_id = ${doktorId}::int`;
}

/**
 * Doktor pilih/tukar biliknya sendiri. Satu transaksi: masukkan bilik baharu (hanya jika kosong atau
 * sudah miliknya), kemudian buang bilik lamanya HANYA jika bilik baharu itu benar-benar miliknya —
 * jadi jika bilik sudah diambil doktor lain, bilik lamanya kekal. Pulangkan true jika berjaya.
 */
export async function pilihBilikSendiri(db: any, doktorId: number, bilik: number): Promise<boolean> {
  const hasil = await db.transaction([
    db`INSERT INTO bilik_doktor (tarikh, bilik, doktor_id)
       VALUES (((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date, ${bilik}::int, ${doktorId}::int)
       ON CONFLICT (tarikh, bilik) DO UPDATE SET dikemaskini_pada = now() WHERE bilik_doktor.doktor_id = EXCLUDED.doktor_id
       RETURNING bilik`,
    db`DELETE FROM bilik_doktor
       WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
         AND doktor_id = ${doktorId}::int AND bilik <> ${bilik}::int
         AND EXISTS (SELECT 1 FROM bilik_doktor b2 WHERE b2.tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date AND b2.bilik = ${bilik}::int AND b2.doktor_id = ${doktorId}::int)`,
  ]);
  return Array.isArray(hasil) && Array.isArray(hasil[0]) && hasil[0].length > 0;
}

/**
 * Kira semula bilangan_bilik (hanya jika mod automatik hidup): bilik tertinggi ada doktor hari ini,
 * atau bilik tertinggi pesakit yang sedang dilayan (dipanggil dalam 2 jam lepas) — mana lebih tinggi — antara 1 dan 9.
 * Tiada kesan bila mod automatik mati atau nilainya sudah betul.
 */
export async function kiraBilikAuto(db: any): Promise<void> {
  await db`
    UPDATE tetapan_klinik SET bilangan_bilik = x.n
    FROM (SELECT LEAST(${BILIK_MAKS}::int, GREATEST(1,
            COALESCE((SELECT max(bilik) FROM bilik_doktor WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date), 0),
            COALESCE((SELECT max(bilik) FROM pesakit_giliran
                      WHERE status = 'dipanggil' AND bilik IS NOT NULL AND dipanggil_pada > now() - interval '2 hours'
                        AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date), 0)
          ))::int AS n) x
    WHERE tetapan_klinik.id = 1 AND tetapan_klinik.bilik_auto = true AND tetapan_klinik.bilangan_bilik IS DISTINCT FROM x.n`;
}

/**
 * Bila mod automatik baru dihidupkan: doktor yang SUDAH tanda masuk hari ini (belum keluar) tetapi
 * belum ada bilik diberi bilik, ikut susunan masa masuk. Kemudian bilangan bilik dikira semula.
 */
export async function segerakDoktorHadir(db: any): Promise<void> {
  const hadir = await db`
    SELECT st.doktor_id
    FROM kehadiran k
    JOIN admin_staff st ON st.id = k.staff_id AND st.aktif = true
    JOIN doktor d ON d.id = st.doktor_id AND d.aktif = true
    WHERE k.tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AND k.masa_masuk IS NOT NULL AND k.masa_keluar IS NULL
    ORDER BY k.masa_masuk ASC`;
  const lihat = new Set<number>();
  for (const h of hadir as any[]) {
    const id = Number(h.doktor_id);
    if (!Number.isInteger(id) || lihat.has(id)) continue;
    lihat.add(id);
    await berikanBilik(db, id);
  }
  await kiraBilikAuto(db);
}

/** Dipanggil selepas Tanda Masuk berjaya. Pulangkan bilik yang diberi (atau null: bukan doktor / mod mati). Tidak pernah melontar ralat. */
export async function bilikAutoSelepasMasuk(db: any, staffId: number | null): Promise<number | null> {
  try {
    if (staffId === null) return null;
    const info = await infoDoktorStaf(db, staffId);
    if (!info.doktorId || !info.auto) return null;
    const b = await berikanBilik(db, info.doktorId);
    await kiraBilikAuto(db);
    return b;
  } catch {
    return null;
  }
}

/** Dipanggil selepas Tanda Keluar berjaya. Tidak pernah melontar ralat (kehadiran tidak boleh gagal kerana bilik). */
export async function bilikAutoSelepasKeluar(db: any, staffId: number | null): Promise<void> {
  try {
    if (staffId === null) return;
    const info = await infoDoktorStaf(db, staffId);
    if (!info.doktorId || !info.auto) return;
    await lepaskanBilik(db, info.doktorId);
    await kiraBilikAuto(db);
  } catch {
    // diabaikan
  }
}
