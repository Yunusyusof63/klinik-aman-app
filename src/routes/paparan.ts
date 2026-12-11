import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { t, type Lang } from '../i18n';
import { bilikN, bilikSah, labelBilik } from '../bilik';
import { selangPanggilan, anggaranPesakitBaharu, labelAnggaran } from '../anggaran';

export const paparanRoute = new Hono<{ Bindings: Env }>();

// Skrin paparan di kaunter SENTIASA Bahasa Melayu (teks + suara panggilan) — tak ikut
// pilihan bahasa dalam kuki peranti, supaya TV tak tersasar ke English.
function bahasaPaparan(): Lang { return 'bm'; }

// Tanda versi skrin ini — hanya dicatat dalam rekod diagnostik (supaya jelas skrin TV sudah muat versi terbaru atau belum).
const VERSI_PAPARAN = '2026-12-11-oto-kemas';

type Db = ReturnType<typeof sql>;

// Keadaan semasa untuk skrin paparan di kaunter: nombor yang sedang dipanggil
// (+ masa dipanggil, supaya panggilan SEMULA nombor yang sama juga dikesan),
// bilangan menunggu, dan beberapa nombor yang dipanggil sebelum ini.
// Nama pesakit TIDAK dihantar — skrin awam hanya tunjuk nombor.
async function ambilStatusPaparan(db: Db) {
  const [dipanggil, menunggu, terdahulu, tetapanBilik, selang] = await Promise.all([
    db`SELECT no_giliran, dipanggil_pada, bilik FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC`,
    db`SELECT COUNT(*)::int AS n FROM pesakit_giliran WHERE status = 'menunggu' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date`,
    db`SELECT no_giliran FROM pesakit_giliran WHERE dipanggil_pada IS NOT NULL AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC LIMIT 6`,
    db`SELECT bilangan_bilik FROM tetapan_klinik WHERE id = 1`,
    selangPanggilan(db),
  ]);
  const no = dipanggil.length ? Number((dipanggil[0] as any).no_giliran) : null;
  const masaRaw = dipanggil.length ? (dipanggil[0] as any).dipanggil_pada : null;
  const masa = masaRaw ? new Date(masaRaw as any).getTime() : null;
  // Klinik berbilik banyak (2–9): satu entri setiap bilik ({no, masa} atau null jika
  // kosong). Skrin mengumumkan ikut bilik, jadi pesakit yang selesai di satu bilik
  // tidak menyebabkan pesakit bilik lain diumumkan semula. Satu bilik: senarai kosong.
  const nBilik = bilikN((tetapanBilik as any[])[0]);
  const bilikSenarai: Array<{ no: number; masa: number } | null> = [];
  if (nBilik >= 2) {
    for (let b = 1; b <= nBilik; b++) {
      const r = (dipanggil as any[]).find((x) => bilikSah(x.bilik) === b);
      bilikSenarai.push(r ? { no: Number(r.no_giliran), masa: r.dipanggil_pada ? new Date(r.dipanggil_pada as any).getTime() : 0 } : null);
    }
  }
  const sedangNo = new Set<number>(nBilik >= 2 ? bilikSenarai.filter((e) => e).map((e) => e!.no) : []);
  const sebelum: number[] = [];
  for (const r of terdahulu as any[]) {
    const n = Number(r.no_giliran);
    if (n !== no && !sedangNo.has(n) && !sebelum.includes(n)) sebelum.push(n);
    if (sebelum.length >= 3) break;
  }
  return {
    no_giliran: no,
    masa,
    menunggu: Number((menunggu[0] as any).n),
    // Anggaran minit untuk pesakit baharu yang ambil nombor sekarang (null = tiada anggaran).
    anggaran_minit: anggaranPesakitBaharu(Number((menunggu[0] as any).n), selang),
    terdahulu: sebelum,
    bilangan_bilik: nBilik,
    bilik_senarai: bilikSenarai,
  };
}

function gridBilikHtml(lang: Lang, senarai: Array<{ no: number } | null>): string {
  return senarai
    .map((e, i) => `<div class="pp-tile"><div class="pp-tile-label">${escapeHtml(labelBilik(lang, i + 1))}</div><div class="pp-tile-no${e ? '' : ' pp-kosong'}">${e ? e.no : '-'}</div></div>`)
    .join('');
}

// Endpoint JSON ringkas untuk skrin paparan poll setiap beberapa saat
// (tanpa reload penuh, supaya bunyi/suara tak terputus-putus).
paparanRoute.get('/paparan/status', async (c) => {
  const s = await ambilStatusPaparan(sql(c.env));
  return c.json({ ...s, anggaran: labelAnggaran(bahasaPaparan(), s.anggaran_minit), versi: VERSI_PAPARAN });
});

