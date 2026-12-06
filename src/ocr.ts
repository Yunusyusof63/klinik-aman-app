import type { Env } from './db';

export type IcData = {
  nama: string;
  no_kp: string;
  alamat: string;
};

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function extractJson(text: unknown): any {
  if (typeof text !== 'string') return null;
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

// Format 6-2-4, 6 digit pertama mesti tarikh lahir YYMMDD yang munasabah
// (bulan 01-12, hari 01-31). Jangan sekali-kali letak nombor K/P sebenar
// sebagai contoh dalam arahan di atas: model akan salin contoh itu bila gambar
// kabur, lalu pesakit lain dapat K/P yang bukan milik mereka.
export function noKpOcrBolehDipercayai(noKp: string): boolean {
  if (!/^\d{6}-\d{2}-\d{4}$/.test(noKp)) return false;
  const bulan = Number(noKp.slice(2, 4));
  const hari = Number(noKp.slice(4, 6));
  return bulan >= 1 && bulan <= 12 && hari >= 1 && hari <= 31;
}

/**
 * sisi: 'depan' extracts nama + no_kp + alamat (MyKad terkini cetak alamat di muka depan sekali).
 *       'belakang' kekal disokong untuk MyKad versi lama yang cetak alamat di belakang.
 */
export async function ocrMyKad(env: Env, imageBuf: ArrayBuffer, mimeType: string, sisi: 'depan' | 'belakang'): Promise<Partial<IcData>> {
  const base64 = arrayBufferToBase64(imageBuf);
  const imageDataUrl = `data:${mimeType};base64,${base64}`;

  const instruksi =
    sisi === 'depan'
      ? `Ini ialah gambar bahagian DEPAN kad pengenalan (MyKad) Malaysia. Susunan teks pada kad biasanya begini, dari atas ke bawah:
1. Nombor kad pengenalan (12 digit dengan sengkang, format NNNNNN-NN-NNNN di mana N ialah digit sebenar yang tercetak pada kad)
2. NAMA PENUH individu (baris sendiri, biasanya huruf besar, DI BAWAH nombor kad pengenalan dan DI ATAS alamat)
3. Alamat (beberapa baris)
4. Di sebelah gambar/foto: perkataan seperti "WARGANEGARA", "ISLAM"/agama lain, "LELAKI"/"PEREMPUAN" — ini BUKAN nama, JANGAN jadikan medan "nama".

PENTING untuk no_kp: nombor kad pengenalan MESTI tepat 12 digit dalam format 6-2-4 (NNNNNN-NN-NNNN). Salin HANYA digit yang benar-benar nampak pada gambar ini. JANGAN pulangkan nombor contoh, nombor rekaan atau hanya sebahagian nombor — kalau kamu tidak pasti/tidak dapat baca KESEMUA 12 digit dengan jelas, pulangkan rentetan kosong "" untuk medan no_kp.

Baca teks pada kad dan kembalikan HANYA JSON tanpa apa-apa teks lain, dalam format ini:
{"nama": "<nama penuh individu sahaja, TANPA perkataan warganegara/agama/jantina>", "no_kp": "<mesti 12 digit penuh format 6-2-4 dengan sengkang, atau rentetan kosong jika tidak pasti>", "alamat": "<alamat penuh jika tercetak pada kad, gabungkan semua baris alamat dengan koma>"}
Jika mana-mana maklumat tidak dapat dibaca dengan jelas atau tidak ada pada kad, biarkan nilai itu sebagai rentetan kosong "".`
      : `Ini ialah gambar bahagian BELAKANG kad pengenalan (MyKad) Malaysia, yang mengandungi alamat. Baca alamat penuh pada kad dan kembalikan HANYA JSON tanpa apa-apa teks lain, dalam format ini:
{"alamat": "<alamat penuh seperti pada kad, gabungkan semua baris alamat dengan koma>"}
Jika alamat tidak dapat dibaca dengan jelas, biarkan nilai itu sebagai rentetan kosong "".`;

  const messages = [
    { role: 'system', content: 'Anda adalah pembantu OCR yang membaca kad pengenalan Malaysia dan mengembalikan output JSON yang tepat sahaja, tanpa penjelasan tambahan.' },
    { role: 'user', content: instruksi },
  ];

  const result: any = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
    messages,
    image: imageDataUrl,
    max_tokens: 512,
  });

  const rawResponse: unknown = result?.response;
  // Model ini kadangkala pulangkan objek JSON terus dalam `response`, kadangkala
  // sebagai teks yang mengandungi JSON. Tangani kedua-duanya.
  let parsed: any = null;
  if (typeof rawResponse === 'string') {
    parsed = extractJson(rawResponse);
  } else if (rawResponse && typeof rawResponse === 'object') {
    parsed = rawResponse;
  }

  const out: Partial<IcData> & { _debug?: string } = {};
  if (parsed) {
    if (typeof parsed.nama === 'string') out.nama = parsed.nama.trim();
    if (typeof parsed.alamat === 'string') out.alamat = parsed.alamat.trim();
    if (typeof parsed.no_kp === 'string') {
      // Nombor KP Malaysia sah MESTI format 6-2-4 digit (NNNNNN-NN-NNNN).
      // Model vision kadangkala hanya baca sebahagian (cth. gambar kabur/silau),
      // menghasilkan rentetan pendek yang tak lengkap (cth. "10-6717"). Papar
      // nombor separa/salah lebih bahaya daripada kosong, jadi kalau format tak
      // sah, biarkan kosong supaya pengguna nampak jelas perlu isi/semak manual
      // dari kad sebenar, bukan simpan/papar nombor IC yang silap.
      const bersih = parsed.no_kp.trim().replace(/\s+/g, '');
      out.no_kp = noKpOcrBolehDipercayai(bersih) ? bersih : '';
    }
  }
  // Jika tiada medan berjaya diisi (cth. gambar kabur), sertakan respons mentah untuk bantu diagnosis.
  if (!out.nama && !out.no_kp && !out.alamat) {
    let debugSource: string;
    if (typeof rawResponse === 'string') {
      debugSource = rawResponse;
    } else {
      try {
        debugSource = JSON.stringify(result);
      } catch {
        debugSource = String(result);
      }
    }
    out._debug = debugSource.slice(0, 500);
  }
  return out;
}

