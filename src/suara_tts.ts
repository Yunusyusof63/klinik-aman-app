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