// Semakan bunyi pada skrin TV: halaman hanya menghantar log bila alamat ada ?diag=1.
// Had 400 baris; hanya acara + butiran ringkas + User-Agent (tiada data pesakit).
paparanRoute.post('/paparan/diag', async (c) => {
  let b: any = null;
  try { b = await c.req.json(); } catch { return c.json({ ok: false }, 400); }
  const acara = String((b && b.e) || '').slice(0, 40);
  if (!acara) return c.json({ ok: false }, 400);
  const sesi = String((b && b.s) || '').slice(0, 12);
  const butiran = String((b && b.d) || '').slice(0, 300);
  const ua = (c.req.header('user-agent') || '').slice(0, 160);
  const db = sql(c.env);
  const bil = await db`SELECT count(*)::int AS n FROM diag_paparan`;
  if ((((bil[0] as any) || {}).n || 0) >= 400) {
    // Penuh: buang 150 baris terlama supaya rekod terkini sentiasa masuk.
    try { await db`DELETE FROM diag_paparan WHERE id IN (SELECT id FROM diag_paparan ORDER BY id ASC LIMIT 150)`; } catch {}
  }
  await db`INSERT INTO diag_paparan (sesi, acara, butiran, ua) VALUES (${sesi}, ${acara}, ${butiran}, ${ua})`;
  return c.json({ ok: true });
});

