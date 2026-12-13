// Pengumuman giliran sebagai FAIL AUDIO (WAV) yang dibina di pelayan.
//
// Kenapa bukan speechSynthesis di telefon pesakit: pada iPhone, suara
// speechSynthesis disenyapkan oleh suis senyap di tepi telefon dan sering tak
// berbunyi langsung walaupun acara 'onstart' dipanggil (disahkan melalui rakaman
// diagnostik pada iPhone pesakit: loceng elemen <audio> berbunyi, suara tidak).
// Elemen <audio> tidak disekat oleh suis senyap, jadi suara dihantar sebagai fail.
//
// Klip perkataan (src/suara_data.ts) dijana dengan espeak-ng; nombor disusun
// perkataan demi perkataan ("dua puluh tiga"). Nama pesakit tidak disebut dalam
// fail ini (klip tetap sahaja) — pesakit dipanggil dengan NOMBOR GILIRAN sahaja.
import { KLIP_SUARA } from './suara_data';

export const KADAR_SUARA = 11025;
export type BahasaSuara = 'ms' | 'en';

const cache: Record<string, Int16Array> = {};
function klip(kunci: string): Int16Array | null {
  if (cache[kunci]) return cache[kunci];
  const b64 = KLIP_SUARA[kunci];
  if (!b64) return null;
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  cache[kunci] = new Int16Array(u8.buffer, 0, u8.length >> 1);
  return cache[kunci];
}

/** Perkataan (kunci klip) bagi nombor 1..999, atau null jika di luar julat. Melayu: 1-99 sebagai nombor biasa ("dua puluh tiga"), 100-999 angka demi angka ("sembilan kosong dua"). */
export function perkataanNombor(bahasa: BahasaSuara, n: number): string[] | null {
  if (!Number.isInteger(n) || n < 1 || n > 999) return null;
  const k: string[] = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (bahasa === 'ms' && n >= 100) {
    // Nombor 3 angka disebut angka demi angka: 902 -> "sembilan kosong dua".
    for (const d of String(n)) k.push(d === '0' ? 'kosong' : d);
    return k;
  }
  if (bahasa === 'ms') {
    if (r >= 1 && r <= 9) k.push(String(r));
    else if (r === 10) k.push('sepuluh');
    else if (r === 11) k.push('sebelas');
    else if (r >= 12 && r <= 19) k.push(String(r - 10), 'belas');
    else if (r >= 20) {
      k.push(String(Math.floor(r / 10)), 'puluh');
      if (r % 10) k.push(String(r % 10));
    }
  } else {
    if (h > 0) k.push(String(h), 'hundred');
    if (r >= 1 && r <= 19) k.push(String(r));
    else if (r >= 20) {
      k.push(String(Math.floor(r / 10) * 10));
      if (r % 10) k.push(String(r % 10));
    }
  }
  return k;
}

function senyap(saat: number): Int16Array {
  return new Int16Array(Math.floor(KADAR_SUARA * saat));
}

// Loceng dua-nada (sama seperti yang dijana dalam halaman tiket).
function loceng(saat: number): Int16Array {
  const n = Math.floor(KADAR_SUARA * saat);
  const o = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / KADAR_SUARA;
    const k = t % 0.55;
    const f = Math.floor(t / 0.55) % 2 === 0 ? 880 : 1175;
    const env = k < 0.01 ? k / 0.01 : Math.exp(-(k - 0.01) * 5);
    const x = Math.sin(2 * Math.PI * f * t) * env * 0.85;
    o[i] = Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  }
  return o;
}

function suaraNombor(bahasa: BahasaSuara, n: number, bilik?: number): Int16Array | null {
  const kata = perkataanNombor(bahasa, n);
  if (!kata) return null;
  // Dengan bilik: "nombor N, sila masuk bilik rawatan <bilik>" (cth. "... bilik rawatan dua").
  const urutan = ['nombor', ...kata, 'frasa', ...(bilik ? [String(bilik)] : [])];
  const bahagian: Int16Array[] = [];
  urutan.forEach((kunci, i) => {
    const c = klip(bahasa + '/' + kunci);
    if (!c) throw new Error('klip tiada: ' + bahasa + '/' + kunci);
    if (i > 0) bahagian.push(senyap(kunci === 'frasa' ? 0.28 : (bilik && i === urutan.length - 1 ? 0.14 : 0.07)));
    bahagian.push(c);
  });
  return gabung(bahagian);
}

