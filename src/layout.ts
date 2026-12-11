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
      --ink:#13241F; --muted:#3F4D47; --bg:#F6F8F7; --surface:#fff; --line:#E2E8E5;
      --brand:#0B6B4F; --brand-dark:#063D2E; --brand-pale:#E6F3EE;
      --gold:#AD7F1C; --gold-pale:#FAF1DC;
      --teal:#0B5566; --teal-pale:#DEEEF2;
      --danger:#B3261E; --danger-pale:#FBEAE9;
    }
    * { box-sizing: border-box; }
    body { font-family:'Plus Jakarta Sans', -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; background:var(--bg); margin:0; color:var(--ink); font-weight:500; -webkit-font-smoothing:antialiased; }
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
    label { display:block; font-size:.92rem; font-weight:600; margin:10px 0 5px; color:#2B3A35; }
    input::placeholder, textarea::placeholder { color:#6B7872; opacity:1; }
    input, select, textarea { width:100%; padding:11px 12px; border:1px solid var(--line); border-radius:10px; font-size:1rem; font-family:inherit; color:var(--ink); background:#fff; }
    input:focus, select:focus, textarea:focus { outline:2px solid var(--brand); outline-offset:1px; border-color:var(--brand); }
    button, .btn { display:inline-block; background:var(--brand); color:#fff; border:none; padding:11px 20px; border-radius:10px; font-size:.95rem; font-weight:600; font-family:inherit; margin-top:12px; cursor:pointer; text-decoration:none; text-align:center; transition:background-color .15s ease; }
    button:hover, .btn:hover { background:var(--brand-dark); }
    button:disabled { background:#aebdb6; cursor:default; }
    .btn-secondary { background:#fff; color:var(--brand); border:1.5px solid var(--brand); }
    .btn-secondary:hover { background:var(--brand-pale); }
    .btn-danger { background:#fff; color:var(--danger); border:1.5px solid var(--danger); }
    .btn-danger:hover { background:var(--danger-pale); }
    .muted { color:var(--muted); font-size:.9rem; }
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

    /* Kehadiran: kepala kad, petak Masuk/Keluar/Tempoh, jadual rekod */
    .hadir-kepala { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:4px; }
    .hadir-petak { display:grid; grid-template-columns:1fr 1fr 1.15fr; gap:8px; margin:4px 0; }
    .hadir-petak > div { background:var(--brand-pale); border-radius:12px; padding:10px 6px; text-align:center; min-width:0; }
    .hadir-label { display:block; font-size:.74rem; font-weight:700; color:var(--muted); margin-bottom:2px; }
    .hadir-masa { display:block; font-size:1.4rem; font-weight:800; color:var(--brand-dark); letter-spacing:-.01em; line-height:1.2; }
    .hadir-ampm { font-size:.62em; font-weight:700; letter-spacing:.02em; }
    .hadir-masa-kecil { font-size:1.05rem; padding-top:.2rem; }
    .hadir-kosong { color:var(--muted); font-weight:600; }
    .hadir-petak-kecil > div { padding:7px 4px; }
    .hadir-petak-kecil .hadir-masa { font-size:1.15rem; }
    .hadir-petak-kecil .hadir-masa-kecil { font-size:.95rem; padding-top:.1rem; }
    .hadir-btn { display:block; width:100%; box-sizing:border-box; margin:12px 0 0; padding:14px 12px; font-size:1.05rem; }
    .hadir-lewat { color:var(--danger); font-weight:700; font-size:.85rem; margin:4px 0; }
    .hadir-orang { padding:12px 0; border-bottom:1px solid var(--line); }
    .hadir-tarikh { display:flex; gap:8px; align-items:center; margin:4px 0 10px; }
    .hadir-tarikh form { flex:1; margin:0; }
    .hadir-tarikh input { margin:0; }
    .hadir-tarikh .btn { margin:0; padding:9px 16px; font-size:1.2rem; line-height:1; }
    .hadir-penapis { display:flex; gap:8px; flex-wrap:wrap; margin:0 0 10px; }
    .hadir-penapis input, .hadir-penapis select { flex:1; min-width:140px; margin:0; }
    .hadir-jadual { width:100%; border-collapse:collapse; font-size:.88rem; }
    .hadir-jadual th { text-align:left; font-size:.72rem; color:var(--muted); font-weight:700; padding:6px 4px; border-bottom:2px solid var(--line); }
    .hadir-jadual td { padding:8px 4px; border-bottom:1px solid var(--line); vertical-align:top; }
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
    .stat-label { font-size:.72rem; color:var(--muted); font-weight:600; margin:0 0 1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .stat-value { font-size:1.05rem; font-weight:800; color:var(--ink); letter-spacing:-.01em; }
    .dark-card { background:var(--brand-dark); color:#fff; border-radius:18px; padding:20px; margin-bottom:14px; border:none; box-shadow:0 10px 26px rgba(6,61,46,.32); }
    .dark-card .queue-number { color:#fff; }
    .dark-card .muted { color:rgba(255,255,255,.82); }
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
    .tiket-stat-label { font-size:.66rem; color:var(--muted); margin-top:3px; font-weight:600; text-transform:uppercase; letter-spacing:.03em; }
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
    .giliran2-info { flex:1; min-width:0; display:flex; flex-direction:column; align-items:flex-start; gap:4px; }
    .giliran2-nama { font-weight:600; line-height:1.3; white-space:normal; overflow-wrap:anywhere; }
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
    .lang-toggle a { color:rgba(255,255,255,.82); text-decoration:none; padding:3px 7px; border-radius:14px; }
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

    /* Telefon yang dibuka sebagai "laman desktop" (Chrome abaikan arahan saiz telefon, lebar 980px):
       skrip di <head> mengezum kandungan supaya nampak saiz telefon, dan peraturan di bawah
       mengembalikan susun atur telefon. Hanya aktif bila skrin sebenar < 700px tetapi paparan >= 900px. */
    html.hp-desktop .wrap { max-width:480px; padding-left:16px; padding-right:16px; }
    html.hp-desktop .bottom-nav2 { max-width:480px; }
    html.hp-desktop .nav-bar { margin-left:-16px; margin-right:-16px; }
    html.hp-desktop .dash2-header { margin-left:-16px; margin-right:-16px; }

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

// Logo yang dimuat naik admin selalunya berlatar PUTIH (JPEG/PNG biasa), jadi
// di skrin pembuka (latar hijau) ia nampak seperti kotak putih. Skrip kecil ini
// (jalan dalam pelayar, ~30ms) menukar latar putih kepada telus supaya warna
// hijau skrin pembuka tembus, dan menukar tulisan GELAP kepada putih supaya
// masih boleh dibaca di atas hijau. Lambang (bahagian terbesar) kekal warna asal.
// Logo asal dalam pangkalan data TIDAK diubah (kekal sesuai untuk latar putih
// seperti tiket & PDF). Logo yang sudah telus atau tak berlatar putih dibiarkan
// sahaja; kalau apa-apa gagal, logo asal ditunjukkan seperti biasa.
const SKRIP_LOGO_SPLASH = `(function(){
var img=document.getElementById('ka-logo');if(!img)return;
var sp0=document.getElementById('ka-splash');if(sp0&&sp0.style.display==='none')return;
var selesai=false;
function tunjuk(){img.style.visibility='visible';}
function olah(){
var w=img.naturalWidth,h=img.naturalHeight,n=w*h;
if(!w||!h||n>2500000)return false;
var c=document.createElement('canvas');c.width=w;c.height=h;
var x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
var im=x.getImageData(0,0,w,h),d=im.data,i,j,o,p,k,q;
var telus=0;for(i=3;i<d.length;i+=4){if(d[i]<128)telus++;}
if(telus>n*0.02)return false;
function putih(p){var q=p*4;return d[q]>228&&d[q+1]>228&&d[q+2]>228;}
var bg=new Uint8Array(n),st=new Int32Array(n),sp=0,M=24;
for(j=0;j<h;j++){for(i=0;i<w;i++){if(i<M||j<M||i>=w-M||j>=h-M){p=j*w+i;if(putih(p)){bg[p]=1;st[sp++]=p;}}}}
while(sp>0){p=st[--sp];var px=p%w,py=(p-px)/w;
if(px>0&&!bg[p-1]&&putih(p-1)){bg[p-1]=1;st[sp++]=p-1;}
if(px<w-1&&!bg[p+1]&&putih(p+1)){bg[p+1]=1;st[sp++]=p+1;}
if(py>0&&!bg[p-w]&&putih(p-w)){bg[p-w]=1;st[sp++]=p-w;}
if(py<h-1&&!bg[p+w]&&putih(p+w)){bg[p+w]=1;st[sp++]=p+w;}}
var nbg=0;for(p=0;p<n;p++){if(bg[p])nbg++;}
if(nbg<n*0.4)return false;
var lab=new Int32Array(n),nc=0,area=[0],bx0=[0],bx1=[0],by0=[0],by1=[0];
for(p=0;p<n;p++){if(bg[p]||lab[p])continue;nc++;var a=0,x0=w,x1=0,y0=h,y1=0;lab[p]=nc;st[0]=p;sp=1;
while(sp>0){q=st[--sp];var qx=q%w,qy=(q-qx)/w;a++;if(qx<x0)x0=qx;if(qx>x1)x1=qx;if(qy<y0)y0=qy;if(qy>y1)y1=qy;
for(var dy=-1;dy<=1;dy++){var ny=qy+dy;if(ny<0||ny>=h)continue;for(var dx=-1;dx<=1;dx++){var nx=qx+dx;if(nx<0||nx>=w||(!dx&&!dy))continue;var r=ny*w+nx;if(!bg[r]&&!lab[r]){lab[r]=nc;st[sp++]=r;}}}}
area.push(a);bx0.push(x0);bx1.push(x1);by0.push(y0);by1.push(y1);}
var kind=new Uint8Array(nc+1),big=0,second=0,bigId=0;
for(k=1;k<=nc;k++){var bw=bx1[k]-bx0[k]+1,bh=by1[k]-by0[k]+1;
if(bw>=w*0.85||bh>=h*0.85||area[k]<6){kind[k]=0;continue;}
kind[k]=2;if(area[k]>big){second=big;big=area[k];bigId=k;}else if(area[k]>second){second=area[k];}}
if(bigId&&big>=second*2.5){kind[bigId]=1;}
else{var sl=0,sn=0;for(p=0;p<n;p++){if(!bg[p]&&kind[lab[p]]){o=p*4;sl+=d[o]*0.3+d[o+1]*0.59+d[o+2]*0.11;sn++;}}
var dark=sn>0&&sl/sn<110;for(k=1;k<=nc;k++){if(kind[k]==2)kind[k]=dark?2:1;}}
for(p=0;p<n;p++){o=p*4;
if(bg[p]){d[o+3]=0;continue;}
var t=kind[lab[p]];
if(t==0){d[o+3]=0;continue;}
var mn=Math.min(d[o],d[o+1],d[o+2]);
if(t==2){var al=(255-mn)/215;al=al<0?0:al>1?1:al;d[o]=d[o+1]=d[o+2]=255;d[o+3]=Math.round(al*255);}
else{var ex=p%w,ey=(p-ex)/w;
if((ex>0&&bg[p-1])||(ex<w-1&&bg[p+1])||(ey>0&&bg[p-w])||(ey<h-1&&bg[p+w])){var a2=(255-mn)/110;a2=a2<0?0:a2>1?1:a2;d[o+3]=Math.round(a2*255);}}}
x.putImageData(im,0,0);
var u0=w,u1=0,v0=h,v1=0;for(k=1;k<=nc;k++){if(kind[k]){if(bx0[k]<u0)u0=bx0[k];if(bx1[k]>u1)u1=bx1[k];if(by0[k]<v0)v0=by0[k];if(by1[k]>v1)v1=by1[k];}}
if(u1>u0&&v1>v0){var m=8;u0=Math.max(0,u0-m);v0=Math.max(0,v0-m);u1=Math.min(w-1,u1+m);v1=Math.min(h-1,v1+m);
var cw=u1-u0+1,ch=v1-v0+1,c2=document.createElement('canvas');c2.width=cw;c2.height=ch;c2.getContext('2d').drawImage(c,u0,v0,cw,ch,0,0,cw,ch);c=c2;}
img.onload=tunjuk;img.src=c.toDataURL('image/png');
return true;}
function mula(){if(selesai)return;selesai=true;var ok=false;try{ok=olah();}catch(e){}if(!ok)tunjuk();}
setTimeout(tunjuk,1500);
if(img.complete){if(img.naturalWidth)mula();else tunjuk();}else{img.addEventListener('load',mula);img.addEventListener('error',tunjuk);}
})();`;

export function page(opts: { title: string; appName: string; body: string; refresh?: number; lang?: 'bm' | 'en'; langToggleHtml?: string; logoUrl?: string | null; manifestToken?: string }): string {
  const lang = opts.lang || 'bm';
  // Skrin pembuka dipaparkan sekali sahaja setiap sesi pelayar (guna
  // sessionStorage) — supaya ia keluar bila pautan klinik dibuka pertama kali
  // (tab/sesi baharu), tapi TAK berulang pada laman yang auto-refresh sendiri
  // (cth. papan pemuka admin, refresh:20) atau bila navigasi ke laman lain
  // dalam sesi yang sama.
  const splashHtml = `<div class="splash" id="ka-splash" aria-hidden="true">${
    opts.logoUrl
      ? `<img id="ka-logo" src="${escapeHtml(opts.logoUrl)}" alt="" style="visibility:hidden" />`
      : `<div class="splash-teks">${escapeHtml(opts.appName)}</div>`
  }</div>
<script>try{if(sessionStorage.getItem('kaSplashShown')){var e=document.getElementById('ka-splash');if(e)e.style.display='none';}else{sessionStorage.setItem('kaSplashShown','1');}}catch(e){}</script>
${opts.logoUrl ? `<noscript><style>.splash img{visibility:visible !important;}</style></noscript><script>${SKRIP_LOGO_SPLASH}</script>` : ''}`;
  return `<!DOCTYPE html>
<html lang="${lang === 'en' ? 'en' : 'ms'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<script>(function(){try{var iw=window.innerWidth,sw=window.screen.width;if(sw>0&&sw<700&&iw>=900&&iw/sw>1.5){document.documentElement.style.zoom=String(iw/sw);document.documentElement.className+=' hp-desktop';}}catch(e){}})();</script>
<link rel="manifest" href="/manifest.webmanifest${opts.manifestToken && /^[0-9a-f-]{36}$/i.test(opts.manifestToken) ? '?p=' + opts.manifestToken : ''}" />
<meta name="theme-color" content="#063D2E" />
<link rel="icon" type="image/png" sizes="192x192" href="/ikon/192.png?v=2" />
<link rel="apple-touch-icon" href="/ikon/apple-180.png?v=2" />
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
