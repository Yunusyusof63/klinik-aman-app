import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { ocrMyKad } from '../ocr';

export const giliranRoute = new Hono<{ Bindings: Env }>();

const ocrScript = `
<script>
async function scanIc(sisi, inputId, statusId) {
  const input = document.getElementById(inputId);
  const status = document.getElementById(statusId);
  const file = input.files[0];
  if (!file) return;
  status.textContent = 'Sedang mengimbas IC...';
  try {
    const fd = new FormData();
    fd.append('gambar', file);
    fd.append('sisi', sisi);
    const res = await fetch('/giliran/ocr-ic', { method: 'POST', body: fd });
    const data = await res.json();
    let isi = false;
    if (data.nama) { document.getElementById('nama').value = data.nama; isi = true; }
    if (data.no_kp) { document.getElementById('no_kp').value = data.no_kp; isi = true; }
    if (data.alamat) { document.getElementById('alamat').value = data.alamat; isi = true; }
    if (isi) {
      status.textContent = 'Imbasan selesai. Sila semak & betulkan jika perlu.';
    } else {
      status.textContent = 'Tiada maklumat dikesan. Sila isi manual. [' + (data._debug || data.detail || data.error || 'tiada respons') + ']';
    }
  } catch (e) {
    status.textContent = 'Imbasan gagal, sila isi secara manual.';
  }
}
</script>`;

giliranRoute.get('/giliran', async (c) => {
  const tetapan = await getTetapan(c.env);
  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="muted">${escapeHtml(tetapan.alamat)}</p>
    <div class="card">
      <h2>Pendaftaran Pantas — Scan IC</h2>
      <p class="muted">Snap gambar MyKad (depan) untuk auto isi nama, no. K/P &amp; alamat. Boleh skip dan isi manual.</p>
      <label>Gambar MyKad (Depan — nama, no. K/P &amp; alamat)</label>
      <input id="ic_depan" type="file" accept="image/*" capture="environment" onchange="scanIc('depan','ic_depan','status_depan')" />
      <p id="status_depan" class="muted"></p>
    </div>
    <div class="card">
      <h2>Ambil Nombor Giliran</h2>
      <form method="post" action="/giliran">
        <label>Nama Penuh</label>
        <input id="nama" name="nama" required />
        <label>No. Kad Pengenalan</label>
        <input id="no_kp" name="no_kp" />
        <label>Alamat</label>
        <textarea id="alamat" name="alamat" rows="2"></textarea>
        <label>No. Telefon</label>
        <input name="no_telefon" type="tel" required />
        <button type="submit">Dapatkan Nombor Giliran</button>
      </form>
      <p class="muted top-link" style="margin-top:14px;"><a href="/paparan">Lihat giliran semasa</a></p>
    </div>
    ${ocrScript}
  `;
  return c.html(page({ title: 'Ambil Giliran', appName: tetapan.nama_klinik, body }));
});

giliranRoute.post('/giliran/ocr-ic', async (c) => {
  const form = await c.req.formData();
  const file = form.get('gambar') as unknown as File | null;
  const sisi = String(form.get('sisi') || 'depan') as 'depan' | 'belakang';
  if (!file) {
    return c.json({}, 400);
  }
  try {
    const buf = await file.arrayBuffer();
    const mimeType = file.type || 'image/jpeg';
    const data = await ocrMyKad(c.env, buf, mimeType, sisi);
    return c.json(data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: 'ocr_failed', detail: msg.slice(0, 300) }, 500);
  }
});

giliranRoute.post('/giliran', async (c) => {
  const tetapan = await getTetapan(c.env);
  const form = await c.req.formData();
  const nama = String(form.get('nama') || '').trim();
  const no_kp = String(form.get('no_kp') || '').trim();
  const alamat = String(form.get('alamat') || '').trim();
  const no_telefon = String(form.get('no_telefon') || '').trim();
  if (!nama || !no_telefon) {
    return c.redirect('/giliran');
  }
  const db = sql(c.env);
  // Guna kaunter atomik (bukan COUNT(*) biasa) supaya dua pesakit yang daftar
  // serentak (cth. dalam saat yang sama) tak boleh dapat no. giliran yang sama.
  const kaunterRows = await db`
    INSERT INTO giliran_kaunter (tarikh, seterusnya)
    VALUES ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 1)
    ON CONFLICT (tarikh) DO UPDATE SET seterusnya = giliran_kaunter.seterusnya + 1
    RETURNING seterusnya
  `;
  const noGiliran = kaunterRows[0].seterusnya as number;
  const inserted = await db`INSERT INTO pesakit_giliran (no_giliran, nama, no_telefon, no_kp, alamat) VALUES (${noGiliran}, ${nama}, ${no_telefon}, ${no_kp}, ${alamat}) RETURNING id`;
  const id = inserted[0].id;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <div class="card" style="text-align:center;">
      <p class="muted">Nombor giliran anda</p>
      <div class="queue-number">${noGiliran}</div>
      <p>Terima kasih, <b>${escapeHtml(nama)}</b>. Sila tunggu nombor anda dipanggil.</p>
      <a class="btn" href="/giliran/status/${id}">Semak Status Giliran</a><br/>
      <a class="btn btn-secondary" href="/paparan" style="margin-top:8px;">Lihat Paparan Giliran</a>
    </div>
  `;
  return c.html(page({ title: 'Nombor Giliran', appName: tetapan.nama_klinik, body }));
});

giliranRoute.get('/giliran/status/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const id = c.req.param('id');
  const db = sql(c.env);
  const rows = await db`SELECT no_giliran, nama, status FROM pesakit_giliran WHERE id = ${id}`;
  if (rows.length === 0) {
    return c.html(page({ title: 'Tidak Dijumpai', appName: tetapan.nama_klinik, body: '<p>Rekod tidak dijumpai.</p>' }));
  }
  const r = rows[0] as any;
  const current = await db`SELECT no_giliran FROM pesakit_giliran WHERE status = 'dipanggil' AND dicipta_pada::date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
  const sedangDilayan = current.length ? (current[0].no_giliran as number) : 0;
  const baki = Math.max(0, r.no_giliran - sedangDilayan);
  const statusLabel: Record<string, string> = { menunggu: 'Menunggu', dipanggil: 'Sedang Dilayan', selesai: 'Selesai' };

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <div class="card" style="text-align:center;">
      <p class="muted">Nombor giliran anda</p>
      <div class="queue-number">${r.no_giliran}</div>
      <p><span class="badge badge-${r.status}">${statusLabel[r.status] || r.status}</span></p>
      ${r.status === 'menunggu' ? `<p class="muted">Sedang dilayan: <b>${sedangDilayan || '-'}</b> &middot; Anggaran baki: <b>${baki}</b> orang sebelum anda</p>` : ''}
    </div>
    <meta http-equiv="refresh" content="15" />
  `;
  return c.html(page({ title: 'Status Giliran', appName: tetapan.nama_klinik, body, refresh: 15 }));
});
