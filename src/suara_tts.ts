// Penjanaan suara perempuan Melayu melalui Cloudflare AI (model pihak ketiga,
// bil melalui kredit AI Gateway). Digunakan oleh halaman ujian /admin/suara-uji.
import type { Env } from './db';

export type PilihanSuara = { id: string; label: string; model: string; input: Record<string, unknown> };

export const TEKS_UJI = 'Nombor empat belas, sila masuk bilik rawatan.';

export const PILIHAN_UJI: PilihanSuara[] = [
  { id: 'el-sarah', label: 'ElevenLabs v2 — Sarah', model: 'elevenlabs/eleven-multilingual-v2', input: { voice_id: 'EXAVITQu4vr4xnSDxMaL', language_code: 'ms', output_format: 'mp3_44100_64' } },
  { id: 'el-alice', label: 'ElevenLabs v2 — Alice', model: 'elevenlabs/eleven-multilingual-v2', input: { voice_id: 'Xb7hH8MSUJpSbSDYk0k2', language_code: 'ms', output_format: 'mp3_44100_64' } },
  { id: 'el-jessica', label: 'ElevenLabs v2 — Jessica', model: 'elevenlabs/eleven-multilingual-v2', input: { voice_id: 'cgSgspJ2msm6clMCkdW9', language_code: 'ms', output_format: 'mp3_44100_64' } },
  { id: 'el-turbo-sarah', label: 'ElevenLabs Turbo 2.5 — Sarah', model: 'elevenlabs/eleven-turbo-v2-5', input: { voice_id: 'EXAVITQu4vr4xnSDxMaL', language_code: 'ms', output_format: 'mp3_44100_64' } },
  { id: 'mm-id-girl', label: 'MiniMax — suara perempuan Indonesia', model: 'minimax/speech-2.8-hd', input: { voice_id: 'Indonesian_SweetGirl', format: 'mp3' } },
];

/** Jana audio untuk satu pilihan; pulangkan URL fail audio (mp3). */
export async function janaSuara(env: Env, p: PilihanSuara, teks: string): Promise<string> {
  const r: any = await (env.AI as any).run(p.model, { text: teks, ...p.input }, { gateway: { id: 'default' } });
  const url = r?.result?.audio ?? r?.audio ?? (typeof r === 'string' ? r : null);
  if (!url || typeof url !== 'string') throw new Error('Tiada audio dalam jawapan: ' + JSON.stringify(r).slice(0, 300));
  return url;
}

// ---- Pilihan percuma (tanpa kredit AI) ----
export type PilihanPercuma = { id: string; label: string; jenis: 'google' | 'peranti'; kelajuan?: number };

export const PILIHAN_PERCUMA: PilihanPercuma[] = [
  { id: 'gt-ms', label: 'Google — suara perempuan Melayu (percuma)', jenis: 'google', kelajuan: 1 },
  { id: 'gt-ms-perlahan', label: 'Google — sama, tapi lebih perlahan', jenis: 'google', kelajuan: 0.5 },
  { id: 'peranti', label: 'Suara Melayu dalam telefon ini sendiri', jenis: 'peranti' },
];

/** Ambil audio mp3 suara perempuan (Melayu atau English) daripada perkhidmatan TTS Google Translate (tanpa kunci). */
export async function janaGoogle(teks: string, kelajuan = 1, bahasa: 'ms' | 'en' = 'ms'): Promise<{ bytes: Uint8Array; jenis: string }> {
  const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' + bahasa + '&ttsspeed=' + kelajuan + '&q=' + encodeURIComponent(teks);
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', Referer: 'https://translate.google.com/' } });
  if (!r.ok) throw new Error('Google balas ' + r.status);
  const jenis = r.headers.get('content-type') || '';
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (!/audio|mpeg|octet-stream/i.test(jenis) || bytes.length < 500) throw new Error(`Jawapan bukan audio (${jenis}, ${bytes.length} bait)`);
  return { bytes, jenis };
}

export function keBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
