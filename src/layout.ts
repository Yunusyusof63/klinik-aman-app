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
    * { box-sizing: border-box; }
    body { font-family: -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; background:#f4f7f6; margin:0; color:#1a2e2a; }
    .wrap { max-width:480px; margin:0 auto; padding:20px 16px 60px; }
    h1 { font-size:1.4rem; margin:0 0 4px; color:#0f5132; }
    h2 { font-size:1.1rem; margin:18px 0 8px; color:#0f5132; }
    .card { background:#fff; border-radius:14px; padding:18px; margin-bottom:14px; box-shadow:0 2px 10px rgba(15,81,50,.09); border-top:3px solid #0f5132; }
    .actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
    .actions form, .actions .btn, .actions button { margin:0; }
    label { display:block; font-size:.9rem; margin:10px 0 4px; color:#334; }
    input, select, textarea { width:100%; padding:10px; border:1px solid #cfd8d5; border-radius:8px; font-size:1rem; }
    button, .btn { display:inline-block; background:#0f5132; color:#fff; border:none; padding:10px 18px; border-radius:8px; font-size:.95rem; margin-top:12px; cursor:pointer; text-decoration:none; text-align:center; }
    button:disabled { background:#9ab; }
    .btn-secondary { background:#6c757d; }
    .btn-danger { background:#b02a37; }
    .muted { color:#667; font-size:.85rem; }
    .queue-number { font-size:4rem; font-weight:700; color:#0f5132; text-align:center; margin:10px 0; }
    .row { display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid #eee; }
    table { width:100%; border-collapse:collapse; font-size:.9rem; }
    th, td { text-align:left; padding:8px 6px; border-bottom:1px solid #eee; }
    a { color:#0f5132; }
    .top-link { font-size:.85rem; }
    .nav-bar { display:block; background:#0f5132; margin:0 -16px 14px; }
    .nav-bar summary { list-style:none; cursor:pointer; user-select:none; color:#fff; font-size:1.05rem; font-weight:600; padding:12px 16px; display:flex; align-items:center; gap:8px; }
    .nav-bar summary::-webkit-details-marker, .nav-bar summary::marker { display:none; content:''; }
    .nav-bar[open] summary { background:#0c4027; }
    .nav-menu-list { background:#fff; }
    .nav-menu-list a { display:block; padding:13px 16px; color:#0f5132; text-decoration:none; font-size:1rem; border-bottom:1px solid #eef2f0; }
    .nav-menu-list a:last-child { border-bottom:none; }
    .nav-menu-list a:active { background:#f4f7f6; }
    .fab { position:fixed; right:18px; bottom:22px; width:56px; height:56px; border-radius:50%; background:#0f5132; color:#fff; display:flex; align-items:center; justify-content:center; font-size:1.9rem; line-height:1; box-shadow:0 4px 14px rgba(0,0,0,.28); text-decoration:none; z-index:50; }
    .badge { display:inline-block; padding:2px 10px; border-radius:20px; font-size:.78rem; font-weight:600; }
    .badge-menunggu { background:#fff3cd; color:#856404; }
    .badge-dipanggil { background:#cfe2ff; color:#084298; }
    .badge-selesai { background:#d1e7dd; color:#0f5132; }
    @keyframes kelip-merah { 0%, 100% { opacity:1; } 50% { opacity:0.25; } }
    .notis-kelip { animation: kelip-merah 1s infinite; color:#c00000; font-weight:700; }
  </style>`;
}

export function page(opts: { title: string; appName: string; body: string; refresh?: number }): string {
  return `<!DOCTYPE html>
<html lang="ms">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(opts.title)} — ${escapeHtml(opts.appName)}</title>
${opts.refresh ? `<meta http-equiv="refresh" content="${opts.refresh}" />` : ''}
${baseStyles()}
</head>
<body>
<div class="wrap">${opts.body}</div>
</body>
</html>`;
}
