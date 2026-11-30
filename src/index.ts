import { Hono } from 'hono';
import type { Env } from './db';
import { getTetapan } from './db';
import { page, escapeHtml } from './layout';
import { giliranRoute } from './routes/giliran';
import { paparanRoute } from './routes/paparan';
import { adminRoute } from './routes/admin';
import { pembekalRoute } from './routes/pembekal';

const app = new Hono<{ Bindings: Env }>();

// Aplikasi ini 100% dinamik (data giliran berubah setiap saat), jadi pastikan
// Cloudflare/browser TIDAK cache mana-mana respons. Tanpa ini, zon Cloudflare
// (yang mungkin ada peraturan cache sedia ada untuk domain bookmyride.com.mx)
// boleh simpan salinan lama /paparan dan /paparan/status, menyebabkan papan
// paparan nampak "beku" walaupun kod & data di server dah terkini.
app.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
});

app.get('/', async (c) => {
  const tetapan = await getTetapan(c.env);
  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="muted">${escapeHtml(tetapan.alamat)}</p>
    <div class="card">
      <a class="btn" href="/giliran">Ambil Nombor Giliran</a><br/>
      <a class="btn btn-secondary" href="/paparan" style="margin-top:8px;">Paparan Giliran (Skrin TV)</a><br/>
      <a class="btn btn-secondary" href="/admin/login" style="margin-top:8px;">Admin</a>
    </div>
  `;
  return c.html(page({ title: 'Utama', appName: tetapan.nama_klinik, body }));
});

app.route('/', giliranRoute);
app.route('/', paparanRoute);
app.route('/', adminRoute);
app.route('/', pembekalRoute);

app.notFound((c) => c.text('Halaman tidak dijumpai', 404));

export default app;
