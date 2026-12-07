// Penanda "WhatsApp sudah dihantar" — butang WhatsApp di panel admin bertukar
// MERAH selepas ditekan dan kekal merah (direkod dalam jadual wa_dihantar,
// jadi sama di mana-mana telefon/peranti admin).
export async function muatWaDihantar(db: any): Promise<Set<string>> {
  await db`CREATE TABLE IF NOT EXISTS wa_dihantar (kunci text PRIMARY KEY, dihantar_pada timestamptz NOT NULL DEFAULT now())`;
  const rows = await db`SELECT kunci FROM wa_dihantar`;
  return new Set((rows as any[]).map((r) => String(r.kunci)));
}

export const KUNCI_WA_SAH = /^[a-z0-9:_-]{1,60}$/;

export function kelasWa(sudah: Set<string> | undefined, kunci: string): string {
  return sudah && sudah.has(kunci) ? ' wa-sudah' : '';
}

export function atrWa(kunci: string): string {
  return `data-wa="${kunci}" onclick="tandaWa(this)"`;
}

export function waTandaSnippet(): string {
  return `<style>a.wa-sudah,a.btn.wa-sudah{background:#c0392b !important;border-color:#a93226 !important;color:#fff !important}</style>
<script>
function tandaWa(el){
  var k = el.getAttribute('data-wa'); if (!k) return;
  var semua = document.querySelectorAll('[data-wa]');
  for (var i = 0; i < semua.length; i++) { if (semua[i].getAttribute('data-wa') === k) semua[i].classList.add('wa-sudah'); }
  try { fetch('/admin/wa-dihantar', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ kunci: k }), keepalive: true }); } catch (e) {}
}
</script>`;
}