paparanRoute.get('/paparan', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = bahasaPaparan();
  const s = await ambilStatusPaparan(sql(c.env));
  const kunciAwal = s.no_giliran === null ? '' : `${s.no_giliran}|${s.masa ?? ''}`;
  const anggaranAwal = labelAnggaran(lang, s.anggaran_minit);
  const nBilik = s.bilangan_bilik;
  const banyakBilik = nBilik >= 2;
  const kunciBilikAwal = s.bilik_senarai.map((e) => (e ? `${e.no}|${e.masa}` : ''));

  const L = {
    nombor: t(lang, 'Nombor'),
    masuk: t(lang, 'Sila masuk bilik rawatan'),
    tadi: t(lang, 'Dipanggil tadi'),
    putus: t(lang, 'Sambungan terputus — semak internet skrin ini'),
    aktif: t(lang, '🔊 Aktifkan Bunyi'),
  };

  const body = `
    <script>/* Skrin TV: saiz tulisan ikut lebar tetingkap (vw), jadi JANGAN zum semula ke saiz telefon (lihat layout.ts). */try{var dz=document.documentElement;dz.style.zoom='';dz.className=dz.className.replace(' hp-desktop','');}catch(e){}</script>
    <style>
      .pp-wrap { max-width: 900px; margin: 0 auto; }
      /* Skrin besar (TV/monitor): lebarkan kad supaya nombor yang digandakan muat. */
      @media (min-width: 1100px) { .pp-wrap { max-width: 1700px; } }
      /* Nombor sedang dilayan: 2x (100% lebih besar) daripada dahulu; skrip padanNombor() mengecilkan sedikit jika tak muat lebar/tinggi skrin. */
      .pp-no { font-size: clamp(14rem, 76vw, 44rem); line-height: 1; margin: 6px 0; white-space: nowrap; }
      /* Tulisan Melayu di skrin ini 50% lebih besar (asal: .muted .9rem, .pp-tadi 1.3rem/1.6rem, label bilik, teks panggilan). */
      .pp-wrap .muted { font-size: 1.35rem; margin: 8px 0; }
      /* Nama klinik (MyKlinik) & rekod nombor yang baru dipanggil: 100% (2x) lebih besar daripada sebelum ini. */
      .pp-wrap h1 { font-size: 2.9rem; line-height: 1.1; margin: 0 0 4px; }
      /* Jimat ruang menegak supaya nombor besar + nama klinik + rekod tadi muat satu skrin TV (ruang bawah tak perlu; butang bunyi dikira oleh skrip). */
      .wrap { padding-bottom: 8px; }
      /* Skrin TV: satu warna putih sekata — tiada jalur hijau atas, tiada bayang/garis kotak kad (nama klinik sudah ada sebagai tajuk). */
      html, body { background: #fff; }
      .ribbon { display: none; }
      .pp-wrap > .card { background: #fff; box-shadow: none; border: none; border-radius: 0; }
      /* Tiada nombor sedang dilayan: tanda "-" jangan digandakan jadi blok hijau besar — kecil & malap sahaja. */
      .pp-no.pp-kosong { font-size: clamp(4rem, 10vw, 7rem) !important; color: var(--muted); }
      .pp-tile-no.pp-kosong { font-size: clamp(3rem, 7vw, 5.5rem) !important; color: var(--muted); }
      .pp-tadi { font-size: 3.9rem; line-height: 1.1; color: var(--muted); margin: 4px 0 0; }
      .pp-tadi b { color: var(--ink); font-size: 4.8rem; margin: 0 14px; display: inline-block; }
      #pp-putus { display: none; position: fixed; top: 0; left: 0; right: 0; background: #b3261e; color: #fff; text-align: center; padding: 8px; font-weight: 700; z-index: 70; }
      #pp-aktif { position: fixed; left: 0; right: 0; bottom: 0; background: #AD7F1C; color: #fff; border: none; padding: 14px; font-size: clamp(1.25rem, 2vw, 2.2rem); font-weight: 700; z-index: 60; border-radius: 0; margin: 0; animation: pp-aktif-denyut 1.4s ease-in-out infinite; }
      @keyframes pp-aktif-denyut { 0%, 100% { filter: none; } 50% { filter: brightness(1.35); } }
      #pp-senyap { display: none; position: absolute; left: 0; right: 0; bottom: 0; background: #b3261e; color: #fff; padding: 14px 16px; font-size: clamp(1.4rem, 3vw, 3rem); font-weight: 700; }
      #pp-panggil { display: none; position: fixed; inset: 0; background: #0b6b4d; color: #fff; z-index: 65; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 16px; animation: pp-denyut 1s ease-in-out infinite; }
      #pp-panggil .pp-label { font-size: clamp(2.4rem, min(10.5vw, 11vh), 6.75rem); font-weight: 700; letter-spacing: .05em; text-transform: uppercase; }
      #pp-panggil .pp-besar { font-size: clamp(10rem, 55vw, 30rem); line-height: 1; font-weight: 800; }
      #pp-panggil .pp-masuk { font-size: clamp(2.7rem, min(10.5vw, 9vh), 6rem); font-weight: 700; }
      .pp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 8px 0 12px; }
      .pp-tile { border: 2px solid var(--line); border-radius: 14px; padding: 10px 6px; }
      .pp-tile-label { font-size: clamp(1.65rem, 4.8vw, 2.7rem); font-weight: 700; color: var(--muted); }
      .pp-tile-no { font-size: clamp(7rem, 26vw, 16rem); line-height: 1.05; font-weight: 800; color: var(--brand); white-space: nowrap; }
      #pp-panggil .pp-bilik { font-size: clamp(4.5rem, 21vw, 12rem); font-weight: 800; line-height: 1.1; }
      /* Berbilik banyak: muatkan nombor + bilik + arahan dalam satu skrin (ikut tinggi & lebar). */
      #pp-panggil.pp-berbilik .pp-label { font-size: clamp(2.1rem, min(9vh, 10.5vw), 5.25rem); }
      #pp-panggil.pp-berbilik .pp-besar { font-size: clamp(5rem, min(36vh, 42vw), 22rem); }
      #pp-panggil.pp-berbilik .pp-bilik { font-size: clamp(3.9rem, min(22.5vh, 27vw), 12rem); }
      #pp-panggil.pp-berbilik .pp-masuk { font-size: clamp(1.95rem, min(8.25vh, 9vw), 4.5rem); }
      @keyframes pp-denyut { 0%, 100% { background: #0b6b4d; } 50% { background: #138a64; } }
      @media (prefers-reduced-motion: reduce) { #pp-panggil { animation: none; } }
    </style>
    <div class="pp-wrap">
      <h1 style="text-align:center;">${escapeHtml(tetapan.nama_klinik)}</h1>
      <div class="card" style="text-align:center;">
        ${banyakBilik
          ? `<p class="muted">${t(lang, 'Nombor Sedang Dilayan')}</p><div id="no-semasa" style="display:none;"></div><div class="pp-grid" id="pp-grid">${gridBilikHtml(lang, s.bilik_senarai)}</div>`
          : `<p class="muted">${t(lang, 'Nombor Sedang Dilayan')}</p>
        <div class="queue-number pp-no${s.no_giliran === null ? ' pp-kosong' : ''}" id="no-semasa">${s.no_giliran ?? '-'}</div>`}
        <p class="muted"><span id="jumlah-menunggu">${s.menunggu}</span>${t(lang, ' orang lagi dalam senarai menunggu')}</p>
        <p class="muted" id="pp-anggaran" style="${anggaranAwal ? '' : 'display:none;'}">${t(lang, 'Anggaran menunggu untuk nombor baharu: ')}<b id="pp-anggaran-nilai">${escapeHtml(anggaranAwal)}</b></p>
        <p class="pp-tadi" id="pp-tadi" style="${s.terdahulu.length ? '' : 'display:none;'}">${escapeHtml(L.tadi)}: <span id="pp-tadi-no">${s.terdahulu.map((n) => `<b>${n}</b>`).join('')}</span></p>
      </div>
    </div>
    <div id="pp-putus">${escapeHtml(L.putus)}</div>
    <div id="pp-panggil" role="alert" aria-live="assertive"${banyakBilik ? ' class="pp-berbilik"' : ''}>
      <div class="pp-label">${escapeHtml(L.nombor)}</div>
      <div class="pp-besar" id="pp-panggil-no"></div>
      ${banyakBilik ? '<div class="pp-bilik" id="pp-panggil-bilik"></div>' : ''}
      <div class="pp-masuk">${escapeHtml(L.masuk)}</div>
      <div id="pp-senyap">🔇 Suara belum aktif — sentuh atau klik skrin sekali</div>
    </div>
    <button id="pp-aktif" type="button">${escapeHtml(L.aktif)}</button>
    <script>
    (function () {
      var BM = ${JSON.stringify(lang !== 'en')};
      var teksMasuk = ${JSON.stringify(lang === 'en' ? ', please enter the treatment room.' : ', sila masuk bilik rawatan.')};
      var kataNombor = ${JSON.stringify(lang === 'en' ? 'number ' : 'nombor ')};
      // Melayu: nombor 100+ disebut angka demi angka ("sembilan kosong dua"); 1-99 kekal biasa.
      function sebutNo(n) {
        n = Number(n);
        if (!BM || !(n >= 100)) return n;
        var kd = ['kosong', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'lapan', 'sembilan'];
        return String(n).split('').map(function (d) { return kd[Number(d)]; }).join(' ');
      }
      var BILIK_N = ${nBilik};
      var kataBilik = ${JSON.stringify(lang === 'en' ? 'Room ' : 'Bilik ')};
      var teksBilikPeranti = ${JSON.stringify(lang === 'en' ? ', please go to room ' : ', sila masuk bilik rawatan ')};
      var gridEl = document.getElementById('pp-grid');
      var panggilBilikEl = document.getElementById('pp-panggil-bilik');
      var kunciBilik = ${JSON.stringify(kunciBilikAwal)};   // kunci terakhir setiap bilik (nombor|masa)
      var noSemasaEl = document.getElementById('no-semasa');
      var menungguEl = document.getElementById('jumlah-menunggu');
      var anggaranEl = document.getElementById('pp-anggaran');
      var anggaranNilaiEl = document.getElementById('pp-anggaran-nilai');
      var tadiEl = document.getElementById('pp-tadi');
      var tadiNoEl = document.getElementById('pp-tadi-no');
      var putusEl = document.getElementById('pp-putus');
      var panggilEl = document.getElementById('pp-panggil');
      var panggilNoEl = document.getElementById('pp-panggil-no');
      var btnAktif = document.getElementById('pp-aktif');

      // ---- Rekod diagnostik suara: peristiwa penting sentiasa direkod (pelayan hadkan & bersihkan lama);
      //      selebihnya hanya bila alamat ada ?diag=1. Tiada data pesakit — hanya nombor giliran & maklumat bunyi. ----
      var VERSI = ${JSON.stringify(VERSI_PAPARAN)};
      var DIAG = /[?&]diag=1/.test(location.search);
      var KUNCI_REKOD = { muat: 1, aktif: 1, umum: 1, suara: 1, main_ok: 1, main_ralat: 1, main_tolak: 1, main_masa: 1, peranti: 1, muat_semula: 1 };
      var SESI = Math.random().toString(36).slice(2, 8);
      function diag(e, d) {
        if (!DIAG && !KUNCI_REKOD[e]) return;
        try {
          fetch('/paparan/diag', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true,
            body: JSON.stringify({ s: SESI, e: e, d: String(d === undefined ? '' : d).slice(0, 280) }) }).catch(function () {});
        } catch (x) {}
      }

      var kunciTerakhir = ${JSON.stringify(kunciAwal)};   // nombor|masa yang sudah diumumkan
      var bunyiAktif = false;
      var tertunggak = null;   // panggilan terakhir yang diumum ketika bunyi belum aktif (supaya dimainkan sebaik skrin disentuh)
      var senyapEl = document.getElementById('pp-senyap');
      var audioCtx = null;
      var elSuara = null;           // elemen <audio> dibuka kuncinya oleh sentuhan pertama
      var barisan = [];             // panggilan menunggu giliran diumumkan
      var sedangUmum = false;
      var gagalBerturut = 0;

      // ---- Kunci skrin supaya tak padam sendiri (TV/tablet kaunter) ----
      var kunciSkrinObj = null;
      function kunciSkrin() {
        try {
          if (navigator.wakeLock && !kunciSkrinObj) {
            navigator.wakeLock.request('screen').then(function (l) {
              kunciSkrinObj = l;
              l.addEventListener('release', function () { kunciSkrinObj = null; });
            }).catch(function () {});
          }
        } catch (e) {}
      }
      kunciSkrin();

      // ---- Suara ----
      var suaraSenarai = [];
      function kemaskiniSenaraiSuara() { try { suaraSenarai = window.speechSynthesis.getVoices() || []; } catch (e) {} }
      if ('speechSynthesis' in window) { kemaskiniSenaraiSuara(); window.speechSynthesis.onvoiceschanged = kemaskiniSenaraiSuara; }
      function cariSuaraTerbaik() {
        if (!suaraSenarai.length) kemaskiniSenaraiSuara();
        var carian = BM ? ['ms-my', 'ms', 'id-id', 'id'] : ['en-us', 'en-gb', 'en'];
        for (var i = 0; i < carian.length; i++) for (var j = 0; j < suaraSenarai.length; j++) {
          var v = suaraSenarai[j];
          if (v.lang && v.lang.toLowerCase().indexOf(carian[i]) === 0) return v;
        }
        return null;
      }
      // Suara telefon/komputer — hanya sebagai gantian bila fail suara tak dapat.
      function sebutDenganPeranti(no, bilik) {
        return new Promise(function (selesai) {
          if (!('speechSynthesis' in window)) { selesai(); return; }
          try {
            var u = new SpeechSynthesisUtterance(kataNombor + sebutNo(no) + (bilik ? teksBilikPeranti + bilik + '.' : teksMasuk));
            u.lang = BM ? 'ms-MY' : 'en-US'; u.rate = 0.9;
            var v = cariSuaraTerbaik();
            // Tiada suara Melayu/Indonesia pada peranti ini: senyap sahaja (jangan biar suara Inggeris menyebut teks Melayu).
            if (!v) { diag('peranti', 'tiada suara ms/id - senyap'); selesai(); return; }
            u.voice = v;
            u.onend = selesai; u.onerror = selesai;
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(u);
            setTimeout(selesai, 9000);
          } catch (e) { selesai(); }
        });
      }
      // ---- Suara Melayu perempuan: CARA YANG SAMA seperti telefon pesakit ----
      // Fail suara dari pelayan dinyahkod, digabung dengan loceng (loceng + suara, 2 kali) menjadi satu fail WAV, lalu dimainkan.
      function nyahkodMp3(ab) {
        return new Promise(function (ok, gagal) {
          var AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          if (!AC) { gagal(new Error('tiada OfflineAudioContext')); return; }
          var ctx = new AC(1, 1, 24000);
          var p = ctx.decodeAudioData(ab, ok, function (e) { gagal(e || new Error('nyahkod gagal')); });
          if (p && p.then) p.then(ok, function (e) { gagal(e || new Error('nyahkod gagal')); });
        }).then(function (buf) { return { data: buf.getChannelData(0), sr: buf.sampleRate }; });
      }
      function gabungPengumuman(suara, sr) {
        var puncak = 0, i;
        for (i = 0; i < suara.length; i++) { var a = Math.abs(suara[i]); if (a > puncak) puncak = a; }
        var skala = puncak > 0.01 ? Math.min(4, 0.9 / puncak) : 1;
        var sv = new Float32Array(suara.length);
        for (i = 0; i < suara.length; i++) sv[i] = Math.max(-1, Math.min(1, suara[i] * skala));
        function senyapPcm(s) { return new Float32Array(Math.floor(sr * s)); }
        function locengPcm(s) {
          var n = Math.floor(sr * s), o = new Float32Array(n);
          for (var j = 0; j < n; j++) {
            var t = j / sr, k = t % 0.55, f = (Math.floor(t / 0.55) % 2 === 0) ? 880 : 1175;
            var env = k < 0.01 ? k / 0.01 : Math.exp(-(k - 0.01) * 5);
            o[j] = Math.sin(2 * Math.PI * f * t) * env * 0.85;
          }
          return o;
        }
        var sekali = [locengPcm(2.2), senyapPcm(0.5), sv];
        var bhg = sekali.concat([senyapPcm(2.0)], sekali);
        var jum = 0;
        for (i = 0; i < bhg.length; i++) jum += bhg[i].length;
        var buf = new ArrayBuffer(44 + jum * 2), v = new DataView(buf);
        function tulis(o, t) { for (var q = 0; q < t.length; q++) v.setUint8(o + q, t.charCodeAt(q)); }
        tulis(0, 'RIFF'); v.setUint32(4, 36 + jum * 2, true); tulis(8, 'WAVE'); tulis(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
        tulis(36, 'data'); v.setUint32(40, jum * 2, true);
        var pos = 44;
        for (i = 0; i < bhg.length; i++) {
          for (var m = 0; m < bhg[i].length; m++) { v.setInt16(pos, Math.round(Math.max(-1, Math.min(1, bhg[i][m])) * 32767), true); pos += 2; }
        }
        return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
      }
      // Ambil fail suara Melayu; dicuba semula 3 kali supaya tak mudah jatuh ke suara lain.
      function ambilMp3Ms(no, bilik) {
        var kunciC = bilik ? no + '/' + bilik : String(no);
        var cuba = 0;
        function sekali() {
          return fetch('/giliran/suara-ms/' + kunciC).then(function (r) {
            if (!r.ok) throw new Error('http ' + r.status);
            return r.arrayBuffer();
          }).then(function (ab) {
            if (!ab || ab.byteLength < 500) throw new Error('kosong');
            return ab;
          }).catch(function (e) {
            cuba++;
            if (cuba >= 3) throw e;
            return tunggu(900).then(sekali);
          });
        }
        return sekali();
      }
      // Gantian kedua: suara Melayu buatan pelayan (sama seperti gantian di telefon pesakit).
      function ambilEspeakWav(no, bilik) {
        return fetch('/giliran/suara/bm/' + no + (bilik ? '/' + bilik : '')).then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.blob();
        }).then(function (b) {
          if (!b || b.size < 500) throw new Error('kosong');
          return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
        });
      }
      function mainFail(url, had) {
        return new Promise(function (selesai) {
          try {
            var a = elSuara || (elSuara = new Audio());
            var habis = false;
            function tamat() { if (habis) return; habis = true; selesai(true); }
            a.onended = function () { diag('main_tamat', 'ended'); tamat(); };
            a.onerror = function () { diag('main_ralat', 'kod=' + (a.error && a.error.code)); if (!habis) { habis = true; selesai(false); } };
            a.muted = false; a.volume = 1;
            a.src = url;
            var p = a.play();
            if (p && p.then) p.then(function () { diag('main_ok', 'dur=' + a.duration + ' vol=' + a.volume + ' muted=' + a.muted + ' vis=' + document.visibilityState); }, function () {});
            if (p && p.catch) p.catch(function (er) { diag('main_tolak', er && er.name); if (!habis) { habis = true; selesai(false); } });
            setTimeout(function () { if (!habis) diag('main_masa', String(had || 12000)); tamat(); }, had || 12000);
          } catch (e) { selesai(false); }
        });
      }
      function tunggu(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

      // ---- Loceng dua nada (ding-dong) ----
      function loceng() {
        return new Promise(function (selesai) {
          try {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            var nada = [[880, 0], [660, 0.45]];
            nada.forEach(function (n) {
              var osc = audioCtx.createOscillator(), g = audioCtx.createGain();
              var t0 = audioCtx.currentTime + n[1];
              osc.type = 'sine'; osc.frequency.value = n[0];
              g.gain.setValueAtTime(0.0001, t0);
              g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.03);
              g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
              osc.connect(g); g.connect(audioCtx.destination);
              osc.start(t0); osc.stop(t0 + 0.95);
            });
          } catch (e) {}
          setTimeout(selesai, 1500);
        });
      }

      // ---- Umumkan satu panggilan: papar besar + loceng + suara (2 kali) ----
      function paparPanggilan(no, hidup, bilik) {
        panggilNoEl.textContent = no;
        if (panggilBilikEl) {
          panggilBilikEl.textContent = bilik ? kataBilik + bilik : '';
          panggilBilikEl.style.display = bilik ? '' : 'none';
        }
        panggilEl.style.display = hidup ? 'flex' : 'none';
        if (senyapEl) senyapEl.style.display = (hidup && !bunyiAktif) ? 'block' : 'none';
      }
      // Main suara panggilan: (1) cara telefon pesakit — loceng + suara Melayu digabung, 2 kali;
      // (2) fail suara terus (jika peranti tak dapat nyahkod); (3) suara Melayu pelayan; (4) suara peranti Melayu/Indonesia sahaja.
      async function mainkanSuara(p) {
        var ab = null, ok = false;
        try { ab = await ambilMp3Ms(p.no, p.bilik); diag('suara', 'ms ok ' + ab.byteLength); }
        catch (e) { diag('suara', 'ms gagal ' + (e && e.message)); }
        if (ab) {
          try {
            var d = await nyahkodMp3(ab.slice(0));
            if (!d.data || d.data.length < d.sr * 0.5) throw new Error('terlalu pendek');
            ok = await mainFail(gabungPengumuman(d.data, d.sr), 25000);
            diag('suara', 'wav ' + (ok ? 'ok' : 'gagal'));
          } catch (e) { diag('suara', 'nyahkod gagal ' + (e && e.message)); }
          if (!ok) {
            var u2 = URL.createObjectURL(new Blob([ab], { type: 'audio/mpeg' }));
            await loceng();
            for (var k2 = 0; k2 < 2; k2++) {
              ok = await mainFail(u2, 12000);
              if (!ok) break;
              if (k2 === 0) await tunggu(2200);
            }
            diag('suara', 'mp3 ' + (ok ? 'ok' : 'gagal'));
          }
        }
        if (!ok) {
          try { ok = await mainFail(await ambilEspeakWav(p.no, p.bilik), 25000); diag('suara', 'espeak ' + (ok ? 'ok' : 'gagal')); }
          catch (e) { diag('suara', 'espeak gagal ' + (e && e.message)); }
        }
        if (!ok) {
          await loceng();
          diag('peranti', 'guna suara peranti');
          await sebutDenganPeranti(p.no, p.bilik);
          await tunggu(2200);
          await sebutDenganPeranti(p.no, p.bilik);
        }
      }
      async function umumkan(p) {
        paparPanggilan(p.no, true, p.bilik);
        var mula = Date.now();
        diag('umum', 'no=' + p.no + ' bilik=' + p.bilik + ' bunyi=' + bunyiAktif + ' vis=' + document.visibilityState + ' v=' + VERSI);
        if (bunyiAktif) {
          try { await mainkanSuara(p); } catch (e) { diag('suara', 'ralat ' + (e && e.message)); }
        } else {
          tertunggak = { p: p, masa: Date.now() };
        }
        // Skrin besar kekal sekurang-kurangnya 10 saat walaupun bunyi tak aktif.
        var baki = 10000 - (Date.now() - mula);
        if (baki > 0) await tunggu(baki);
        if (!barisan.length) paparPanggilan(p.no, false);
      }
      async function jalankanBarisan() {
        if (sedangUmum) return;
        sedangUmum = true;
        try {
          while (barisan.length) {
            // Satu bilik: kalau ada beberapa menunggu, umumkan yang paling baru sahaja.
            // Berbilik banyak: setiap bilik diumumkan mengikut urutan dipanggil.
            var p;
            if (BILIK_N >= 2) { p = barisan.shift(); } else { p = barisan.pop(); barisan.length = 0; }
            await umumkan(p);
          }
        } finally { sedangUmum = false; }
      }

      function lukisTerdahulu(senarai) {
        if (!senarai || !senarai.length) { tadiEl.style.display = 'none'; return; }
        tadiNoEl.innerHTML = senarai.map(function (n) { return '<b>' + Number(n) + '</b>'; }).join('');
        tadiEl.style.display = '';
      }

      function lukisBilik(senarai) {
        if (!gridEl) return;
        var h = '';
        for (var i = 0; i < senarai.length; i++) {
          h += '<div class="pp-tile"><div class="pp-tile-label">' + kataBilik + (i + 1) + '</div><div class="pp-tile-no' + (senarai[i] ? '' : ' pp-kosong') + '">' + (senarai[i] ? Number(senarai[i].no) : '-') + '</div></div>';
        }
        gridEl.innerHTML = h;
      }

      // Kemas kini automatik: bila versi skrin ini lama berbanding pelayan, muat semula sendiri pada waktu senggang
      // (bukan semasa panggilan sedang dipaparkan/diumum). Kebenaran bunyi kekal jika skrin pernah disentuh (sama tapak).
      var versiTerkini = '';
      function semakVersi(vBaru) {
        try {
          if (!vBaru || vBaru === VERSI) return;
          if (sessionStorage.getItem('kaVersiMuat') === vBaru) return;      // sudah dicuba untuk versi ini: jangan berulang
          if (panggilEl.style.display === 'flex' || barisan.length || sedangUmum) return;
          sessionStorage.setItem('kaVersiMuat', vBaru);
          diag('muat_semula', VERSI + ' -> ' + vBaru);
          setTimeout(function () { location.reload(); }, 300);
        } catch (e) {}
      }
      function kemaskini() {
        fetch('/paparan/status', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); }).then(function (d) {
          gagalBerturut = 0; putusEl.style.display = 'none';
          versiTerkini = d.versi || '';   // disemak oleh pemasa berasingan (selepas giliran panggilan dikemas kini)
          noSemasaEl.textContent = d.no_giliran === null ? '-' : d.no_giliran;
          menungguEl.textContent = d.menunggu;
          if (anggaranEl && anggaranNilaiEl) {
            if (d.anggaran) { anggaranNilaiEl.textContent = d.anggaran; anggaranEl.style.display = ''; }
            else { anggaranEl.style.display = 'none'; }
          }
          lukisTerdahulu(d.terdahulu);
          if (BILIK_N >= 2) {
            var sb = d.bilik_senarai || [];
            lukisBilik(sb);
            var baharu = [];
            for (var bi = 0; bi < sb.length; bi++) {
              var eb = sb[bi];
              var kb = eb ? eb.no + '|' + eb.masa : '';
              if (kb && kb !== kunciBilik[bi]) baharu.push({ no: eb.no, bilik: bi + 1, masa: eb.masa });
              kunciBilik[bi] = kb;
            }
            baharu.sort(function (a, b) { return a.masa - b.masa; });
            for (var bj = 0; bj < baharu.length; bj++) barisan.push(baharu[bj]);
            if (baharu.length) { diag('baharu', JSON.stringify(baharu.map(function (x) { return x.no + '/' + x.bilik; })) + ' bunyi=' + bunyiAktif + ' vis=' + document.visibilityState); jalankanBarisan(); }
            return;
          }
          var kunci = d.no_giliran === null ? '' : d.no_giliran + '|' + (d.masa || '');
          if (kunci && kunci !== kunciTerakhir) {
            kunciTerakhir = kunci;
            diag('baharu', d.no_giliran + ' bunyi=' + bunyiAktif + ' vis=' + document.visibilityState);
            barisan.push({ no: d.no_giliran });
            jalankanBarisan();
          } else if (!kunci) {
            kunciTerakhir = '';
          }
        }).catch(function () {
          gagalBerturut++;
          if (gagalBerturut >= 3) { putusEl.style.display = 'block'; if (gagalBerturut === 3) diag('putus', 'poll gagal 3x'); }
        });
      }

      function aktifkanBunyi(ev) {
        if (bunyiAktif) return;
        // Pastikan ini sentuhan/klik/kekunci sebenar (kekunci seperti Shift sahaja tak dikira oleh pelayar) — jika tidak, tunggu isyarat seterusnya.
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
        // Sentuhan ini membuka kunci bunyi, suara & skrin penuh sekali sahaja.
        try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {}
        try {
          elSuara = new Audio();
          elSuara.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
          var pr = elSuara.play(); if (pr && pr.catch) pr.catch(function () {});
          if (pr && pr.then) pr.then(function () { diag('aktif_wav', 'ok'); }, function (er) { diag('aktif_wav', 'tolak ' + (er && er.name)); });
        } catch (e) {}
        try { var uji = new SpeechSynthesisUtterance(' '); uji.volume = 0; window.speechSynthesis.speak(uji); kemaskiniSenaraiSuara(); } catch (e) {}
        try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {}); } catch (e) {}
        bunyiAktif = true;
        btnAktif.style.display = 'none';
        padanNombor();
        kunciSkrin();
        diag('aktif', 'ctx=' + (audioCtx && audioCtx.state) + ' vis=' + document.visibilityState + ' suaraPeranti=' + suaraSenarai.length + ' cetus=' + (ev && ev.type));
        if (senyapEl) senyapEl.style.display = 'none';
        ['click', 'touchend', 'pointerup', 'keydown'].forEach(function (n) { document.removeEventListener(n, aktifkanBunyi, true); });
        // Jika panggilan baru sahaja diumum semasa bunyi belum aktif, mainkan sekarang.
        if (tertunggak && Date.now() - tertunggak.masa < 30000) {
          var t0 = tertunggak.p; tertunggak = null;
          diag('suara', 'main selepas aktif no=' + t0.no);
          mainkanSuara(t0).catch(function () {});
        } else if (!ev || ev.type !== 'auto') {
          // Bunyi "ting" pendek sebagai ujian: jika anda dengar, speaker & Chrome berfungsi.
          diag('suara', 'ting ujian');
          loceng();
        }
        tertunggak = null;
      }
      // Sentuh / klik / tekan mana-mana kekunci pada skrin mana-mana bahagian = aktifkan bunyi (bukan butang kecil sahaja).
      ['click', 'touchend', 'pointerup', 'keydown'].forEach(function (n) { document.addEventListener(n, aktifkanBunyi, true); });
      document.addEventListener('visibilitychange', function () { diag('vis', document.visibilityState); if (!document.hidden) { kunciSkrin(); kemaskini(); } });
      diag('muat', 'v=' + VERSI + ' vis=' + document.visibilityState + ' skrin=' + screen.width + 'x' + screen.height + ' bilik=' + BILIK_N + ' bahasa=ms');

      // ---- Nombor besar: saiz asal digandakan (CSS), kemudian dikecilkan sedikit hanya jika tak muat lebar/tinggi skrin ----
      var padanTunggu = false;
      function lebarTeks(el) { var r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; }
      function padanNombor() {
        padanTunggu = false;
        try {
          var wrapEl = document.querySelector('.pp-wrap');
          if (!wrapEl) return;
          var btnH = (btnAktif && btnAktif.style.display !== 'none') ? btnAktif.offsetHeight : 0;
          // Tanda "-" (tiada nombor) kecil & malap; nombor sebenar kekal besar.
          if (noSemasaEl) noSemasaEl.classList.toggle('pp-kosong', !/[0-9]/.test(noSemasaEl.textContent || ''));
          var kt = document.querySelectorAll('.pp-tile-no');
          for (var q = 0; q < kt.length; q++) kt[q].classList.toggle('pp-kosong', !/[0-9]/.test(kt[q].textContent || ''));
          // Satu bilik: satu nombor besar.
          if (noSemasaEl && noSemasaEl.offsetParent !== null) {
            noSemasaEl.style.fontSize = '';
            var mula = parseFloat(getComputedStyle(noSemasaEl).fontSize) || 224;
            var elH = noSemasaEl.getBoundingClientRect().height;
            var wr = wrapEl.getBoundingClientRect();
            var lain = (wr.height - elH) + Math.max(wr.top, 0) + btnH + 24;
            // Jangan sekali-kali lebih kecil daripada saiz lama (skrin rendah: biar tatal seperti dahulu).
            var lamaPx = Math.min(Math.max(112, window.innerWidth * 0.38), 352);
            var saiz = Math.min(mula, Math.max(lamaPx, window.innerHeight - lain));
            noSemasaEl.style.fontSize = saiz + 'px';
            var tw = lebarTeks(noSemasaEl), av = noSemasaEl.clientWidth;
            if (tw > av && tw > 0) saiz = Math.max(48, Math.floor(saiz * av / tw * 0.95));
            noSemasaEl.style.fontSize = saiz + 'px';
            // Semak sebenar: jika halaman masih lebih tinggi daripada skrin, kecilkan sebanyak lebihan itu (tidak lebih kecil daripada saiz lama).
            var lebih = document.documentElement.scrollHeight - window.innerHeight;
            if (lebih > 2 && saiz > lamaPx) { saiz = Math.max(lamaPx, Math.floor(saiz - lebih)); noSemasaEl.style.fontSize = saiz + 'px'; }
          }
          // Banyak bilik: semua kotak guna saiz yang sama (ikut nombor paling lebar).
          var kotak = document.querySelectorAll('.pp-tile-no');
          if (kotak.length) {
            var baris = {}, nb = 0, i;
            for (i = 0; i < kotak.length; i++) { var ot = kotak[i].parentNode.offsetTop; if (!baris[ot]) { baris[ot] = 1; nb++; } }
            var minS = 1e9;
            for (i = 0; i < kotak.length; i++) {
              var k = kotak[i];
              if (k.classList.contains('pp-kosong')) continue;   // kotak tanpa nombor ("-") tak mempengaruhi saiz nombor lain
              k.style.fontSize = '';
              var m0 = parseFloat(getComputedStyle(k).fontSize) || 112;
              var lamaK = Math.min(Math.max(56, window.innerWidth * 0.13), 128);
              var sk = Math.min(m0, Math.max(lamaK, (window.innerHeight - 300 - btnH) / Math.max(nb, 1) - 56));
              k.style.fontSize = sk + 'px';
              var tk = lebarTeks(k), ak = k.clientWidth;
              if (tk > ak && tk > 0) sk = Math.max(40, Math.floor(sk * ak / tk * 0.95));
              if (sk < minS) minS = sk;
            }
            if (minS < 1e9) for (i = 0; i < kotak.length; i++) kotak[i].style.fontSize = minS + 'px';
          }
        } catch (e) {}
      }
      function jadualPadan() { if (padanTunggu) return; padanTunggu = true; (window.requestAnimationFrame || setTimeout)(padanNombor); }
      window.addEventListener('resize', jadualPadan);
      try {
        var wrapPantau = document.querySelector('.pp-wrap');
        if (wrapPantau && window.MutationObserver) new MutationObserver(jadualPadan).observe(wrapPantau, { childList: true, subtree: true, characterData: true });
      } catch (e) {}
      padanNombor();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(padanNombor);

      // Jika skrin ini pernah disentuh (cth. dibuka melalui pautan, atau selepas muat semula automatik), pelayar sudah benarkan bunyi: aktifkan terus.
      if (navigator.userActivation && navigator.userActivation.hasBeenActive) setTimeout(function () { aktifkanBunyi({ type: 'auto' }); }, 0);
      // Skrin sentiasa dikemas kini walaupun bunyi belum diaktifkan.
      kemaskini();
      setInterval(kemaskini, 2000);
      setInterval(function () { semakVersi(versiTerkini); }, 2500);
    })();
    </script>
  `;
  return c.html(page({ title: t(lang, 'Paparan Giliran'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang }));
});