function gabung(bahagian: Int16Array[]): Int16Array {
  let jum = 0;
  for (const b of bahagian) jum += b.length;
  const o = new Int16Array(jum);
  let p = 0;
  for (const b of bahagian) {
    o.set(b, p);
    p += b.length;
  }
  return o;
}

function bungkusWav(pcm: Int16Array): Uint8Array {
  const data = pcm.length * 2;
  const buf = new ArrayBuffer(44 + data);
  const v = new DataView(buf);
  const tulis = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  tulis(0, 'RIFF'); v.setUint32(4, 36 + data, true); tulis(8, 'WAVE'); tulis(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, KADAR_SUARA, true); v.setUint32(28, KADAR_SUARA * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tulis(36, 'data'); v.setUint32(40, data, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i], true);
  return new Uint8Array(buf);
}

/**
 * Pengumuman penuh: loceng, "nombor N, sila masuk bilik rawatan", jeda, ulang sekali.
 * Mengembalikan fail WAV, atau null jika nombor di luar julat 1..999.
 */
export function binaPengumuman(bahasa: BahasaSuara, n: number, bilik?: number): Uint8Array | null {
  if (bilik !== undefined && !(Number.isInteger(bilik) && bilik >= 1 && bilik <= 9)) return null;
  const suara = suaraNombor(bahasa, n, bilik);
  if (!suara) return null;
  const sekali = [loceng(2.2), senyap(0.5), suara];
  return bungkusWav(gabung([...sekali, senyap(2.0), ...sekali]));
}

const KATA_DIGIT: Record<string, string> = { '0': 'kosong', '1': 'satu', '2': 'dua', '3': 'tiga', '4': 'empat', '5': 'lima', '6': 'enam', '7': 'tujuh', '8': 'lapan', '9': 'sembilan' };

/** Ayat pengumuman Bahasa Melayu bagi nombor 1..999, cth. "Nombor empat belas, sila masuk bilik rawatan." */
export function teksPengumumanMs(n: number, bilik?: number): string | null {
  const kata = perkataanNombor('ms', n);
  if (!kata) return null;
  if (bilik !== undefined && !(Number.isInteger(bilik) && bilik >= 1 && bilik <= 9)) return null;
  return 'Nombor ' + kata.map((k) => KATA_DIGIT[k] || k).join(' ') + ', sila masuk bilik rawatan' + (bilik ? ' ' + KATA_DIGIT[String(bilik)] : '') + '.';
}

const KATA_EN: Record<string, string> = { '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine' };
const KATA_EN_BELAS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const KATA_EN_PULUH = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Nombor 1..999 sebagai perkataan English: 1-99 sebutan biasa ("twenty three"), 100-999 digit demi digit ("nine zero two") supaya jelas. */
export function kataNomborEn(n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > 999) return null;
  if (n >= 100) return String(n).split('').map((d) => KATA_EN[d]).join(' ');
  if (n < 10) return KATA_EN[String(n)];
  if (n < 20) return KATA_EN_BELAS[n - 10];
  return KATA_EN_PULUH[Math.floor(n / 10)] + (n % 10 ? ' ' + KATA_EN[String(n % 10)] : '');
}

/** Ayat pengumuman English bagi nombor 1..999, cth. "Number fourteen, please come to the treatment room." */
export function teksPengumumanEn(n: number, bilik?: number): string | null {
  const kata = kataNomborEn(n);
  if (!kata) return null;
  if (bilik !== undefined && !(Number.isInteger(bilik) && bilik >= 1 && bilik <= 9)) return null;
  return 'Number ' + kata + ', please come to ' + (bilik ? 'treatment room ' + KATA_EN[String(bilik)] : 'the treatment room') + '.';
}
