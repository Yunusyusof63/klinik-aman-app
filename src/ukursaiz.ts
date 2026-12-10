// Perakam sementara: bila papan pemuka admin dibuka pada telefon, rekod ukuran skrin
// (lebar paparan, skala, mod app dsb.) ke jadual diag_paparan supaya punca paparan
// kadang-kadang kecil dapat dikenal pasti. Hanya angka skrin + masa; tiada data pesakit.
// Hanya dihantar bila ukuran BERUBAH dalam sesi yang sama (halaman auto-refresh setiap 20 saat).
// Buang fail ini + panggilannya dalam admin.ts bila punca sudah ditemui.
export function skripUkurSaiz(): string {
  return `<script>
(function () {
  try {
    var vv = window.visualViewport;
    var iw = window.innerWidth, sw = window.screen.width;
    var s = [iw, window.innerHeight, sw, window.screen.height, Math.round(window.devicePixelRatio * 100) / 100,
      vv ? Math.round(vv.scale * 100) / 100 : 0, document.documentElement.scrollWidth,
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ? 'app' : 'pelayar',
      navigator.maxTouchPoints || 0,
      document.documentElement.className.indexOf('hp-desktop') >= 0 ? 'dibetulkan' : 'tiada'].join(',');
    var k = 'ka_saiz';
    if (sessionStorage.getItem(k) === s) return;
    sessionStorage.setItem(k, s);
    var d = (iw >= 700 && sw < 700 ? 'ANEH ' : 'biasa ') + 'iw,ih,sw,sh,dpr,skala,docw,mod,sentuh,betul=' + s + ' jam=' + new Date().toTimeString().slice(0, 8);
    fetch('/paparan/diag', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e: 'saiz', s: 'dash', d: d }) }).catch(function () {});
  } catch (e) {}
})();
</script>`;
}
