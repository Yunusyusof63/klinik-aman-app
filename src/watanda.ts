// Penanda "WhatsApp sudah dihantar" — butang WhatsApp di panel admin bertukar
// MERAH selepas ditekan dan kekal merah (direkod dalam jadual wa_dihantar,
// jadi sama di mana-mana telefon/peranti admin).
export async function muatWaDihantar(db: any): Promise<Set<string>> {
  await db`CREATE TABLE IF NOT EXISTS wa_dihantar (kunci text PRIMARY KEY, dihantar_pada timestamptz NOT NULL DEFAULT now())`;
  const rows = await db`SELECT kunci FROM wa_dihantar`;
  return new Set((rows as any[]).map((r) => String(r.kunci)));
}

// Sama seperti muatWaDihantar tetapi bawa masa butang ditekan (ms). Dipakai
// butang "Terima Kasih": ia hanya MERAH untuk lawatan semasa jika ditekan
// SELEPAS lawatan itu bermula — lawatan baharu (walaupun pesakit sama) bermula
// hijau semula.
export async function muatWaMasa(db: any): Promise<Map<string, number>> {
  await db`CREATE TABLE IF NOT EXISTS wa_dihantar (kunci text PRIMARY KEY, dihantar_pada timestamptz NOT NULL DEFAULT now())`;
  const rows = await db`SELECT kunci, (extract(epoch FROM dihantar_pada) * 1000)::bigint AS ms FROM wa_dihantar`;
  return new Map((rows as any[]).map((r) => [String(r.kunci), Number(r.ms)]));
}

// Sudah dihantar untuk lawatan terakhir? Tiada lawatan (terakhirMs null) →
// cukup jika pernah ditekan.
export function sudahDihantarUntukLawatan(waMasa: Map<string, number> | undefined, kunci: string, terakhirMs: number | null): boolean {
  const ms = waMasa?.get(kunci);
  if (ms === undefined) return false;
  if (terakhirMs === null || !Number.isFinite(terakhirMs)) return true;
  return ms >= terakhirMs;
}

export const KUNCI_WA_SAH = /^[a-z0-9:_-]{1,60}$/;

export function kelasWa(sudah: Set<string> | undefined, kunci: string): string {
  return sudah && sudah.has(kunci) ? ' wa-sudah' : '';
}

// Kelas merah hanya jika SEMUA kunci sudah ditanda (butang gabungan).
export function kelasWaSemua(sudah: Set<string> | undefined, kunci: string[]): string {
  return sudah && kunci.length > 0 && kunci.every((k) => sudah.has(k)) ? ' wa-sudah' : '';
}

// lain: kunci tambahan yang turut ditanda bila butang ini ditekan (cth. mesej
// gabungan resit + sijil cuti sakit — kedua-duanya dianggap sudah dihantar).
export function atrWa(kunci: string, lain: string[] = []): string {
  return `data-wa="${kunci}"${lain.length ? ` data-wa-lain="${lain.join(',')}"` : ''} onclick="tandaWa(this)"`;
}

export function waTandaSnippet(): string {
  return `<style>a.wa-sudah,a.btn.wa-sudah{background:#c0392b !important;border-color:#a93226 !important;color:#fff !important}</style>
<script>
function tandaWa(el){
  var k = el.getAttribute('data-wa'); if (!k) return;
  var kunci = [k].concat((el.getAttribute('data-wa-lain') || '').split(',').filter(Boolean));
  for (var n = 0; n < kunci.length; n++) {
    (function (kk) {
      var semua = document.querySelectorAll('[data-wa]');
      for (var i = 0; i < semua.length; i++) { if (semua[i].getAttribute('data-wa') === kk && !semua[i].getAttribute('data-wa-lain')) semua[i].classList.add('wa-sudah'); }
      try { fetch('/admin/wa-dihantar', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ kunci: kk }), keepalive: true }); } catch (e) {}
    })(kunci[n]);
  }
  el.classList.add('wa-sudah');
}
</script>`;
}
