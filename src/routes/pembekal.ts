import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { ocrResitPembekal } from '../ocr';
import { getLang, t, butangTukarBahasa, type Lang } from '../i18n';

export const pembekalRoute = new Hono<{ Bindings: Env }>();

// Portal awam (tiada login) untuk pembekal imbas resit/invois penghantaran
// barang. Setiap pembekal ada token sendiri (unik, dijana semasa didaftar
// di /admin/supplier) supaya satu pembekal tak boleh nampak/ubah hantaran
// pembekal lain.
async function cariPembekal(env: Env, token: string) {
  const db = sql(env);
  const rows = await db`SELECT id, nama_syarikat FROM supplier WHERE token = ${token}`;
  return rows[0] as { id: number; nama_syarikat: string } | undefined;
}

function skripResit(lang: Lang): string {
  return `
<script>
  var items = [];
  var lblTiadaItem = ${JSON.stringify(t(lang, 'Tiada item lagi. Imbas resit di atas, atau tekan "+ Tambah Item Manual".'))};
  function escAttr(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'); }
  function renderItems() {
    var html = items.map(function (it, i) {
      return '<div class="card" style="margin-bottom:8px;padding:14px;">' +
        '<label>${t(lang, 'Nama Barang')}</label>' +
        '<input value="' + escAttr(it.nama) + '" oninput="items[' + i + '].nama=this.value" />' +
        '<label>${t(lang, 'Kuantiti')}</label>' +
        '<input type="number" min="0" value="' + it.kuantiti + '" oninput="items[' + i + '].kuantiti=parseInt(this.value||0,10)" />' +
        '<label>${t(lang, 'Unit')}</label>' +
        '<input value="' + escAttr(it.unit) + '" oninput="items[' + i + '].unit=this.value" />' +
        '<label>${t(lang, 'Harga Baris Ini (RM, pilihan)')}</label>' +
        '<input type="number" step="0.01" min="0" value="' + (it.harga_rm == null ? '' : it.harga_rm) + '" oninput="items[' + i + '].harga_rm=this.value?parseFloat(this.value):null" />' +
        '<button type="button" class="btn-secondary" style="margin-top:10px;" onclick="buangItem(' + i + ')">${t(lang, 'Buang Item Ini')}</button>' +
      '</div>';
    }).join('') || '<p class="muted">' + lblTiadaItem + '</p>';
    document.getElementById('senarai-item').innerHTML = html;
  }
  function tambahItem() { items.push({ nama: '', kuantiti: 1, unit: ${JSON.stringify(t(lang, 'biji'))}, harga_rm: null }); renderItems(); }
  function buangItem(i) { items.splice(i, 1); renderItems(); }

  async function scanResit() {
    var input = document.getElementById('gambar-resit');
    var status = document.getElementById('status-imbas');
    var file = input.files[0];
    if (!file) return;
    status.textContent = ${JSON.stringify(t(lang, 'Sedang mengimbas resit...'))};
    try {
      var fd = new FormData();
      fd.append('gambar', file);
      var res = await fetch(window.location.pathname + '/ocr', { method: 'POST', body: fd });
      var data = await res.json();
      if (data.items && data.items.length) {
        items = data.items;
        renderItems();
        if (data.jumlah_rm != null) document.getElementById('jumlah-rm').value = data.jumlah_rm;
        status.textContent = '✅ ' + items.length + ${JSON.stringify(t(lang, ' item dikesan. Sila semak & betulkan jika perlu sebelum hantar.'))};
      } else {
        status.textContent = '⚠️ ' + ${JSON.stringify(t(lang, 'Tiada item dikesan pada resit ini. Sila tambah item secara manual. ['))} + (data._debug || data.error || 'tiada respons') + ']';
      }
    } catch (e) {
      status.textContent = ${JSON.stringify(t(lang, 'Imbasan gagal. Sila tambah item secara manual.'))};
    }
  }

  function sediaHantar() {
    document.getElementById('items-json').value = JSON.stringify(items);
    if (items.length === 0) {
      alert(${JSON.stringify(t(lang, 'Sila imbas resit atau tambah sekurang-kurangnya satu item sebelum hantar.'))});
      return false;
    }
    return true;
  }
</script>
`;
}

