// Kad "Pasang app di telefon" untuk pesakit. Pelayar TIDAK membenarkan laman
// memasang app secara paksa/automatik — pesakit mesti setuju. Kad ini jadikan
// persetujuan itu satu ketikan (Android/Chrome/Samsung Internet) atau tunjuk
// langkah ringkas (iPhone / pelayar lain). App yang dipasang daripada laman
// yang membawa pautan peribadi dibuka terus pada skrin giliran pesakit itu.
import { t, type Lang } from './i18n';

export function pasangAppHtml(lang: Lang): string {
  const T = {
    siap: t(lang, '✅ App dipasang. Lepas ini buka dari ikon di skrin telefon.'),
    ios: t(lang, 'iPhone: tekan butang Kongsi → "Tambah ke Skrin Utama".'),
    manual: t(lang, 'Tekan menu pelayar (⋮) → "Pasang app" atau "Tambah ke skrin utama".'),
  };
  return `
    <div id="kad-pasang" class="card" style="display:none;text-align:center;">
      <h2 style="margin-top:0;">${t(lang, '📲 Pasang App di Telefon')}</h2>
      <p class="muted">${t(lang, 'Pasang sekali sahaja — lepas ini buka terus dari ikon di skrin telefon, giliran anda terus nampak.')}</p>
      <button id="btn-pasang" type="button" class="btn" style="display:none;width:100%;">${t(lang, 'Pasang App')}</button>
      <p id="msg-pasang" class="muted" style="margin:8px 0 0;font-weight:600;"></p>
    </div>
    <script>
    (function () {
      var kad = document.getElementById('kad-pasang');
      if (!kad) return;
      try {
        if ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone) return;
      } catch (e) {}
      var T = ${JSON.stringify(T)};
      var btn = document.getElementById('btn-pasang');
      var msg = document.getElementById('msg-pasang');
      var dp = null;
      window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        dp = e;
        msg.textContent = '';
        btn.style.display = '';
        kad.style.display = '';
      });
      window.addEventListener('appinstalled', function () { dp = null; btn.style.display = 'none'; msg.textContent = T.siap; kad.style.display = ''; });
      btn.addEventListener('click', function () {
        if (!dp) return;
        var p = dp; dp = null;
        p.prompt();
        if (p.userChoice) p.userChoice.then(function (r) {
          if (r && r.outcome === 'accepted') { btn.style.display = 'none'; msg.textContent = T.siap; }
          else { dp = p; }
        }).catch(function () {});
      });
      setTimeout(function () {
        if (dp || kad.style.display === '') return;
        msg.textContent = /iPad|iPhone|iPod/.test(navigator.userAgent) ? T.ios : T.manual;
        kad.style.display = '';
      }, 2500);
    })();
    </script>`;
}
