// Padanan KABUR no. K/P + nama, untuk cari telefon pesakit lama bila imbasan
// MyKad tersilap baca beberapa digit/huruf (cth. 660301 dibaca 880301).
//
// Sengaja ketat supaya telefon orang lain tak terisi pada pesakit yang salah:
//  - 4 digit terakhir (nombor siri + digit jantina) mesti SAMA PERSIS. Kembar
//    atau adik-beradik yang lahir hari & tempat sama hanya berbeza pada digit
//    ini, jadi mereka tak akan terpadan.
//  - 8 digit pertama (tarikh lahir + kod tempat lahir) boleh beza maksimum 3
//    digit, dan setiap beza mesti pasangan yang lazim keliru oleh OCR
//    (cth. 6/8, 0/8, 1/7).
//  - nama mesti hampir sama (>= 80%), dan hanya SATU telefon yang lulus.

const PASANGAN_KELIRU = new Set(
  [['0', '8'], ['6', '8'], ['0', '6'], ['3', '8'], ['5', '6'], ['1', '7'], ['2', '7'], ['4', '9']].flatMap(([a, b]) => [a + b, b + a]),
);

export const AMBANG_NAMA = 0.8;

export function digitSahaja(s: unknown): string {
  return String(s ?? '').replace(/\D/g, '');
}

export function padanKpKabur(imbas: string, simpan: string): boolean {
  if (imbas.length !== 12 || simpan.length !== 12) return false;
  if (imbas.slice(8) !== simpan.slice(8)) return false;
  let beza = 0;
  for (let i = 0; i < 8; i++) {
    if (imbas[i] === simpan[i]) continue;
    if (!PASANGAN_KELIRU.has(imbas[i] + simpan[i])) return false;
    beza++;
  }
  return beza <= 3;
}

// Kesamaan nama 0..1 (1 - jarak Levenshtein / panjang terpanjang).
export function samaNama(a: string, b: string): number {
  const bersih = (s: string) => s.toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
  const x = bersih(a);
  const y = bersih(b);
  if (!x || !y) return 0;
  let sebelum = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const kini = [i];
    for (let j = 1; j <= y.length; j++) {
      kini[j] = Math.min(sebelum[j] + 1, kini[j - 1] + 1, sebelum[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    sebelum = kini;
  }
  return 1 - sebelum[y.length] / Math.max(x.length, y.length);
}

export type CalonPesakit = { nama: string; no_kp: string | null; no_telefon: string | null };

// Pulang no. telefon jika TEPAT SATU telefon lulus semua syarat, selain itu null.
export function pilihTelefonKabur(imbasKp: string, imbasNama: string, calon: CalonPesakit[]): string | null {
  const kp = digitSahaja(imbasKp);
  const lulus = calon.filter(
    (c) => !!c.no_telefon && padanKpKabur(kp, digitSahaja(c.no_kp)) && samaNama(imbasNama, c.nama) >= AMBANG_NAMA,
  );
  const telefon = [...new Set(lulus.map((c) => String(c.no_telefon)))];
  return telefon.length === 1 ? telefon[0] : null;
}