pembekalRoute.get('/pembekal/:token', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const token = c.req.param('token');
  const pembekal = await cariPembekal(c.env, token);
  if (!pembekal) {
    return c.html(page({ title: t(lang, 'Pautan Tidak Sah'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Pautan tidak sah. Sila hubungi klinik untuk pautan yang betul.')}</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="muted" style="text-align:center;">${t(lang, 'Portal Pembekal')} — <b>${escapeHtml(pembekal.nama_syarikat)}</b></p>
    <div class="card">
      <h2>${t(lang, 'Imbas Resit / Invois')}</h2>
      <p class="muted">${t(lang, 'Ambil gambar resit penghantaran barang. Sistem akan cuba kesan senarai item secara automatik — sila semak & betulkan sebelum hantar.')}</p>
      <input id="gambar-resit" name="gambar_resit" type="file" accept="image/*" capture="environment" form="borang-hantar" onchange="scanResit()" />
      <p class="muted" id="status-imbas"></p>
    </div>
    <div class="card">
      <h2>${t(lang, 'Senarai Item')}</h2>
      <div id="senarai-item"><p class="muted">${t(lang, 'Tiada item lagi. Imbas resit di atas, atau tekan "+ Tambah Item Manual".')}</p></div>
      <button type="button" class="btn-secondary" onclick="tambahItem()">${t(lang, '+ Tambah Item Manual')}</button>
    </div>
    <form id="borang-hantar" method="post" action="/pembekal/${token}/hantar" enctype="multipart/form-data" onsubmit="return sediaHantar();">
      <div class="card">
        <label>${t(lang, 'Jumlah Keseluruhan Resit (RM, pilihan)')}</label>
        <input id="jumlah-rm" name="jumlah_rm" type="number" step="0.01" min="0" />
        <label>${t(lang, 'Nota (pilihan)')}</label>
        <input name="nota" placeholder="${t(lang, 'cth. no. invois, nama penghantar')}" />
        <input type="hidden" id="items-json" name="items_json" value="" />
        <button type="submit">${t(lang, 'Hantar untuk Pengesahan Klinik')}</button>
      </div>
    </form>
    ${skripResit(lang)}
  `;
  return c.html(page({ title: t(lang, 'Portal Pembekal'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

pembekalRoute.post('/pembekal/:token/ocr', async (c) => {
  const token = c.req.param('token');
  const pembekal = await cariPembekal(c.env, token);
  if (!pembekal) return c.json({ error: 'Pautan tidak sah' }, 404);
  const form = await c.req.formData();
  const fail = form.get('gambar') as unknown as File | null;
  if (!fail || fail.size === 0) return c.json({ error: 'Tiada gambar' }, 400);
  try {
    const buf = await fail.arrayBuffer();
    const data = await ocrResitPembekal(c.env, buf, fail.type || 'image/jpeg');
    return c.json(data);
  } catch (e: any) {
    return c.json({ items: [], jumlah_rm: null, error: String(e?.message || e) }, 500);
  }
});

pembekalRoute.post('/pembekal/:token/hantar', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const token = c.req.param('token');
  const pembekal = await cariPembekal(c.env, token);
  if (!pembekal) {
    return c.html(page({ title: t(lang, 'Pautan Tidak Sah'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Pautan tidak sah.')}</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const db = sql(c.env);
  const form = await c.req.formData();
  const itemsJsonMentah = String(form.get('items_json') || '[]');
  const jumlahRmRaw = String(form.get('jumlah_rm') || '').trim();
  const jumlahRm = jumlahRmRaw ? parseFloat(jumlahRmRaw) : null;
  const nota = String(form.get('nota') || '').trim();

  let items: any[] = [];
  try {
    const parsed = JSON.parse(itemsJsonMentah);
    if (Array.isArray(parsed)) items = parsed;
  } catch (e) {
    items = [];
  }
  if (items.length === 0) {
    return c.html(page({
      title: t(lang, 'Ralat'),
      appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url,
      body: `<p style="text-align:center;">${t(lang, 'Tiada item dihantar. Sila kembali dan tambah sekurang-kurangnya satu item.')}</p><p class="top-link" style="text-align:center;"><a href="/pembekal/${token}">${t(lang, 'Kembali')}</a></p>`,
      lang,
      langToggleHtml: butangTukarBahasa(lang, c.req.path),
    }));
  }

  // Resit gambar disimpan terus sebagai data URL (base64) dalam DB — ikut
  // corak sedia ada (QR bayaran) sebab tiada R2/storage fail disediakan.
  let gambarResit: string | null = null;
  const failResit = form.get('gambar_resit') as unknown as File | null;
  if (failResit && failResit.size > 0) {
    const buf = await failResit.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binari = '';
    const saizCebisan = 8192;
    for (let i = 0; i < bytes.length; i += saizCebisan) {
      binari += String.fromCharCode(...bytes.subarray(i, i + saizCebisan));
    }
    gambarResit = `data:${failResit.type || 'image/jpeg'};base64,${btoa(binari)}`;
  }

  await db`INSERT INTO pembekalan (supplier_id, items_json, jumlah_rm, gambar_resit, nota) VALUES (${pembekal.id}, ${JSON.stringify(items)}, ${jumlahRm}, ${gambarResit}, ${nota})`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <div class="card" style="text-align:center;">
      <p>${t(lang, '✅ Resit berjaya dihantar.')}</p>
      <p class="muted">${t(lang, 'Menunggu pengesahan klinik. Terima kasih, ')}<b>${escapeHtml(pembekal.nama_syarikat)}</b>.</p>
      <a class="btn btn-secondary" href="/pembekal/${token}">${t(lang, 'Hantar Resit Lain')}</a>
    </div>
  `;
  return c.html(page({ title: t(lang, 'Resit Dihantar'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});
