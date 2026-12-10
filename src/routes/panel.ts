import type { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { getLang, t, butangTukarBahasa } from '../i18n';
import { binaCsv, tarikhFail } from '../sandaran';

// Pesakit panel / syarikat: bil dihantar kepada syarikat (bukan dibayar pesakit),
// dengan no. surat jaminan dan penyata bulanan untuk tuntutan. Pengurusan panel dan
// penyata untuk akaun utama sahaja; memilih panel semasa bayaran terbuka kepada semua staf.

export type PanelPilihan = { id: number; nama: string };

// Panel aktif untuk senarai pilihan pada borang bayaran. Jika jadual belum wujud atau
// ralat, kembalikan senarai kosong (borang bayaran kekal seperti biasa).
export async function muatPanelAktif(db: any): Promise<PanelPilihan[]> {
  try {
    const r = (await db`SELECT id, nama FROM panel_syarikat WHERE aktif = true ORDER BY nama`) as any[];
    return r.map((x) => ({ id: Number(x.id), nama: String(x.nama) }));
  } catch {
    return [];
  }
}

// Sahkan panel_id daripada borang: mesti nombor bulat positif dan panel aktif.
export async function sahkanPanel(db: any, mentah: unknown): Promise<number | null> {
  const s = String(mentah ?? '').trim();
  if (!/^\d{1,9}$/.test(s)) return null;
  const id = parseInt(s, 10);
  if (id < 1) return null;
  try {
    const r = (await db`SELECT id FROM panel_syarikat WHERE id = ${id} AND aktif = true`) as any[];
    return r.length ? id : null;
  } catch {
    return null;
  }
}

export function bacaBulan(mentah: unknown, lalai: string): string {
  const s = String(mentah ?? '');
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : lalai;
}

export const bulanSemasaMy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
const rm = (n: unknown) => 'RM ' + Number(n || 0).toFixed(2);

const SQL_BIL = (db: any, panelId: number, bulan: string) => db`
  SELECT b.id, b.no_resit, b.jumlah_rm, b.no_jaminan, b.panel_dibayar_pada IS NOT NULL AS dibayar,
         to_char(b.dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur', 'DD/MM/YYYY') AS tarikh_t,
         to_char(b.panel_dibayar_pada AT TIME ZONE 'Asia/Kuala_Lumpur', 'DD/MM/YYYY') AS dibayar_t,
         COALESCE(g.nama, '') AS nama_pesakit
  FROM bayaran b LEFT JOIN pesakit_giliran g ON g.id = b.giliran_id
  WHERE b.panel_id = ${panelId} AND to_char(b.dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYY-MM') = ${bulan}
  ORDER BY b.dicipta_pada, b.id`;

export function pasangRoutePanel(route: Hono<{ Bindings: Env }>, requireOwner: any) {
  route.use('/admin/panel', requireOwner);
  route.use('/admin/panel/*', requireOwner);

  route.get('/admin/panel', async (c) => {
    const lang = getLang(c);
    const db = sql(c.env);
    const tetapan = await getTetapan(c.env);
    const bulan = bulanSemasaMy();
    const senarai = (await db`
      SELECT p.id, p.nama, p.nota, p.aktif,
             COUNT(b.id)::int AS jumlah_bil,
             COUNT(b.id) FILTER (WHERE b.panel_dibayar_pada IS NULL)::int AS belum_n,
             COALESCE(SUM(b.jumlah_rm) FILTER (WHERE b.panel_dibayar_pada IS NULL), 0) AS belum_rm
      FROM panel_syarikat p LEFT JOIN bayaran b ON b.panel_id = p.id
      GROUP BY p.id ORDER BY p.aktif DESC, p.nama`) as any[];
    const baris = senarai.length
      ? senarai.map((p) => {
          const id = Number(p.id);
          const aktif = p.aktif === true;
          return `<div class="row" style="align-items:flex-start;flex-wrap:wrap;">
            <div style="min-width:0;flex:1;">
              <b>${escapeHtml(String(p.nama))}</b>${aktif ? '' : ` <span class="muted">(${t(lang, 'tidak aktif')})</span>`}<br/>
              ${p.nota ? `<span class="muted">${escapeHtml(String(p.nota))}</span><br/>` : ''}
              <span class="muted">${t(lang, 'Belum dibayar panel: ')}<b>${rm(p.belum_rm)}</b> (${Number(p.belum_n)} ${t(lang, 'bil')})</span>
            </div>
            <div class="actions" style="margin-top:6px;">
              <a class="btn btn-secondary" style="margin:0;" href="/admin/panel/${id}?bulan=${bulan}">${t(lang, 'Penyata')}</a>
              <form method="post" action="/admin/panel/${id}/${aktif ? 'nyahaktif' : 'aktifkan'}" style="margin:0;"><button class="btn-secondary" type="submit" style="margin:0;">${aktif ? t(lang, 'Nyahaktif') : t(lang, 'Aktifkan')}</button></form>
              ${Number(p.jumlah_bil) === 0 ? `<form method="post" action="/admin/panel/${id}/padam" style="margin:0;" onsubmit="return confirm('${t(lang, 'Padam panel ini?')}')"><button class="btn-danger" type="submit" style="margin:0;">${t(lang, 'Padam')}</button></form>` : ''}
            </div>
          </div>`;
        }).join('')
      : `<p class="muted">${t(lang, 'Belum ada panel. Tambah syarikat panel di bawah.')}</p>`;
    const body = `
      <h1>${t(lang, 'Panel / Syarikat')}</h1>
      <div class="card">
        <p class="muted" style="margin-top:0;">${t(lang, 'Pesakit panel: bil dihantar kepada syarikat. Pilih panel pada skrin Bayaran, kemudian lihat penyata bulanan di sini.')}</p>
        ${baris}
      </div>
      <div class="card">
        <h2 style="margin-top:0;">${t(lang, 'Tambah Panel')}</h2>
        <form method="post" action="/admin/panel">
          <label>${t(lang, 'Nama syarikat panel')}</label>
          <input name="nama" maxlength="80" required autocomplete="off" />
          <label>${t(lang, 'Nota (pilihan)')}</label>
          <input name="nota" maxlength="200" autocomplete="off" />
          <button type="submit">${t(lang, 'Tambah')}</button>
        </form>
      </div>
      <p class="top-link" style="text-align:center;"><a href="/admin">${t(lang, 'Kembali ke Admin')}</a></p>
    `;
    return c.html(page({ title: t(lang, 'Panel / Syarikat'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  });

  route.post('/admin/panel', async (c) => {
    const db = sql(c.env);
    const form = await c.req.formData();
    const nama = String(form.get('nama') || '').trim().slice(0, 80);
    const nota = String(form.get('nota') || '').trim().slice(0, 200);
    if (nama) await db`INSERT INTO panel_syarikat (nama, nota) VALUES (${nama}, ${nota}) ON CONFLICT DO NOTHING`;
    return c.redirect('/admin/panel');
  });

  const idPanel = (c: any) => { const s = String(c.req.param('id') || ''); return /^\d{1,9}$/.test(s) ? parseInt(s, 10) : 0; };

  route.post('/admin/panel/:id/nyahaktif', async (c) => {
    const id = idPanel(c); if (id) await sql(c.env)`UPDATE panel_syarikat SET aktif = false WHERE id = ${id}`;
    return c.redirect('/admin/panel');
  });
  route.post('/admin/panel/:id/aktifkan', async (c) => {
    const id = idPanel(c); if (id) await sql(c.env)`UPDATE panel_syarikat SET aktif = true WHERE id = ${id}`;
    return c.redirect('/admin/panel');
  });
  // Panel yang sudah ada bil tidak boleh dipadam (rekod kewangan) — nyahaktifkan sahaja.
  route.post('/admin/panel/:id/padam', async (c) => {
    const id = idPanel(c);
    if (id) await sql(c.env)`DELETE FROM panel_syarikat WHERE id = ${id} AND NOT EXISTS (SELECT 1 FROM bayaran WHERE panel_id = ${id})`;
    return c.redirect('/admin/panel');
  });

  route.get('/admin/panel/:id/csv', async (c) => {
    const id = idPanel(c);
    const db = sql(c.env);
    const bulan = bacaBulan(c.req.query('bulan'), bulanSemasaMy());
    const p = id ? ((await db`SELECT nama FROM panel_syarikat WHERE id = ${id}`) as any[])[0] : null;
    if (!p) return c.text('Panel tidak dijumpai', 404);
    const bil = (await SQL_BIL(db, id, bulan)) as any[];
    const lajur = ['no_resit', 'tarikh', 'nama_pesakit', 'no_jaminan', 'jumlah_rm', 'status'];
    const isi = binaCsv(lajur, bil.map((b) => ({ no_resit: b.no_resit, tarikh: b.tarikh_t, nama_pesakit: b.nama_pesakit, no_jaminan: b.no_jaminan || '', jumlah_rm: Number(b.jumlah_rm).toFixed(2), status: b.dibayar ? 'dibayar ' + (b.dibayar_t || '') : 'belum dibayar' })));
    return new Response(isi, { headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="panel-${id}-${bulan}-${tarikhFail()}.csv"`,
      'Cache-Control': 'no-store',
    } });
  });

  route.get('/admin/panel/:id', async (c) => {
    const lang = getLang(c);
    const db = sql(c.env);
    const tetapan = await getTetapan(c.env);
    const id = idPanel(c);
    const p = id ? ((await db`SELECT id, nama, nota FROM panel_syarikat WHERE id = ${id}`) as any[])[0] : null;
    if (!p) return c.html(page({ title: t(lang, 'Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Panel tidak dijumpai.')}</p><p class="top-link" style="text-align:center;"><a href="/admin/panel">${t(lang, 'Kembali')}</a></p>`, lang }), 404);
    const bulan = bacaBulan(c.req.query('bulan'), bulanSemasaMy());
    const bil = (await SQL_BIL(db, id, bulan)) as any[];
    const jumlah = bil.reduce((a, b) => a + Number(b.jumlah_rm), 0);
    const belum = bil.filter((b) => !b.dibayar).reduce((a, b) => a + Number(b.jumlah_rm), 0);
    const baris = bil.length
      ? bil.map((b) => `<div class="row" style="align-items:flex-start;">
          <div style="min-width:0;flex:1;"><b>${escapeHtml(String(b.no_resit))}</b> · ${escapeHtml(String(b.tarikh_t))}<br/>
            <span>${escapeHtml(String(b.nama_pesakit))}</span>${b.no_jaminan ? `<br/><span class="muted">${t(lang, 'No. jaminan: ')}${escapeHtml(String(b.no_jaminan))}</span>` : ''}</div>
          <div style="text-align:right;"><b>${rm(b.jumlah_rm)}</b><br/>
            ${b.dibayar
              ? `<span class="muted">${t(lang, 'Dibayar ')}${escapeHtml(String(b.dibayar_t || ''))}</span><form method="post" action="/admin/panel/bil/${Number(b.id)}/belum" style="margin:2px 0 0;"><input type="hidden" name="balik" value="${id}|${bulan}"/><button class="btn-secondary" type="submit" style="margin:0;padding:4px 10px;font-size:.8rem;">${t(lang, 'Batal dibayar')}</button></form>`
              : `<form method="post" action="/admin/panel/bil/${Number(b.id)}/bayar" style="margin:2px 0 0;"><input type="hidden" name="balik" value="${id}|${bulan}"/><button type="submit" style="margin:0;padding:4px 10px;font-size:.8rem;">${t(lang, 'Tandakan dibayar')}</button></form>`}
          </div></div>`).join('')
      : `<p class="muted">${t(lang, 'Tiada bil panel pada bulan ini.')}</p>`;
    const body = `
      <h1>${escapeHtml(String(p.nama))}</h1>
      <div class="card">
        <form method="get" action="/admin/panel/${id}" style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;">
          <div style="flex:1;min-width:150px;"><label style="margin-top:0;">${t(lang, 'Bulan')}</label><input type="month" name="bulan" value="${bulan}" /></div>
          <button type="submit" style="margin:0;">${t(lang, 'Papar')}</button>
        </form>
      </div>
      <div class="card">
        <h2 style="margin-top:0;">${t(lang, 'Penyata Tuntutan')} — ${bulan}</h2>
        ${baris}
        <div class="row"><span>${t(lang, 'Jumlah bil')}</span><b>${rm(jumlah)}</b></div>
        <div class="row"><span>${t(lang, 'Belum dibayar panel')}</span><b>${rm(belum)}</b></div>
        <div class="actions">
          ${belum > 0 ? `<form method="post" action="/admin/panel/${id}/bayar-semua"><input type="hidden" name="bulan" value="${bulan}"/><button type="submit">${t(lang, 'Tandakan semua dibayar')}</button></form>` : ''}
          <a class="btn btn-secondary" href="/admin/panel/${id}/csv?bulan=${bulan}">${t(lang, 'Muat turun CSV')}</a>
          <button class="btn-secondary" type="button" onclick="window.print()">${t(lang, 'Cetak')}</button>
        </div>
      </div>
      <p class="top-link" style="text-align:center;"><a href="/admin/panel">${t(lang, 'Kembali')}</a></p>
    `;
    return c.html(page({ title: t(lang, 'Penyata Tuntutan'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  });

  // Tandakan satu bil dibayar / batal. Hanya bil yang benar-benar bil panel.
  const balikPenyata = (form: FormData) => {
    const m = String(form.get('balik') || '').match(/^(\d{1,9})\|(\d{4}-(?:0[1-9]|1[0-2]))$/);
    return m ? `/admin/panel/${m[1]}?bulan=${m[2]}` : '/admin/panel';
  };
  route.post('/admin/panel/bil/:bid/bayar', async (c) => {
    const form = await c.req.formData();
    const bid = String(c.req.param('bid') || '');
    if (/^\d{1,9}$/.test(bid)) await sql(c.env)`UPDATE bayaran SET panel_dibayar_pada = now() WHERE id = ${parseInt(bid, 10)} AND panel_id IS NOT NULL AND panel_dibayar_pada IS NULL`;
    return c.redirect(balikPenyata(form));
  });
  route.post('/admin/panel/bil/:bid/belum', async (c) => {
    const form = await c.req.formData();
    const bid = String(c.req.param('bid') || '');
    if (/^\d{1,9}$/.test(bid)) await sql(c.env)`UPDATE bayaran SET panel_dibayar_pada = NULL WHERE id = ${parseInt(bid, 10)} AND panel_id IS NOT NULL`;
    return c.redirect(balikPenyata(form));
  });
  route.post('/admin/panel/:id/bayar-semua', async (c) => {
    const form = await c.req.formData();
    const id = idPanel(c);
    const bulan = bacaBulan(form.get('bulan'), bulanSemasaMy());
    if (id) await sql(c.env)`UPDATE bayaran SET panel_dibayar_pada = now() WHERE panel_id = ${id} AND panel_dibayar_pada IS NULL AND to_char(dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYY-MM') = ${bulan}`;
    return c.redirect(`/admin/panel/${id}?bulan=${bulan}`);
  });
}
