// Elak XSS: data yang disimpan dari input orang awam (cth. nama pesakit semasa
// pendaftaran giliran) mesti di-escape sebelum disuntik ke dalam HTML, terutama
// di skrin Admin (sesi log masuk) supaya pendaftar jahat tak boleh jalankan
// skrip dalam sesi admin.
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function baseStyles(): string {
  return `
  <style>
    :root {
      --ink:#13241F; --muted:#5C6B65; --bg:#F6F8F7; --surface:#fff; --line:#E2E8E5;
      --brand:#0B6B4F; --brand-dark:#063D2E; --brand-pale:#E6F3EE;
      --gold:#AD7F1C; --gold-pale:#FAF1DC;
      --teal:#0B5566; --teal-pale:#DEEEF2;
      --danger:#B3261E; --danger-pale:#FBEAE9;
    }
    * { box-sizing: border-box; }
    body { font-family:'Plus Jakarta Sans', -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; background:var(--bg); margin:0; color:var(--ink); -webkit-font-smoothing:antialiased; }
    .ribbon { background:var(--brand-dark); color:#fff; padding:12px 16px; display:flex; align-items:center; gap:9px; }
    .ribbon-mark { flex:none; width:22px; height:22px; }
    .ribbon-nama { font-size:.95rem; font-weight:700; letter-spacing:.01em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .wrap { max-width:480px; margin:0 auto; padding:22px 16px 60px; }
    h1 { font-size:1.45rem; font-weight:700; margin:0 0 4px; color:var(--brand-dark); letter-spacing:-.01em; }
    h2 { font-size:1.05rem; font-weight:700; margin:20px 0 10px; color:var(--brand); }
    .card { background:var(--surface); border-radius:16px; padding:18px; margin-bottom:14px; box-shadow:0 2px 14px rgba(11,107,79,.08); border:1px solid var(--line); border-top:3px solid var(--brand); }
    .card-gold { border-top-color:var(--gold); }
    .actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
    .actions form, .actions .btn, .actions button { margin:0; }
    label { display:block; font-size:.88rem; font-weight:500; margin:10px 0 5px; color:var(--muted); }
    input, select, textarea { width:100%; padding:11px 12px; border:1px solid var(--line); border-radius:10px; font-size:1rem; font-family:inherit; color:var(--ink); background:#fff; }
    input:focus, select:focus, textarea:focus { outline:2px solid var(--brand); outline-offset:1px; border-color:var(--brand); }
    button, .btn { display:inline-block; background:var(--brand); color:#fff; border:none; padding:11px 20px; border-radius:10px; font-size:.95rem; font-weight:600; font-family:inherit; margin-top:12px; cursor:pointer; text-decoration:none; text-align:center; transition:background-color .15s ease; }
    button:hover, .btn:hover { background:var(--brand-dark); }
    button:disabled { background:#aebdb6; cursor:default; }
    .btn-secondary { background:#fff; color:var(--brand); border:1.5px solid var(--brand); }
    .btn-secondary:hover { background:var(--brand-pale); }
    .btn-danger { background:#fff; color:var(--danger); border:1.5px solid var(--danger); }
    .btn-danger:hover { background:var(--danger-pale); }
    .muted { color:var(--muted); font-size:.85rem; }
    .queue-number { font-size:4rem; font-weight:800; color:var(--brand); text-align:center; margin:10px 0; letter-spacing:-.02em; line-height:1; }
    .row { display:flex; justify-content:space-between; align-items:center; padding:12px 0; border-bottom:1px solid var(--line); gap:10px; }
    .row:last-child { border-bottom:none; }
    table { width:100%; border-collapse:collapse; font-size:.9rem; }
    th, td { text-align:left; padding:9px 6px; border-bottom:1px solid var(--line); }
    a { color:var(--brand); }
    .top-link { font-size:.85rem; }
    .nav-bar { display:block; background:var(--brand-dark); margin:0 -16px 16px; border-radius:0 0 18px 18px; overflow:hidden; }
    .nav-bar summary { list-style:none; cursor:pointer; user-select:none; color:#fff; font-size:1.02rem; font-weight:600; padding:13px 16px; display:flex; align-items:center; gap:9px; }
    .nav-bar summary::-webkit-details-marker, .nav-bar summary::marker { display:none; content:''; }
    .nav-bar[open] summary { background:rgba(0,0,0,.15); }
    .nav-menu-list { background:var(--brand-dark); padding:4px 10px 12px; }
    .nav-menu-list a { display:flex; align-items:center; gap:11px; padding:11px 14px; color:rgba(255,255,255,.75); text-decoration:none; font-size:.94rem; font-weight:500; border-radius:10px; margin-bottom:2px; }
    .nav-menu-list a:active { background:rgba(255,255,255,.14); color:#fff; }
    .nav-ikon { flex:none; width:18px; height:18px; color:var(--gold); display:flex; }
    .nav-ikon svg { width:18px; height:18px; }
    .fab { position:fixed; right:18px; bottom:22px; width:56px; height:56px; border-radius:50%; background:var(--brand-dark); color:var(--gold); display:flex; align-items:center; justify-content:center; font-size:1.9rem; font-weight:700; line-height:1; box-shadow:0 6px 18px rgba(6,61,46,.4); text-decoration:none; z-index:50; }
    .badge { display:inline-block; padding:3px 11px; border-radius:20px; font-size:.76rem; font-weight:700; }
    .badge-menunggu { background:var(--gold-pale); color:var(--gold); }
    .badge-dipanggil { background:var(--teal-pale); color:var(--teal); }
    .badge-selesai { background:var(--brand-pale); color:var(--brand); }
    @keyframes kelip-merah { 0%, 100% { opacity:1; } 50% { opacity:0.25; } }
    .notis-kelip { animation: kelip-merah 1s infinite; color:var(--danger); font-weight:700; }
    .countdown { display:flex; gap:8px; justify-content:center; text-align:center; margin:10px 0; }
    .countdown div { background:var(--brand-dark); color:#fff; border-radius:10px; padding:10px 6px; min-width:58px; }
    .countdown div b { display:block; font-size:1.4rem; }
    .countdown div span { font-size:.65rem; opacity:.8; }

    /* Papan pemuka gaya kad statistik + sorotan gelap */
    .greeting { font-size:1.3rem; font-weight:800; color:var(--brand-dark); margin:0 0 2px; letter-spacing:-.01em; }
    .stat-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:14px; }
    .stat-card { background:var(--surface); border-radius:14px; padding:10px 12px; border:1px solid var(--line); box-shadow:0 2px 14px rgba(11,107,79,.06); display:flex; align-items:center; gap:10px; }
    .stat-icon { width:30px; height:30px; border-radius:9px; display:flex; align-items:center; justify-content:center; flex:none; margin-bottom:0; }
    .stat-icon svg { width:15px; height:15px; }
    .stat-text { min-width:0; }
    .stat-icon-purple { background:#EDE9FE; color:#7C5CFC; }
    .stat-icon-blue { background:#DBEAFE; color:#2563EB; }
    .stat-icon-orange { background:#FFEDD5; color:#EA580C; }
    .stat-icon-pink { background:#FCE7F3; color:#DB2777; }
    .stat-icon-red { background:#FEE2E2; color:#DC2626; }
    .stat-icon-green { background:#DCFCE7; color:#16A34A; }
    .stat-icon-cyan { background:#CFFAFE; color:#0891B2; }
    .stat-label { font-size:.68rem; color:var(--muted); font-weight:500; margin:0 0 1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .stat-value { font-size:1.05rem; font-weight:800; color:var(--ink); letter-spacing:-.01em; }
    .dark-card { background:var(--brand-dark); color:#fff; border-radius:18px; padding:20px; margin-bottom:14px; border:none; box-shadow:0 10px 26px rgba(6,61,46,.32); }
    .dark-card .queue-number { color:#fff; }
    .dark-card .muted { color:rgba(255,255,255,.65); }
    .dark-card .btn-secondary { background:rgba(255,255,255,.08); color:#fff; border:1.5px solid rgba(255,255,255,.35); }
    .dark-card .btn-secondary:hover { background:rgba(255,255,255,.18); }
    .dark-card form > button:not(.btn-secondary), .dark-card > button:not(.btn-secondary) { background:var(--gold); color:var(--brand-dark); }
    .dark-card form > button:not(.btn-secondary):hover, .dark-card > button:not(.btn-secondary):hover { background:#C9971F; }

    /* Tiket giliran pelanggan — gaya "boarding pass" (header jenama + bar
       statistik berlubang + nombor giliran besar) */
    .tiket { background:var(--surface); border-radius:20px; overflow:hidden; margin-bottom:14px; box-shadow:0 14px 34px rgba(6,61,46,.2); }
    .tiket-header { background:linear-gradient(135deg, var(--teal) 0%, var(--brand-dark) 100%); color:#fff; padding:20px 20px 34px; }
    .tiket-klinik-row { display:flex; align-items:center; gap:11px; }
    .tiket-avatar { flex:none; width:42px; height:42px; border-radius:13px; background:rgba(255,255,255,.18); display:flex; align-items:center; justify-content:center; font-weight:800; font-size:1.15rem; }
    .tiket-klinik-nama { font-size:1.02rem; font-weight:800; margin:0; }
    .tiket-klinik-alamat { font-size:.78rem; color:rgba(255,255,255,.72); margin:2px 0 0; }
    .tiket-stats { display:flex; background:var(--surface); border-radius:16px; margin:-20px 14px 0; padding:14px 4px; position:relative; box-shadow:0 2px 12px rgba(0,0,0,.06); z-index:2; }
    .tiket-stats::before, .tiket-stats::after { content:''; position:absolute; top:50%; transform:translateY(-50%); width:16px; height:16px; border-radius:50%; background:var(--bg); }
    .tiket-stats::before { left:-8px; }
    .tiket-stats::after { right:-8px; }
    .tiket-stat { flex:1; text-align:center; padding:0 4px; min-width:0; }
    .tiket-stat:not(:last-child) { border-right:1px dashed var(--line); }
    .tiket-stat-value { font-size:.98rem; font-weight:800; color:var(--ink); line-height:1.25; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .tiket-stat-label { font-size:.62rem; color:var(--muted); margin-top:3px; font-weight:600; text-transform:uppercase; letter-spacing:.03em; }
    .tiket-number-section { padding:26px 20px 24px; text-align:center; }
    .tiket-number-label { font-size:.82rem; color:var(--muted); margin:0 0 2px; font-weight:600; }
    .tiket-cta { background:var(--teal); color:#fff; }
    .tiket-cta:hover { background:#084450; }

    /* Papan pemuka — jalur maklumat ringkas + bar pecahan status */
    .info-strip { background:var(--surface); border:1px solid var(--line); border-radius:12px; padding:10px 14px; font-size:.88rem; color:var(--muted); margin-bottom:14px; }
    .info-strip b { color:var(--ink); }
    .status-bar { display:flex; height:10px; border-radius:6px; overflow:hidden; background:var(--line); margin:4px 0 12px; }
    .status-legend { display:flex; flex-wrap:wrap; gap:12px; font-size:.8rem; color:var(--muted); }
    .status-legend i { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:5px; vertical-align:middle; }

    /* Papan pemuka gaya baharu — header jenama kaya + kad statistik 4 warna
       + jadual giliran + grid menu + nav bawah tetap. Guna palet sedia ada
       sahaja (--brand/--brand-dark/--gold/--teal), tiada warna baharu. */
    .dash2-header { background:linear-gradient(135deg, var(--brand) 0%, var(--brand-dark) 100%); color:#fff; padding:18px 16px 22px; display:flex; align-items:center; justify-content:space-between; gap:10px; margin:0 -16px; }
    .dash2-brand { display:flex; align-items:center; gap:11px; min-width:0; }
    .dash2-brand-mark { flex:none; width:38px; height:38px; border-radius:11px; background:rgba(255,255,255,.16); display:flex; align-items:center; justify-content:center; }
    .dash2-brand-mark svg { width:21px; height:21px; }
    .dash2-brand-text b { display:block; font-size:1.02rem; font-weight:800; letter-spacing:.01em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .dash2-brand-text span { display:block; font-size:.68rem; color:rgba(255,255,255,.7); font-weight:500; }
    .dash2-actions { display:flex; align-items:center; gap:10px; flex:none; }
    .dash2-bell { position:relative; width:34px; height:34px; border-radius:50%; background:rgba(255,255,255,.14); display:flex; align-items:center; justify-content:center; }
    .dash2-bell svg { width:17px; height:17px; }
    .dash2-bell-badge { position:absolute; top:-3px; right:-3px; background:var(--danger); color:#fff; font-size:.6rem; font-weight:800; min-width:15px; height:15px; border-radius:8px; display:flex; align-items:center; justify-content:center; padding:0 3px; }
    .dash2-avatar { width:34px; height:34px; border-radius:50%; background:rgba(255,255,255,.18); display:flex; align-items:center; justify-content:center; font-weight:800; font-size:.92rem; }

    .dash2-welcome { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; margin:18px 0 14px; }
    .dash2-welcome h1 { margin:0 0 3px; }
    .dash2-welcome-date { display:flex; align-items:center; gap:6px; font-size:.86rem; color:var(--muted); font-weight:600; }
    .dash2-welcome-date svg { width:15px; height:15px; flex:none; }
    .dash2-pulse { flex:none; width:40px; height:40px; color:var(--brand-pale); opacity:.9; }

    .stat-grid2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:16px; }
    .stat-card2 { border-radius:14px; padding:14px; }
    .stat-card2-label { display:flex; align-items:center; gap:6px; font-size:.76rem; font-weight:700; margin:0 0 8px; }
    .stat-card2-label svg { width:15px; height:15px; }
    .stat-card2-value { font-size:1.6rem; font-weight:800; letter-spacing:-.01em; }
    .stat-card2-brand { background:var(--brand-dark); color:#fff; }
    .stat-card2-brand .stat-card2-label { color:rgba(255,255,255,.8); }
    .stat-card2-gold { background:var(--gold-pale); color:var(--gold); }
    .stat-card2-teal { background:var(--teal-pale); color:var(--teal); }
    .stat-card2-green { background:var(--brand-pale); color:var(--brand); }

    .dash2-section-head { background:var(--brand-dark); color:#fff; border-radius:16px 16px 0 0; padding:13px 16px; display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .dash2-section-head h2 { margin:0; color:#fff; font-size:.98rem; }
    .dash2-section-head a { color:rgba(255,255,255,.85); font-size:.8rem; font-weight:700; text-decoration:none; }
    .dash2-card-body { background:var(--surface); border:1px solid var(--line); border-top:none; border-radius:0 0 16px 16px; padding:6px 16px 16px; margin-bottom:16px; }
    .giliran2-row { display:flex; align-items:center; gap:8px; padding:11px 0; border-bottom:1px solid var(--line); font-size:.86rem; }
    .giliran2-row:last-of-type { border-bottom:none; }
    .giliran2-no { flex:none; width:44px; font-weight:800; color:var(--brand-dark); }
    .giliran2-nama { flex:1; min-width:0; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .giliran2-row form, .giliran2-row button { margin:0; }
    .giliran2-row button { padding:6px 13px; font-size:.78rem; }
    .btn-panggil-semua { width:100%; background:var(--gold); color:var(--brand-dark); margin:12px 0 2px; padding:12px; font-weight:700; display:flex; align-items:center; justify-content:center; gap:7px; }
    .btn-panggil-semua svg { width:16px; height:16px; }
    .btn-panggil-semua:hover { background:#C9971F; }

    .menu2-grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:16px; }
    .menu2-item { display:flex; align-items:center; gap:10px; background:var(--surface); border:1px solid var(--line); border-radius:13px; padding:12px; text-decoration:none; color:var(--ink); font-weight:700; font-size:.88rem; box-shadow:0 2px 10px rgba(11,107,79,.05); }
    .menu2-item-icon { flex:none; width:34px; height:34px; border-radius:10px; display:flex; align-items:center; justify-content:center; }
    .menu2-item-icon svg { width:16px; height:16px; }
    .menu2-item span.soon { display:block; font-size:.62rem; font-weight:600; color:var(--muted); margin-top:1px; }

    .bottom-nav2 { position:fixed; left:0; right:0; bottom:0; background:var(--surface); border-top:1px solid var(--line); display:flex; max-width:480px; margin:0 auto; box-shadow:0 -4px 18px rgba(6,61,46,.08); z-index:40; }
    .bottom-nav2 a { flex:1; display:flex; flex-direction:column; align-items:center; gap:3px; padding:9px 4px 11px; text-decoration:none; color:var(--muted); font-size:.64rem; font-weight:700; }
    .bottom-nav2 a svg { width:19px; height:19px; }
    .bottom-nav2 a.active { color:var(--brand); }
    .bottom-nav2 a.active svg { color:var(--brand); }

    /* Butang tukar bahasa BM/English — kekal kecil di penjuru ribbon header,
       tak ganggu reka bentuk sedia ada. */
    .lang-toggle { margin-left:auto; flex:none; display:flex; align-items:center; gap:5px; background:rgba(255,255,255,.14); border-radius:20px; padding:4px 6px; font-size:.72rem; font-weight:700; }
    .lang-toggle a { color:rgba(255,255,255,.6); text-decoration:none; padding:3px 7px; border-radius:14px; }
    .lang-toggle a.aktif { background:rgba(255,255,255,.95); color:var(--brand-dark); }
    .lang-toggle span { color:rgba(255,255,255,.4); }

    /* Reka bentuk asal sistem ni ikut lebar telefon (max-width:480px) — bila
       dibuka di skrin komputer, ia nampak kecil terperuk di tengah dengan
       banyak ruang kosong di kiri-kanan. Pada skrin lebih lebar, lebarkan
       kandungan (.wrap) & bar bawah (.bottom-nav2) supaya ia "penuhkan"
       skrin komputer dengan selesa, tanpa ubah apa-apa pada paparan telefon
       (media query ni hanya aktif bila skrin cukup lebar). */
    @media (min-width: 700px) {
      .wrap { max-width:none; padding-left:32px; padding-right:32px; }
      .bottom-nav2 { max-width:none; }
      .nav-bar { margin-left:-32px; margin-right:-32px; }
      .dash2-header { margin-left:-32px; margin-right:-32px; }
    }
    @media (min-width: 1100px) {
      .wrap { padding-left:56px; padding-right:56px; }
      .nav-bar { margin-left:-56px; margin-right:-56px; }
      .dash2-header { margin-left:-56px; margin-right:-56px; }
    }

    /* Skrin pembuka (splash) — bila pautan klinik dibuka, papar logo klinik
       di atas latar warna tema klinik, penuh skrin, selama ~1 saat, sebelum
       beralih (fade out) ke laman sebenar. Guna animation-delay supaya tiada
       JavaScript diperlukan; "visibility:hidden" di hujung animasi pastikan
       ia tak ganggu paparan/klik selepas itu. */
    .splash { position:fixed; inset:0; z-index:9999; background:var(--brand-dark); display:flex; align-items:center; justify-content:center; padding:24px; pointer-events:none; animation:splash-keluar .5s ease forwards; animation-delay:2s; }
    .splash img { max-width:62%; max-height:42%; object-fit:contain; }
    .splash-teks { color:#fff; font-size:1.25rem; font-weight:800; letter-spacing:.01em; text-align:center; }
    @keyframes splash-keluar { from { opacity:1; visibility:visible; } to { opacity:0; visibility:hidden; } }
    @media (prefers-reduced-motion: reduce) {
      .splash { animation-duration:.01s; }
    }
  </style>`;
}