export type ItemResit = { nama: string; kuantiti: number; unit: string; harga_rm: number | null };
export type ResitPembekalData = { items: ItemResit[]; jumlah_rm: number | null; _debug?: string };

/**
 * Imbas resit/invois/nota penghantaran daripada pembekal, keluarkan senarai
 * item (nama, kuantiti, unit, harga seunit jika ada) + jumlah keseluruhan,
 * supaya admin klinik tak perlu taip manual sebelum sahkan ke dalam stok.
 */
export async function ocrResitPembekal(env: Env, imageBuf: ArrayBuffer, mimeType: string): Promise<ResitPembekalData> {
  const base64 = arrayBufferToBase64(imageBuf);
  const imageDataUrl = `data:${mimeType};base64,${base64}`;

  const instruksi = `Ini ialah gambar resit, invois, atau nota penghantaran daripada pembekal ubat/bekalan klinik. Baca setiap baris barang pada resit ini.

Kembalikan HANYA JSON tanpa apa-apa teks lain, dalam format ini:
{"items": [{"nama": "<nama barang/ubat>", "kuantiti": <nombor kuantiti>, "unit": "<unit cth. biji/kotak/botol/tiub, jika tiada letak \\"biji\\">", "harga_rm": <harga untuk baris itu dalam RM, nombor sahaja tanpa simbol RM, atau null jika tidak kelihatan>}], "jumlah_rm": <jumlah keseluruhan resit dalam RM, nombor sahaja, atau null jika tidak kelihatan>}

Jika resit tidak jelas atau tiada barang dapat dikesan, pulangkan {"items": [], "jumlah_rm": null}.`;

  const messages = [
    { role: 'system', content: 'Anda adalah pembantu OCR yang membaca resit/invois pembekal dan mengembalikan output JSON yang tepat sahaja, tanpa penjelasan tambahan.' },
    { role: 'user', content: instruksi },
  ];

  const result: any = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
    messages,
    image: imageDataUrl,
    max_tokens: 1024,
  });

  const rawResponse: unknown = result?.response;
  let parsed: any = null;
  if (typeof rawResponse === 'string') {
    parsed = extractJson(rawResponse);
  } else if (rawResponse && typeof rawResponse === 'object') {
    parsed = rawResponse;
  }

  const out: ResitPembekalData = { items: [], jumlah_rm: null };
  if (parsed && Array.isArray(parsed.items)) {
    out.items = parsed.items
      .filter((it: any) => it && typeof it.nama === 'string' && it.nama.trim())
      .map((it: any) => ({
        nama: String(it.nama).trim(),
        kuantiti: Number.isFinite(Number(it.kuantiti)) ? Math.max(0, Math.round(Number(it.kuantiti))) : 1,
        unit: typeof it.unit === 'string' && it.unit.trim() ? it.unit.trim() : 'biji',
        harga_rm: Number.isFinite(Number(it.harga_rm)) ? Number(it.harga_rm) : null,
      }));
  }
  if (parsed && Number.isFinite(Number(parsed.jumlah_rm))) {
    out.jumlah_rm = Number(parsed.jumlah_rm);
  }

  if (out.items.length === 0) {
    let debugSource: string;
    if (typeof rawResponse === 'string') {
      debugSource = rawResponse;
    } else {
      try {
        debugSource = JSON.stringify(result);
      } catch {
        debugSource = String(result);
      }
    }
    out._debug = debugSource.slice(0, 500);
  }
  return out;
}

