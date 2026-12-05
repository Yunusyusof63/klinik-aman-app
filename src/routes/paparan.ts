import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { getLang, t, butangTukarBahasa } from '../i18n';

export const paparanRoute = new Hono<{ Bindings: Env }>();

// Endpoint JSON ringkas untuk skrin paparan poll setiap beberapa saat
// (tanpa reload penuh, supaya bunyi/suara tak terputus-putus).
paparanRoute.get('/paparan/status', async (c) => {
  const db = sql(c.env);
  const dipanggil = await db`SELECT no_giliran, nama FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
  const menunggu = await db`SELECT COUNT(*)::int AS n FROM pesakit_giliran WHERE status = 'menunggu' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date`;
  return c.json({
    no_giliran: dipanggil.length ? (dipanggil[0].no_giliran as number) : null,
    nama: dipanggil.length ? (dipanggil[0].nama as string) : null,
    menunggu: menunggu[0].n as number,
  });
});

paparanRoute.get('/paparan', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const dipanggil = await db`SELECT no_giliran, nama FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
  const menunggu = await db`SELECT COUNT(*)::int AS n FROM pesakit_giliran WHERE status = 'menunggu' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date`;
  const nomborAwal = dipanggil.length ? (dipanggil[0].no_giliran as number) : null;
  const menungguAwal = menunggu[0].n as number;

  const body = `
    <h1 style="text-align:center;">${escapeHtml(tetapan.nama_klinik)}</h1>
    <div class="card" style="text-align:center;">
      <p class="muted">${t(lang, 'Nombor Sedang Dilayan')}</p>
      <div class="queue-number" id="no-semasa" style="font-size:6rem;">${nomborAwal ?? '-'}</div>
      <p class="muted"><span id="jumlah-menunggu">${menungguAwal}</span>${t(lang, ' orang lagi dalam senarai menunggu')}</p>
    </div>
    <div id="overlay-bunyi" style="position:fixed;inset:0;background:rgba(6,61,46,.96);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;z-index:50;">
      <p style="font-size:1.1rem;max-width:360px;">${t(lang, 'Tekan butang di bawah untuk aktifkan bunyi & suara panggilan nombor.')}</p>
      <button id="btn-aktif" style="margin-top:16px;background:#AD7F1C;color:#fff;border:none;padding:14px 28px;border-radius:10px;font-size:1.1rem;font-weight:700;">${t(lang, 'Aktifkan Bunyi')}</button>
    </div>
    <script>
    (function () {
      var noSemasaEl = document.getElementById('no-semasa');
      var jumlahMenungguEl = document.getElementById('jumlah-menunggu');
      var overlay = document.getElementById('overlay-bunyi');
      var btnAktif = document.getElementById('btn-aktif');
      var lastAnnounced = ${nomborAwal === null ? 'null' : nomborAwal};
      var audioCtx = null;

      // Nama pesakit selalunya disimpan HURUF BESAR SEMUA (contoh dari
      // scan MyKad) — kebanyakan enjin suara anggap perkataan huruf besar
      // semua sebagai singkatan, lalu eja huruf-demi-huruf ("Y, U, N...")
      // bukan sebut terus sebagai nama. Tukar jadi Huruf Besar Permulaan
      // sahaja (Yunus) khas untuk sebutan suara ini (paparan skrin tak
      // disentuh).
      function namaUntukSuara(n) {
        return (n || '').toLowerCase().replace(/(^|[\s'-])([a-z])/g, function (m, sep, huruf) {
          return sep + huruf.toUpperCase();
        });
      }

      // Pilih suara TTS yang betul-betul dipasang di peranti ini (bukan
      // biar pelayar guna suara lalai Inggeris bila tiada suara Melayu
      // dipasang rasmi) — cuba Melayu dulu, kalau tiada cuba Bahasa
      // Indonesia (sebutan jauh lebih dekat berbanding suara Inggeris).
      var suaraSenarai = [];
      function kemaskiniSenaraiSuara() {
        try { suaraSenarai = window.speechSynthesis.getVoices() || []; } catch (e) {}
      }
      if ('speechSynthesis' in window) {
        kemaskiniSenaraiSuara();
        window.speechSynthesis.onvoiceschanged = kemaskiniSenaraiSuara;
      }
      function cariSuaraTerbaik(langKod) {
        if (!suaraSenarai.length) kemaskiniSenaraiSuara();
        var carian = langKod === 'en' ? ['en-us', 'en-gb', 'en'] : ['ms-my', 'ms', 'id-id', 'id'];
        for (var i = 0; i < carian.length; i++) {
          for (var j = 0; j < suaraSenarai.length; j++) {
            var v = suaraSenarai[j];
            if (v.lang && v.lang.toLowerCase().indexOf(carian[i]) === 0) return v;
          }
        }
        return null;
      }

      function bunyikanLoceng() {
        try {
          if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          var kali = 0;
          function beep() {
            var osc = audioCtx.createOscillator();
            var gain = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.value = 880;
            gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.3, audioCtx.currentTime + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.4);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.4);
            kali++;
            if (kali < 2) setTimeout(beep, 350);
          }
          beep();
        } catch (e) {}
      }

      function sebutNombor(no, nama) {
        if (!('speechSynthesis' in window)) return;
        try {
          var teks = (nama ? namaUntukSuara(nama) + ', ' : '') + ${lang === 'en' ? "'number ' + no + ', please enter the treatment room.'" : "'nombor ' + no + ', sila masuk bilik rawatan.'"};
          var ucap = new SpeechSynthesisUtterance(teks);
          ucap.lang = ${JSON.stringify(lang === 'en' ? 'en-US' : 'ms-MY')};
          var suaraPilih = cariSuaraTerbaik(${JSON.stringify(lang === 'en' ? 'en' : 'ms')});
          if (suaraPilih) ucap.voice = suaraPilih;
          ucap.rate = 0.9;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(ucap);
        } catch (e) {}
      }

      function kemaskini() {
        fetch('/paparan/status').then(function (r) { return r.json(); }).then(function (data) {
          noSemasaEl.textContent = data.no_giliran === null ? '-' : data.no_giliran;
          jumlahMenungguEl.textContent = data.menunggu;
          if (data.no_giliran !== null && data.no_giliran !== lastAnnounced) {
            lastAnnounced = data.no_giliran;
            bunyikanLoceng();
            setTimeout(function () { sebutNombor(data.no_giliran, data.nama); }, 500);
          }
        }).catch(function () {});
      }

      btnAktif.addEventListener('click', function () {
        try {
          audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          if (audioCtx.state === 'suspended') audioCtx.resume();
        } catch (e) {}
        try {
          var ujian = new SpeechSynthesisUtterance(' ');
          ujian.volume = 0;
          window.speechSynthesis.speak(ujian);
          kemaskiniSenaraiSuara();
        } catch (e) {}
        overlay.style.display = 'none';
        kemaskini();
        setInterval(kemaskini, 4000);
      });
    })();
    </script>
  `;
  return c.html(page({ title: t(lang, 'Paparan Giliran'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});
