// Menjana SQL untuk kata laluan ADMIN UTAMA klinik baharu (kaedah sama seperti aplikasi:
// PBKDF2-SHA256, 100000 pusingan, garam rawak 16 bait, format "garam:hash" dalam hex).
// Guna:  node buat-kata-laluan.mjs "KataLaluanBaharu"
// Kata laluan TIDAK disimpan di mana-mana; hanya hash dicetak.
import { webcrypto as crypto } from 'node:crypto';

const kata = process.argv[2];
const garamUjian = process.argv[3]; // pilihan, untuk ujian sahaja
if (!kata || kata.length < 8) {
  console.error('Guna: node buat-kata-laluan.mjs "KataLaluan" (sekurang-kurangnya 8 aksara)');
  process.exit(1);
}
const hex = (u8) => Array.from(u8).map((b) => b.toString(16).padStart(2, '0')).join('');
const garam = garamUjian || hex(crypto.getRandomValues(new Uint8Array(16)));
const bytes = new Uint8Array(garam.length / 2);
for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(garam.substr(i * 2, 2), 16);
const bahan = await crypto.subtle.importKey('raw', new TextEncoder().encode(kata), 'PBKDF2', false, ['deriveBits']);
const bit = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: bytes, iterations: 100000, hash: 'SHA-256' }, bahan, 256);
const hash = `${garam}:${hex(new Uint8Array(bit))}`;
if (garamUjian) { console.log(hash); process.exit(0); }
console.log(`-- Jalankan pada pangkalan data klinik BAHARU (Neon SQL Editor):\nINSERT INTO admin_klinik (kata_laluan_hash) VALUES ('${hash}');`);