export type PerbelanjaanData = { tarikh: string; kategori: string; keterangan: string; jumlah_rm: number | null; _debug?: string };

const KATEGORI_SAH = ['sewa', 'utiliti', 'gaji', 'ubat_bekalan', 'lain-lain'];

/**
 * Imbas bil/resit perbelanjaan klinik (cth. bil elektrik, sewa, invois am) dan
 * keluarkan tarikh, kategori, keterangan ringkas & jumlah RM, supaya admin tak
 * perlu taip manual — tinggal semak & tekan "Tambah Perbelanjaan".
 */
export async function ocrPerbelanjaan(env: Env, imageBuf: ArrayBuffer, mimeType: string): Promise<PerbelanjaanData> {
  const base64 = arrayBufferToBase64(imageBuf);
  const imageDataUrl = `data:${mimeType};base64,${base64}`;

  const instruksi = `Ini ialah gambar bil atau resit perbelanjaan sebuah klinik (cth. bil elektrik/air/internet, resit sewa, invois pembelian am). Baca maklumat pada bil/resit ini.

Kembalikan HANYA JSON tanpa apa-apa teks lain, dalam format ini:
{"tarikh": "<tarikh bil/resit dalam format YYYY-MM-DD, atau rentetan kosong jika tidak kelihatan>", "kategori": "<salah satu SAHAJA daripada: sewa, utiliti, gaji, ubat_bekalan, lain-lain — pilih yang paling sesuai berdasarkan jenis bil ini>", "keterangan": "<keterangan ringkas, cth. nama syarikat/pembekal atau jenis bil, cth. 'Bil Elektrik TNB' atau 'Sewa Premis'>", "jumlah_rm": <jumlah keseluruhan perlu dibayar dalam RM, nombor sahaja tanpa simbol RM, atau null jika tidak kelihatan>}

Jika bil tidak jelas, pulangkan {"tarikh": "", "kategori": "lain-lain", "keterangan": "", "jumlah_rm": null}.`;

  const messages = [
    { role: 'system', content: 'Anda adalah pembantu OCR yang membaca bil/resit perbelanjaan klinik dan mengembalikan output JSON yang tepat sahaja, tanpa penjelasan tambahan.' },
    { role: 'user', content: instruksi },
  ];

  const result: any = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
    messages,
    image: imageDataUrl,
    max_tokens: 512,
  });

  const rawResponse: unknown = result?.response;
  let parsed: any = null;
  if (typeof rawResponse === 'string') {
    parsed = extractJson(rawResponse);
  } else if (rawResponse && typeof rawResponse === 'object') {
    parsed = rawResponse;
  }

  const out: PerbelanjaanData = { tarikh: '', kategori: 'lain-lain', keterangan: '', jumlah_rm: null };
  if (parsed) {
    if (typeof parsed.tarikh === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.tarikh.trim())) {
      out.tarikh = parsed.tarikh.trim();
    }
    if (typeof parsed.kategori === 'string' && KATEGORI_SAH.includes(parsed.kategori.trim())) {
      out.kategori = parsed.kategori.trim();
    }
    if (typeof parsed.keterangan === 'string') out.keterangan = parsed.keterangan.trim();
    if (Number.isFinite(Number(parsed.jumlah_rm))) out.jumlah_rm = Number(parsed.jumlah_rm);
  }

  if (!out.tarikh && !out.keterangan && out.jumlah_rm == null) {
    let debugSource: string;
    if (typeof rawResponse === 'string') {
      debugSource = rawResponse;
    } else {
      try {
        debugSource = JSON.stringify(result);
      } catch {
        debugSource = String(result);
      }
    }
    out._debug = debugSource.slice(0, 500);
  }
  return out;
}
