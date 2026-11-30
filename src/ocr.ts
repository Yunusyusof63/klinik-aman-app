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
1. Nombor kad pengenalan (12 digit dengan sengkang, cth. 630523-10-6717)
2. NAMA PENUH individu (baris sendiri, biasanya huruf besar, DI BAWAH nombor kad pengenalan dan DI ATAS alamat)
3. Alamat (beberapa baris)
4. Di sebelah gambar/foto: perkataan seperti "WARGANEGARA", "ISLAM"/agama lain, "LELAKI"/"PEREMPUAN" — ini BUKAN nama, JANGAN jadikan medan "nama".

Baca teks pada kad dan kembalikan HANYA JSON tanpa apa-apa teks lain, dalam format ini:
{"nama": "<nama penuh individu sahaja, TANPA perkataan warganegara/agama/jantina>", "no_kp": "<nombor kad pengenalan format 12 digit dengan sengkang>", "alamat": "<alamat penuh jika tercetak pada kad, gabungkan semua baris alamat dengan koma>"}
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
    if (typeof parsed.no_kp === 'string') out.no_kp = parsed.no_kp.trim();
    if (typeof parsed.alamat === 'string') out.alamat = parsed.alamat.trim();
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
