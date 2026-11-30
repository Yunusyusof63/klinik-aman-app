import { Hono } from 'hono';
import type { Env } from './db';
import { getTetapan } from './db';
import { page } from './layout';
import { giliranRoute } from './routes/giliran';
import { paparanRoute } from './routes/paparan';
import { adminRoute } from './routes/admin';

const app = new Hono<{ Bindings: Env }>();

app.get('/', async (c) => {
  const tetapan = await getTetapan(c.env);
  const body = `
    <h1>${tetapan.nama_klinik}</h1>
    <p class="muted">${tetapan.alamat}</p>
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

app.notFound((c) => c.text('Halaman tidak dijumpai', 404));

export default app;
