import { Hono } from 'hono';
import type { Env } from './db';
import { getTetapan } from './db';
import { page, escapeHtml } from './layout';
import { giliranRoute } from './routes/giliran';
import { paparanRoute } from './routes/paparan';
import { adminRoute } from './routes/admin';
import { hadirRoute } from './routes/hadirstaf';
import { percubaanRoute } from './routes/percubaan';
import { pembekalRoute } from './routes/pembekal';
import { notifRoute } from './routes/notif';
import { getLang, t, butangTukarBahasa } from './i18n';
import { IKON_B64 } from './ikon';
import { muatPercubaan, percubaanTamat, laluanBolehSelepasTamat, sepanduPercubaanHtml, halamanTamatPercubaan } from './percubaan';

const app = new Hono<{ Bindings: Env }>();

// Aplikasi ini 100% dinamik (data giliran berubah setiap saat), jadi pastikan
// Cloudflare/browser TIDAK cache mana-mana respons. Tanpa ini, zon Cloudflare
// (yang mungkin ada peraturan cache sedia ada untuk domain bookmyride.com.mx)
// boleh simpan salinan lama /paparan dan /paparan/status, menyebabkan papan
// paparan nampak "beku" walaupun kod & data di server dah terkini.
app.use('*', async (c, next) => {
  // Percubaan percuma: selepas tarikh tamat semua halaman dikunci (kecuali log masuk/keluar dan Sandaran Data).
  const perc = await muatPercubaan(c.env);
  if (perc && percubaanTamat(perc) && !laluanBolehSelepasTamat(c.req.path)) {
    let namaKlinik = String(c.env.APP_NAME || 'MyKlinik');
    try { namaKlinik = String((await getTetapan(c.env))?.nama_klinik || namaKlinik); } catch { /* guna nama lalai */ }
    const html = halamanTamatPercubaan(getLang(c), perc, namaKlinik);
    return c.html(html, 402, { 'Cache-Control': 'no-store, no-cache, must-revalidate' });
  }
  await next();
  // Laman admin dipasang sebagai app berasingan ("MyKlinik Admin" — buka
  // terus ke /admin), jadi tukar pautan manifest pada HTML laman admin sahaja.
  if (c.req.path.startsWith('/admin') && (c.res.headers.get('Content-Type') || '').includes('text/html')) {
    const html = await c.res.text();
    const hdr = new Headers(c.res.headers);
    hdr.delete('Content-Length'); // panjang berubah sedikit selepas tukar pautan
    const sepandu = perc && c.req.path !== '/admin/login' ? sepanduPercubaanHtml(getLang(c), perc) : '';
    c.res = new Response(
      html.replace('href="/manifest.webmanifest"', 'href="/manifest-admin.webmanifest"').replace('<body>', '<body>' + sepandu),
      { status: c.res.status, statusText: c.res.statusText, headers: hdr }
    );
  }
  // Ikon app boleh di-cache; semua yang lain kekal tanpa cache.
  if (!c.req.path.startsWith('/ikon/')) {
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
});

// ---- Pemasangan sebagai app (PWA) -----------------------------------------
// Manifest + ikon mesti di laluan awam (BUKAN di bawah /admin) kerana pelayar
// ambil manifest tanpa kuki log masuk. Dua app: pesakit ("/") dan admin
// ("/admin"), berlainan id supaya boleh dipasang kedua-duanya.
function bait(b64: string): Uint8Array {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

app.get('/ikon/:fail', (c) => {
  const b64 = IKON_B64[c.req.param('fail')];
  if (!b64) return c.text('Tiada', 404);
  return new Response(bait(b64), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
  });
});

async function manifes(c: any, admin: boolean) {
  const pRaw = String(c.req.query('p') || '');
  const pautPeribadi = !admin && /^[0-9a-f-]{36}$/i.test(pRaw) ? pRaw.toLowerCase() : '';
  let nama = String(c.env.APP_NAME || 'MyKlinik');
  try {
    const tetapan = await getTetapan(c.env);
    if (tetapan?.nama_klinik) nama = String(tetapan.nama_klinik);
  } catch {
    // kekal guna APP_NAME kalau pangkalan data tak dapat dicapai
  }
  const m = {
    id: admin ? '/admin' : '/',
    name: admin ? nama + ' Admin' : nama,
    short_name: admin ? 'Admin Klinik' : nama.length > 12 ? nama.slice(0, 12) : nama,
    description: admin ? 'Panel admin ' + nama : 'Giliran digital ' + nama,
    // App pesakit dipasang daripada pautan peribadi (?p=<token>) terus dibuka
    // pada /p/<token> — skrin giliran/tiket pesakit itu sendiri. Token disahkan
    // oleh laluan /p/:token; di sini hanya bentuknya disemak.
    start_url: admin ? '/admin' : pautPeribadi ? '/p/' + pautPeribadi : '/',
    scope: admin ? '/admin' : '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#063D2E',
    theme_color: '#063D2E',
    lang: 'ms',
    icons: [
      { src: '/ikon/192.png?v=2', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/ikon/512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/ikon/maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', ...(pautPeribadi ? { 'Cache-Control': 'private, no-store' } : {}) } });
}
app.get('/manifest.webmanifest', (c) => manifes(c, false));
app.get('/manifest-admin.webmanifest', (c) => manifes(c, true));

app.get('/', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="muted">${escapeHtml(tetapan.alamat)}</p>
    <div class="card card-gold" style="display:flex;flex-direction:column;gap:10px;">
      <a class="btn" href="/giliran" style="margin:0;">${t(lang, 'Ambil Nombor Giliran')}</a>
      <a class="btn btn-secondary" href="/paparan" style="margin:0;">${t(lang, 'Paparan Giliran (Skrin TV)')}</a>
      <a class="btn btn-secondary" href="/admin/login" style="margin:0;">Admin</a>
    </div>
  `;
  return c.html(page({ title: t(lang, 'Utama'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, '/') }));
});

// Tukar bahasa (BM/English) — simpan pilihan dalam cookie "bahasa" (bukan
// HttpOnly — tak perlu sulit, dan biar mudah disemak oleh JS kalau perlu
// nanti) & redirect balik ke page yang sama (parameter "balik").
app.get('/bahasa/:kod', async (c) => {
  const kod = c.req.param('kod') === 'en' ? 'en' : 'bm';
  const balikRaw = c.req.query('balik') || '/';
  // Keselamatan ringkas — hanya benarkan redirect dalaman (laluan bermula
  // dengan "/", bukan URL luar) supaya ini tak boleh disalahguna jadi
  // "open redirect" oleh pautan jahat.
  const balik = balikRaw.startsWith('/') ? balikRaw : '/';
  c.header('Set-Cookie', `bahasa=${kod}; Path=/; Max-Age=${365 * 86400}; Secure; SameSite=Lax`);
  return c.redirect(balik);
});

app.route('/', notifRoute);
app.route('/', giliranRoute);
app.route('/', paparanRoute);
app.route('/', hadirRoute);
app.route('/', percubaanRoute);
app.route('/', adminRoute);
app.route('/', pembekalRoute);

app.notFound((c) => c.text(t(getLang(c), 'Halaman tidak dijumpai'), 404));

export default app;