// Avatar/logo klinik di kepala tiket giliran. Kalau klinik dah muat naik logo
// sendiri (tetapan_klinik.logo_url), papar gambar tu; kalau tidak, fallback
// kepada bulatan huruf pertama nama klinik (tingkah laku asal).
export function avatarKlinikHtml(logoUrl: string | null | undefined, huruf: string): string {
  if (logoUrl) {
    return `<div class="tiket-avatar" style="background:#fff;padding:3px;overflow:hidden;"><img src="${escapeHtml(logoUrl)}" alt="Logo" style="width:100%;height:100%;object-fit:contain;border-radius:10px;" /></div>`;
  }
  return `<div class="tiket-avatar">${escapeHtml(huruf)}</div>`;
}

// Tanda geometri ringkas (bukan emoji/clip-art) untuk reben jenama di atas
// setiap muka surat — satu motif konsisten merentasi seluruh aplikasi.
function tandaJenama(): string {
  return `<svg class="ribbon-mark" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="12" cy="12" r="11" stroke="#AD7F1C" stroke-width="1.6"/>
    <path d="M12 7v10M7 12h10" stroke="#AD7F1C" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

export function page(opts: { title: string; appName: string; body: string; refresh?: number; lang?: 'bm' | 'en'; langToggleHtml?: string; logoUrl?: string | null }): string {
  const lang = opts.lang || 'bm';
  // Skrin pembuka dipaparkan sekali sahaja setiap sesi pelayar (guna
  // sessionStorage) — supaya ia keluar bila pautan klinik dibuka pertama kali
  // (tab/sesi baharu), tapi TAK berulang pada laman yang auto-refresh sendiri
  // (cth. papan pemuka admin, refresh:20) atau bila navigasi ke laman lain
  // dalam sesi yang sama.
  const splashHtml = `<div class="splash" id="ka-splash" aria-hidden="true">${
    opts.logoUrl
      ? `<img src="${escapeHtml(opts.logoUrl)}" alt="" />`
      : `<div class="splash-teks">${escapeHtml(opts.appName)}</div>`
  }</div>
<script>try{if(sessionStorage.getItem('kaSplashShown')){var e=document.getElementById('ka-splash');if(e)e.style.display='none';}else{sessionStorage.setItem('kaSplashShown','1');}}catch(e){}</script>`;
  return `<!DOCTYPE html>
<html lang="${lang === 'en' ? 'en' : 'ms'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="manifest" href="/manifest.webmanifest" />
<meta name="theme-color" content="#063D2E" />
<link rel="icon" type="image/png" sizes="192x192" href="/ikon/192.png" />
<link rel="apple-touch-icon" href="/ikon/apple-180.png" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<title>${escapeHtml(opts.title)} — ${escapeHtml(opts.appName)}</title>
${opts.refresh ? `<meta http-equiv="refresh" content="${opts.refresh}" />` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
${baseStyles()}
</head>
<body>
${splashHtml}
<div class="ribbon">${tandaJenama()}<span class="ribbon-nama">${escapeHtml(opts.appName)}</span>${opts.langToggleHtml || ''}</div>
<div class="wrap">${opts.body}</div>
</body>
</html>`;
}
