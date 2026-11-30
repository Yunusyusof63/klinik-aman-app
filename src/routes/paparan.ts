import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page } from '../layout';

export const paparanRoute = new Hono<{ Bindings: Env }>();

paparanRoute.get('/paparan', async (c) => {
  const tetapan = await getTetapan(c.env);
  const db = sql(c.env);
  const dipanggil = await db`SELECT no_giliran, nama FROM pesakit_giliran WHERE status = 'dipanggil' AND dicipta_pada::date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
  const menunggu = await db`SELECT COUNT(*)::int AS n FROM pesakit_giliran WHERE status = 'menunggu' AND dicipta_pada::date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date`;
  const nomborSemasa = dipanggil.length ? (dipanggil[0].no_giliran as number) : '-';

  const body = `
    <h1 style="text-align:center;">${tetapan.nama_klinik}</h1>
    <div class="card" style="text-align:center;">
      <p class="muted">Nombor Sedang Dilayan</p>
      <div class="queue-number" style="font-size:6rem;">${nomborSemasa}</div>
      <p class="muted">${(menunggu[0].n as number)} orang lagi dalam senarai menunggu</p>
    </div>
  `;
  return c.html(page({ title: 'Paparan Giliran', appName: tetapan.nama_klinik, body, refresh: 8 }));
});
