import type { Context } from 'hono';
import { sql } from './db';
import type { Env } from './db';
import { nomborWaSah } from './telefon';
import { TIADA_AKSES, bacaIzin } from './akses';
import type { Akses } from './akses';

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

async function pbkdf2Hex(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyAdminPassword(env: Env, password: string): Promise<boolean> {
  const db = sql(env);
  const rows = await db`SELECT kata_laluan_hash FROM admin_klinik ORDER BY id DESC LIMIT 1`;
  if (rows.length === 0) return false;
  const [saltHex, hashHex] = (rows[0].kata_laluan_hash as string).split(':');
  const computed = await pbkdf2Hex(password, saltHex);
  return computed === hashHex;
}

function randomSaltHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPassword(password: string): Promise<string> {
  const saltHex = randomSaltHex();
  const hashHex = await pbkdf2Hex(password, saltHex);
  return `${saltHex}:${hashHex}`;
}

// Kata laluan staf = no. telefon bimbit mereka. Bentuk piawai: digit sahaja dalam
// format tempatan (012-345 6789, +6012 345 6789 dan 60123456789 semuanya menjadi
// 0123456789). Pulang null jika bukan no. telefon bimbit yang sah.
export function kataLaluanDariTelefon(tel: unknown): string | null {
  const w = nomborWaSah(tel);
  if (!w) return null;
  return w.startsWith('60') ? '0' + w.slice(2) : w;
}

// Akaun staff/admin tambahan (selain akaun utama admin_klinik). Login guna
// nama + kata laluan; hanya staff yang 'aktif' dibenarkan log masuk. Nama tidak
// sensitif huruf besar/kecil (papan kekunci telefon sering menjadikan huruf pertama
// besar). Kata laluan diterima seperti ditaip; jika ia kelihatan seperti no. telefon,
// bentuk piawainya turut dicuba supaya 012-345 6789 dan 0123456789 sama sahaja.
export async function verifyStaffPassword(env: Env, nama: string, password: string): Promise<{ id: number; nama: string } | null> {
  const db = sql(env);
  const rows = await db`SELECT id, nama, kata_laluan_hash FROM admin_staff WHERE lower(nama) = lower(${nama}) AND aktif = true ORDER BY (nama = ${nama}) DESC LIMIT 1`;
  if (rows.length === 0) return null;
  const [saltHex, hashHex] = (rows[0].kata_laluan_hash as string).split(':');
  const calon = [password];
  const bentukTelefon = /^[+\d\s\-().]+$/.test(password) ? kataLaluanDariTelefon(password) : null;
  if (bentukTelefon && bentukTelefon !== password) calon.push(bentukTelefon);
  for (const c of calon) {
    if ((await pbkdf2Hex(c, saltHex)) === hashHex) return { id: rows[0].id as number, nama: rows[0].nama as string };
  }
  return null;
}

export async function createSession(env: Env, staffId?: number): Promise<string> {
  const token = crypto.randomUUID() + crypto.randomUUID();
  const db = sql(env);
  if (staffId) {
    await db`INSERT INTO admin_sesi (token, staff_id) VALUES (${token}, ${staffId})`;
  } else {
    await db`INSERT INTO admin_sesi (token) VALUES (${token})`;
  }
  return token;
}

export async function isValidSession(env: Env, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const db = sql(env);
  const rows = await db`SELECT 1 FROM admin_sesi WHERE token = ${token} AND dicipta_pada > now() - interval '30 days'`;
  return rows.length > 0;
}

// Kembalikan sama ada sesi ni ialah akaun utama (staff_id null) atau akaun
// staff (ada staff_id) — guna untuk sekat panel urus staff kepada admin utama
// sahaja (elak staff beri diri sendiri akses lebih).
export async function isOwnerSession(env: Env, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const db = sql(env);
  const rows = await db`SELECT staff_id FROM admin_sesi WHERE token = ${token} AND dicipta_pada > now() - interval '30 days'`;
  if (rows.length === 0) return false;
  return rows[0].staff_id === null;
}

// Satu pertanyaan sahaja: sesi sah + peranan + bahagian yang dibenarkan. Sesi staf
// yang akaunnya sudah dinyahaktifkan atau dipadam dianggap tidak sah (sebelum ini
// staf yang dinyahaktifkan kekal log masuk sehingga sesi tamat 30 hari).
export async function ambilAkses(env: Env, token: string | undefined): Promise<Akses> {
  if (!token) return TIADA_AKSES;
  const db = sql(env);
  const rows = await db`SELECT s.staff_id, st.nama, st.aktif, st.izin, (d.id IS NOT NULL) AS doktor
    FROM admin_sesi s
    LEFT JOIN admin_staff st ON st.id = s.staff_id
    LEFT JOIN doktor d ON d.id = st.doktor_id AND d.aktif = true
    WHERE s.token = ${token} AND s.dicipta_pada > now() - interval '30 days'`;
  if (rows.length === 0) return TIADA_AKSES;
  const r: any = rows[0];
  if (r.staff_id === null || r.staff_id === undefined) {
    return { sah: true, pemilik: true, doktor: false, penuh: true, izin: [], staffId: null, nama: 'Admin Utama' };
  }
  if (r.nama === null || r.nama === undefined || r.aktif !== true) return TIADA_AKSES;
  const doktor = r.doktor === true;
  return { sah: true, pemilik: false, doktor, penuh: doktor, izin: bacaIzin(r.izin), staffId: Number(r.staff_id), nama: String(r.nama) };
}

export function getCookie(c: Context, name: string): string | undefined {
  const header = c.req.header('Cookie');
  if (!header) return undefined;
  const parts = header.split(';').map((p) => p.trim());
  for (const p of parts) {
    const [k, ...v] = p.split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

export function setCookie(name: string, value: string, maxAgeDays = 30): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeDays * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearCookie(name: string): string {
  return `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
