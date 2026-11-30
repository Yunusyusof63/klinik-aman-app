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
  nama_doktor: string;
  no_pendaftaran_klinik: string;
};

export async function getTetapan(env: Env): Promise<TetapanKlinik> {
  const db = sql(env);
  const rows = await db`SELECT nama_klinik, alamat, no_telefon, logo_url, nama_doktor, no_pendaftaran_klinik FROM tetapan_klinik WHERE id = 1`;
  return rows[0] as TetapanKlinik;
}
