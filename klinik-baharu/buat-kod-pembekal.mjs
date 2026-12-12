// Menjana SQL untuk KOD PEMBEKAL klinik percubaan (kod rahsia pemilik sistem untuk menukar tarikh tamat di /percubaan).
// Guna:  node buat-kod-pembekal.mjs "KodRahsia"   (sekurang-kurangnya 8 aksara). Kod TIDAK disimpan; hanya hash dicetak.
// Kaedah sama seperti kata laluan admin: PBKDF2-SHA256, 100000 pusingan, format "garam:hash" (hex).
import { webcrypto as crypto } from 'node:crypto';

const kod = process.argv[2];
const garamUjian = process.argv[3]; // pilihan, untuk ujian sahaja
if (!kod || kod.length < 8) {
  console.error('Guna: node buat-kod-pembekal.mjs "KodRahsia" (sekurang-kurangnya 8 aksara)');
  process.exit(1);
}
const hex = (u8) => Array.from(u8).map((b) => b.toString(16).padStart(2, '0')).join('');
const garam = garamUjian || hex(crypto.getRandomValues(new Uint8Array(16)));
const bytes = new Uint8Array(garam.length / 2);
for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(garam.substr(i * 2, 2), 16);
const bahan = await crypto.subtle.importKey('raw', new TextEncoder().encode(kod), 'PBKDF2', false, ['deriveBits']);
const bit = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: bytes, iterations: 100000, hash: 'SHA-256' }, bahan, 256);
const hash = `${garam}:${hex(new Uint8Array(bit))}`;
if (garamUjian) { console.log(hash); process.exit(0); }
console.log(`UPDATE percubaan SET kod_hash = '${hash}' WHERE id = 1;`);
