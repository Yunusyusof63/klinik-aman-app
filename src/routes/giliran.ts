import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml, avatarKlinikHtml } from '../layout';
import { ocrMyKad } from '../ocr';
import { pilihTelefonKabur } from '../ickabur';
import { buatResitPdf, buatSijilMcPdf } from '../pdf';
import { TOKEN_MC_SAH } from '../pesanwa';
import { getLang, t, butangTukarBahasa, type Lang } from '../i18n';
import { semakNamaTelefon } from '../telefon';
import { pasangAppHtml } from '../pasangapp';
import { bilikN } from '../bilik';
import { jam12 } from '../hadir';
import { selangPanggilan, anggaranMinit, labelAnggaran } from '../anggaran';

export const giliranRoute = new Hono<{ Bindings: Env }>();

// Pautan resit awam (tiada login) — supaya boleh dikongsi terus ke
// WhatsApp pelanggan selepas admin rekod bayaran.
giliranRoute.get('/resit/:noResit', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const noResit = c.req.param('noResit');
  const rows = await db`
    SELECT b.jumlah_rm, b.kaedah, b.dicipta_pada, g.nama
    FROM bayaran b
    JOIN pesakit_giliran g ON g.id = b.giliran_id
    WHERE b.no_resit = ${noResit}
  `;
  if (rows.length === 0) {
    return c.html(page({ title: t(lang, 'Resit Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Resit tidak dijumpai atau pautan tidak sah.')}</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const r = rows[0] as any;
  const tarikh = new Intl.DateTimeFormat('ms-MY', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(r.dicipta_pada));
  const pdfBytes = await buatResitPdf({ tetapan, noResit, nama: r.nama, jumlahRm: Number(r.jumlah_rm), kaedah: r.kaedah || 'tunai', tarikh });
  return new Response(pdfBytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="resit-${noResit}.pdf"`,
    },
  });
});

// Pautan sijil cuti sakit awam (tiada login) — dikongsi ke WhatsApp pesakit
// bersama resit. Dokumen perubatan, jadi dikenal pasti dengan token rawak
// (UUID) — BUKAN id berjujukan yang boleh diteka.
giliranRoute.get('/sijil/:token', async (c) => {
  const token = c.req.param('token');
  const tidakJumpa = () => new Response('Sijil tidak dijumpai atau pautan tidak sah. / Certificate not found or invalid link.', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
  if (!TOKEN_MC_SAH.test(token)) return tidakJumpa();
  const tetapan = await getTetapan(c.env);
  const db = sql(c.env);
  const rows = await db`
    SELECT id, no_sijil, nama_pesakit, no_kp, tarikh_mula::text AS mula, tarikh_akhir::text AS akhir, bilangan_hari, catatan, nama_doktor, dicipta_pada
    FROM sijil_mc WHERE token = ${token}::uuid`;
  if (rows.length === 0) return tidakJumpa();
  const r = rows[0] as any;
  const fmt = (d: Date) => new Intl.DateTimeFormat('ms-MY', { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }).format(d);
  // No. siri "MC001"; kalau belum ada (rekod terlalu baharu), guna id supaya sentiasa ada nombor.
  const noSijil: string = r.no_sijil || 'MC' + String(r.id).padStart(3, '0');
  const pdfBytes = await buatSijilMcPdf({
    tetapan,
    noSijil,
    namaPesakit: r.nama_pesakit,
    noKp: r.no_kp || '',
    tarikhMula: fmt(new Date(r.mula + 'T00:00:00Z')),
    tarikhAkhir: fmt(new Date(r.akhir + 'T00:00:00Z')),
    bilanganHari: Number(r.bilangan_hari),
    catatan: r.catatan || '',
    namaDoktor: r.nama_doktor || tetapan.nama_doktor,
    tarikhCetak: fmt(new Date(r.dicipta_pada)),
  });
  return new Response(pdfBytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="sijil-cuti-sakit-${noSijil}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    },
  });
});

function ocrScript(lang: Lang): string {
  return `
<script>
async function scanIc(sisi, inputId, statusId) {
  const input = document.getElementById(inputId);
  const status = document.getElementById(statusId);
  const file = input.files[0];
  if (!file) return;
  // PENTING: simpan rujukan fail SEBELUM apa-apa await, dan kosongkan
  // input.value serta-merta — sesetengah WebView Android pernah dikesan
  // simpan/guna semula gambar LAMA kalau input tak direset, menyebabkan
  // scan seterusnya guna gambar sebelum ini (cth. gambar ujian) bukan
  // gambar baru yang disnap.
  input.value = '';
  // Papar thumbnail gambar yang BENAR-BENAR dihantar — supaya staf/pesakit
  // boleh sahkan sendiri ini memang gambar MyKad yang baru disnap.
  var previewId = statusId.replace('status_', 'preview_');
  var previewEl = document.getElementById(previewId);
  if (previewEl) previewEl.src = URL.createObjectURL(file);
  status.textContent = ${JSON.stringify(t(lang, 'Sedang mengimbas IC...'))};
  try {
    const fd = new FormData();
    fd.append('gambar', file);
    fd.append('sisi', sisi);
    const res = await fetch('/giliran/ocr-ic', { method: 'POST', body: fd });
    const data = await res.json();
    // PENTING: kosongkan dulu field yang berkaitan sebelum isi semula. Kalau
    // tak dikosongkan, field yang OCR GAGAL kesan akan kekal dengan nilai LAMA
    // (cth. dari ujian sebelum ini / autofill pelayar) — ini bahaya sebab boleh
    // jadi no. K/P orang lain terlekat pada pesakit yang salah tanpa disedari.
    document.getElementById('nama').value = '';
    document.getElementById('no_kp').value = '';
    document.getElementById('alamat').value = '';
    // No. telefon yang DIISI AUTOMATIK oleh imbasan sebelum ini dikosongkan
    // juga (supaya tak terlekat pada orang lain). Nombor yang ditaip sendiri
    // oleh pesakit tak disentuh.
    const elTel = document.getElementById('no_telefon');
    if (elTel && elTel.dataset.auto === '1') { elTel.value = ''; elTel.dataset.auto = ''; }
    const dikesan = [];
    const tidakDikesan = [];
    const lblNama = ${JSON.stringify(t(lang, 'nama'))};
    const lblNoKp = ${JSON.stringify(t(lang, 'no. K/P'))};
    const lblAlamat = ${JSON.stringify(t(lang, 'alamat'))};
    if (data.nama) { document.getElementById('nama').value = data.nama; dikesan.push(lblNama); } else { tidakDikesan.push(lblNama); }
    if (data.no_kp) { document.getElementById('no_kp').value = data.no_kp; dikesan.push(lblNoKp); } else { tidakDikesan.push(lblNoKp); }
    if (data.alamat) { document.getElementById('alamat').value = data.alamat; dikesan.push(lblAlamat); } else { tidakDikesan.push(lblAlamat); }
    // Pesakit lama: no. telefon diambil daripada lawatan lepas (padanan no. K/P).
    let telAuto = false;
    const telKabur = !!data.telefon_kabur;
    if (data.no_telefon && elTel && !elTel.value) { elTel.value = data.no_telefon; elTel.dataset.auto = '1'; telAuto = true; }
    if (dikesan.length && !tidakDikesan.length) {
      status.textContent = ${JSON.stringify(t(lang, 'Imbasan selesai ('))} + dikesan.join(', ') + ${JSON.stringify(t(lang, '). Sila semak & betulkan jika perlu.'))} + (telAuto ? (telKabur ? ${JSON.stringify(t(lang, ' ⚠️ Imbasan mungkin tersilap baca nama/no. K/P. No. telefon diisi daripada rekod lawatan lepas yang hampir sama — sila semak nama, no. K/P dan telefon.'))} : ${JSON.stringify(t(lang, ' No. telefon diisi automatik daripada lawatan lepas — sila semak.'))}) : '');
    } else if (dikesan.length) {
      status.textContent = '⚠️ ' + ${JSON.stringify(t(lang, 'Hanya '))} + dikesan.join(', ') + ${JSON.stringify(t(lang, ' dikesan. '))} + tidakDikesan.join(', ') + ${JSON.stringify(t(lang, ' TIDAK dikesan — sila isi manual & semak semua field dengan teliti.'))};
    } else {
      status.textContent = ${JSON.stringify(t(lang, 'Tiada maklumat dikesan. Sila isi manual. ['))} + (data._debug || data.detail || data.error || 'tiada respons') + ']';
    }
  } catch (e) {
    status.textContent = ${JSON.stringify(t(lang, 'Imbasan gagal, sila isi secara manual.'))};
  }
}
</script>`;
}

// Notis untuk laman pelanggan bila admin tandakan doktor belum sampai —
// pesakit tetap boleh ambil/lihat no. giliran seperti biasa, cuma
// dimaklumkan awal supaya faham sebab kemungkinan kelewatan.
function banerDoktorTiadaHtml(tetapan: { doktor_hadir: boolean; doktor_tiada_sejak: string | null; doktor_dijangka_tiba: string | null }, lang: Lang): string {
  if (tetapan.doktor_hadir) return '';
  const sejak = tetapan.doktor_tiada_sejak ? jam12(tetapan.doktor_tiada_sejak) : '';
  const sasaranIso = tetapan.doktor_dijangka_tiba || '';
  const lblSebentar = t(lang, 'Doktor dijangka tiba sebentar lagi');
  return `
    <div class="card" style="background:var(--gold-pale);border:none;text-align:center;">
      <b style="color:var(--gold);">⚠️ ${t(lang, 'Doktor belum sampai di klinik')}${sejak ? ` (${t(lang, 'sejak ')}${sejak})` : ''}</b>
      <p class="muted" style="margin:6px 0 0;">${t(lang, 'Mungkin ada sedikit kelewatan sebelum giliran anda dipanggil. Anda tetap boleh ambil/lihat nombor giliran seperti biasa.')}</p>
      ${sasaranIso ? `
      <div class="countdown" id="cdDoktor"><div><b id="cd-doktor-j">0</b><span>${t(lang, 'Jam')}</span></div><div><b id="cd-doktor-m">0</b><span>${t(lang, 'Minit')}</span></div><div><b id="cd-doktor-s">0</b><span>${t(lang, 'Saat')}</span></div></div>
      <p class="muted" style="margin:6px 0 0;">${t(lang, 'Doktor dijangka tiba dalam masa di atas')}</p>
      <script>
      (function () {
        var sasaran = new Date(${JSON.stringify(sasaranIso)}).getTime();
        var kad = document.getElementById('cdDoktor');
        var elJ = document.getElementById('cd-doktor-j');
        var elM = document.getElementById('cd-doktor-m');
        var elS = document.getElementById('cd-doktor-s');
        function kemaskini() {
          var baki = sasaran - Date.now();
          if (baki <= 0) { kad.innerHTML = '<p class="muted" style="margin:0;">' + ${JSON.stringify(lblSebentar)} + '</p>'; return; }
          elJ.textContent = Math.floor(baki / 3600000);
          elM.textContent = Math.floor((baki % 3600000) / 60000);
          elS.textContent = Math.floor((baki % 60000) / 1000);
        }
        kemaskini();
        setInterval(kemaskini, 1000);
      })();
      </script>` : ''}
    </div>
  `;
}

giliranRoute.get('/giliran', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const huruf = (tetapan.nama_klinik || 'K').trim().charAt(0).toUpperCase() || 'K';
  const body = `
    <div class="tiket" style="box-shadow:0 10px 26px rgba(6,61,46,.14);">
      <div class="tiket-header" style="padding:20px 20px 20px;">
        <div class="tiket-klinik-row">
          ${avatarKlinikHtml(tetapan.logo_url, huruf)}
          <div>
            <p class="tiket-klinik-nama">${escapeHtml(tetapan.nama_klinik)}</p>
            <p class="tiket-klinik-alamat">${escapeHtml(tetapan.alamat || t(lang, 'Giliran Digital'))}</p>
          </div>
        </div>
      </div>
    </div>
    ${banerDoktorTiadaHtml(tetapan, lang)}
    <div id="giliran-aktif" class="card" style="display:none;text-align:center;border:2px solid var(--gold);">
      <p style="margin:0 0 8px;font-weight:700;">${t(lang, 'Anda masih ada giliran aktif.')}</p>
      <a id="giliran-aktif-pautan" class="btn" href="#" style="display:block;">${t(lang, 'Buka semula giliran saya')}</a>
    </div>
    <script>
    (function () {
      try {
        var d = JSON.parse(localStorage.getItem('giliranAktif') || 'null');
        if (!d || !d.id || String(parseInt(d.id, 10)) !== String(d.id) || Date.now() - d.t > 12 * 3600 * 1000) { localStorage.removeItem('giliranAktif'); return; }
        fetch('/giliran/status/' + d.id + '/json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
          if (!j || j.status === 'selesai') { localStorage.removeItem('giliranAktif'); return; }
          document.getElementById('giliran-aktif-pautan').href = '/giliran/status/' + d.id;
          document.getElementById('giliran-aktif').style.display = '';
        }).catch(function () {});
      } catch (e) {}
    })();
    </script>
    <p class="muted" style="text-align:center;">${t(lang, 'Dah pernah daftar? Guna ')}<b>${t(lang, 'pautan peribadi')}</b>${t(lang, ' yang diberi masa daftar dulu — tak payah isi borang ini lagi.')}</p>
    <div class="card">
      <h2>${t(lang, 'Pendaftaran Pantas — Scan IC')}</h2>
      <p class="muted">${t(lang, 'Snap gambar MyKad (depan) untuk auto isi nama, no. K/P & alamat. Boleh skip dan isi manual.')} ${t(lang, 'Untuk bacaan tepat: letak MyKad memenuhi bingkai, dekat, cahaya cukup, tak senget dan tak silau.')}</p>
      <label>${t(lang, 'Gambar MyKad (Depan — nama, no. K/P & alamat)')}</label>
      <label for="ic_depan" class="btn" style="display:flex;align-items:center;justify-content:center;gap:8px;">📷 ${t(lang, 'Snap Gambar MyKad')}</label>
      <input id="ic_depan" type="file" accept="image/*" capture="environment" onchange="scanIc('depan','ic_depan','status_depan')" style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;" />
      <p id="status_depan" style="color:var(--danger);font-weight:600;"></p>
      <img id="preview_depan" alt="${t(lang, 'Gambar MyKad yang dihantar')}" style="display:none;max-width:160px;border-radius:8px;margin-top:6px;" onload="this.style.display='block'" />
    </div>
    <div class="card">
      <h2>${t(lang, 'Ambil Nombor Giliran')}</h2>
      <form method="post" action="/giliran">
        <label>${t(lang, 'Nama Penuh')}</label>
        <input id="nama" name="nama" autocomplete="off" required />
        <label>${t(lang, 'No. Kad Pengenalan')}</label>
        <input id="no_kp" name="no_kp" autocomplete="off" />
        <label>${t(lang, 'Alamat')}</label>
        <textarea id="alamat" name="alamat" rows="2" autocomplete="off"></textarea>
        <label>${t(lang, 'No. Telefon')}</label>
        <input id="no_telefon" name="no_telefon" type="tel" inputmode="tel" placeholder="012-3456789" autocomplete="off" required oninput="this.dataset.auto=''" />
        <label>${t(lang, 'Jangkaan sampai klinik (pilihan)')}</label>
        <select name="jangkaan_tiba_minit">
          <option value="">${t(lang, 'Sudah berada di klinik / tidak pasti')}</option>
          <option value="15">${t(lang, '≈15 minit lagi')}</option>
          <option value="30">${t(lang, '≈30 minit lagi')}</option>
          <option value="45">${t(lang, '≈45 minit lagi')}</option>
          <option value="60">${t(lang, '≈1 jam lagi')}</option>
        </select>
        <button type="submit">${t(lang, 'Dapatkan Nombor Giliran')}</button>
        <p class="muted" style="margin:10px 0 0;">${t(lang, 'Dengan menekan butang ini, anda bersetuju maklumat anda digunakan untuk rawatan dan pengurusan klinik. ')}<a href="/privasi">${t(lang, 'Notis Privasi')}</a></p>
      </form>
      <p class="muted top-link" style="margin-top:14px;"><a href="/paparan">${t(lang, 'Lihat giliran semasa')}</a></p>
    </div>
    ${ocrScript(lang)}
  `;
  return c.html(page({ title: t(lang, 'Ambil Giliran'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

// Notis Privasi (PDPA) — awam. Teks am; nama, alamat dan telefon klinik diambil dari Tetapan.
giliranRoute.get('/privasi', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const klinik = escapeHtml(tetapan.nama_klinik || 'Klinik');
  const hubungi = [tetapan.alamat, tetapan.no_telefon].filter((x) => x && String(x).trim()).map((x) => escapeHtml(String(x))).join(' · ');
  const en = lang === 'en';
  const bahagian: Array<[string, string]> = en
    ? [
        ['Who we are', `${klinik}${hubungi ? ' — ' + hubungi : ''}. This notice explains how we handle your personal data.`],
        ['What we collect', 'Name, identity card number, address and phone number you enter when taking a queue number; your expected arrival time; and treatment details recorded by the clinic (diagnosis, treatment, notes), medical certificates, payments and receipts, and appointments. Identity card number and address are optional on the registration form, but may be needed for your treatment record or medical certificate.'],
        ['Why we use it', 'To manage your queue and call you, to treat you, to issue medical certificates, payments and receipts, to arrange appointments and send queue notifications, to keep clinic records, and to meet legal requirements.'],
        ['Who can see it', 'Clinic staff who need it for their work. The service providers that run this system (hosting, database and notification delivery) process it for us only to operate the system. We may disclose it to authorities when the law requires. We do not sell your data.'],
        ['Security and retention', 'Staff access requires a password, and important actions are recorded in an activity log. We keep records for as long as needed for your care and for legal and regulatory requirements.'],
        ['Your rights', `You may ask to see or correct your personal data. Please contact the clinic${hubungi ? ' (' + hubungi + ')' : ''}.`],
      ]
    : [
        ['Siapa kami', `${klinik}${hubungi ? ' — ' + hubungi : ''}. Notis ini menerangkan bagaimana kami mengendalikan data peribadi anda.`],
        ['Maklumat yang dikumpul', 'Nama, no. kad pengenalan, alamat dan no. telefon yang anda isi semasa mengambil nombor giliran; jangkaan masa tiba; serta maklumat rawatan yang direkodkan klinik (diagnosis, rawatan, catatan), sijil cuti sakit, bayaran dan resit, dan temujanji. No. kad pengenalan dan alamat adalah pilihan pada borang pendaftaran, tetapi mungkin diperlukan untuk rekod rawatan atau sijil cuti sakit anda.'],
        ['Tujuan penggunaan', 'Menguruskan giliran dan memanggil anda, memberi rawatan, mengeluarkan sijil cuti sakit, bayaran dan resit, mengatur temujanji dan menghantar notifikasi giliran, menyimpan rekod klinik, serta memenuhi keperluan undang-undang.'],
        ['Siapa boleh melihatnya', 'Kakitangan klinik yang memerlukannya untuk tugas mereka. Pembekal perkhidmatan yang menjalankan sistem ini (pengehosan, pangkalan data dan penghantaran notifikasi) memprosesnya bagi pihak kami hanya untuk menjalankan sistem. Ia boleh didedahkan kepada pihak berkuasa jika dikehendaki undang-undang. Data anda tidak dijual.'],
        ['Keselamatan dan tempoh simpanan', 'Akses staf memerlukan kata laluan, dan tindakan penting direkodkan dalam log aktiviti. Rekod disimpan selagi perlu untuk rawatan anda serta keperluan undang-undang dan peraturan.'],
        ['Hak anda', `Anda boleh meminta untuk melihat atau membetulkan data peribadi anda. Sila hubungi klinik${hubungi ? ' (' + hubungi + ')' : ''}.`],
      ];
  const isi = bahagian.map(([tajuk, teks]) => `<h2 style="margin:16px 0 4px;">${tajuk}</h2><p style="margin:0;">${teks}</p>`).join('');
  const body = `
    <h1>${en ? 'Privacy Notice' : 'Notis Privasi'}</h1>
    <div class="card">${isi}</div>
    <p class="top-link" style="text-align:center;"><a href="/giliran">${t(lang, 'Kembali')}</a></p>
  `;
  return c.html(page({ title: en ? 'Privacy Notice' : 'Notis Privasi', appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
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
    const data: any = await ocrMyKad(c.env, buf, mimeType, sisi);
    // Pesakit lama: kalau no. K/P yang diimbas pernah didaftar, hantar balik
    // no. telefon lawatan lepas supaya borang boleh diisi automatik. Kalau
    // satu no. K/P ada beberapa profil, ambil yang paling baru digunakan.
    const digitKp = String(data?.no_kp || '').replace(/\D/g, '');
    if (digitKp.length === 12) {
      try {
        const db = sql(c.env);
        const cari = await db`
          SELECT p.no_telefon FROM pesakit_profil p
          WHERE regexp_replace(coalesce(p.no_kp, ''), '[^0-9]', '', 'g') = ${digitKp}
            AND coalesce(p.no_telefon, '') <> ''
          ORDER BY (SELECT max(g.dicipta_pada) FROM pesakit_giliran g WHERE g.profil_id = p.id) DESC NULLS LAST, p.id DESC
          LIMIT 1`;
        if (cari.length) {
          data.no_telefon = (cari[0] as any).no_telefon as string;
        } else if (data?.nama) {
          // Padanan tepat tiada: mungkin OCR tersilap baca beberapa digit/huruf
          // pada pesakit lama. Cari yang 4 digit terakhir sama PERSIS, kemudian
          // semak nama & digit lain secara kabur (lihat src/ickabur.ts).
          const calon = await db`
            SELECT p.nama, p.no_kp, p.no_telefon FROM pesakit_profil p
            WHERE coalesce(p.no_telefon, '') <> ''
              AND length(regexp_replace(coalesce(p.no_kp, ''), '[^0-9]', '', 'g')) = 12
              AND right(regexp_replace(coalesce(p.no_kp, ''), '[^0-9]', '', 'g'), 4) = ${digitKp.slice(8)}
            LIMIT 50`;
          const tel = pilihTelefonKabur(digitKp, String(data.nama), calon as any[]);
          if (tel) {
            data.no_telefon = tel;
            data.telefon_kabur = true;
          }
        }
      } catch {
        // Gagal cari telefon tak patut batalkan imbasan.
      }
    }
    return c.json(data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: 'ocr_failed', detail: msg.slice(0, 300) }, 500);
  }
});

// Kad "Sedang Dilayan / Menunggu" + skrip bunyi loceng & suara untuk telefon
// pesakit sendiri. Dikongsi oleh skrin pengesahan pendaftaran (lepas hantar
// borang) dan skrin "Semak Status Giliran" (bila pesakit buka semula pautan).
//
// Nota kejujuran: pelayar (terutama iPhone/Safari) hanya benarkan bunyi
// dimainkan secara automatik oleh skrip kalau muka surat itu dibuka hasil
// daripada sentuhan/tap pengguna (cth. tekan "Dapatkan Nombor Giliran" atau
// tekan pautan "Semak Status Giliran"). Code ini CUBA aktifkan bunyi serta-
// merta bila muka surat dimuatkan (tanpa perlu tekan apa-apa lagi selepas
// itu) — pada kebanyakan telefon Android/Chrome ini akan berjaya terus. Tapi
// sesetengah pelayar (terutama Safari iPhone) tetap sekat bunyi automatik
// walaupun macam mana pun, jadi butang kecil "Tiada bunyi? Tekan sini" kekal
// ada sebagai langkah selamat.
// Label jangkaan tiba — kena sepadan dengan pilihan <option> dalam borang
// pendaftaran (/giliran) & borang "Dapatkan No Giliran" (/p/:token/ambil),
// supaya apa yang pesakit pilih tadi boleh dipaparkan balik kat tiket.
function labelJangkaanTiba(lang: Lang, minit: number | null | undefined): string {
  if (!minit) return t(lang, 'Sudah berada di klinik / tidak pasti');
  const label: Record<number, string> = {
    15: t(lang, '≈15 minit lagi'),
    30: t(lang, '≈30 minit lagi'),
    45: t(lang, '≈45 minit lagi'),
    60: t(lang, '≈1 jam lagi'),
  };
  return label[minit] || `≈${minit} ${lang === 'en' ? 'min' : 'minit'}`;
}

// Anggaran masa menunggu (teks siap papar) bagi tiket yang masih "menunggu"; kosong jika tiada
// anggaran (data belum cukup / bukan menunggu). Tidak pernah gagalkan halaman tiket.
async function anggaranTiket(db: ReturnType<typeof sql>, status: unknown, baki: number, lang: Lang): Promise<string> {
  if (status !== 'menunggu') return '';
  try { return labelAnggaran(lang, anggaranMinit(baki, await selangPanggilan(db))); } catch { return ''; }
}

function statusBunyiBody(opts: { anggaran?: string; nBilik?: number; id: number | string; noGiliran: number; nama: string; status: string; sedangDilayan: number; baki: number; gated?: boolean; jangkaanTibaMinit?: number | null; qrBayaranUrl?: string | null; namaKlinik: string; alamat?: string | null; logoUrl?: string | null; lang: Lang }): string {
  const lang = opts.lang;
  const statusLabel: Record<string, string> = { menunggu: t(lang, 'Menunggu'), dipanggil: t(lang, 'Sedang Dilayan'), selesai: t(lang, 'Selesai') };
  const selesai = opts.status === 'selesai';
  // Tiket yang sudah selesai tiada nombor untuk dilindungi — terus papar skrin selesai.
  const gated = !!opts.gated && !selesai;
  const adaQr = !!opts.qrBayaranUrl;
  const huruf = (opts.namaKlinik || 'K').trim().charAt(0).toUpperCase() || 'K';
  return `
    <div class="tiket">
      <div class="tiket-header">
        <div class="tiket-klinik-row">
          ${avatarKlinikHtml(opts.logoUrl, huruf)}
          <div>
            <p class="tiket-klinik-nama">${escapeHtml(opts.namaKlinik)}</p>
            <p class="tiket-klinik-alamat">${escapeHtml(opts.alamat || t(lang, 'Giliran Digital'))}</p>
          </div>
        </div>
      </div>
      ${gated ? `<div class="tiket-number-section" style="padding-top:26px;">
        <p class="muted" style="margin:0 0 12px;">${t(lang, 'Anda masih ada giliran aktif hari ini — tekan untuk lihat nombor & status semasa.')}</p>
        <button id="btn-dapatkan" class="tiket-cta" style="width:100%;border:none;border-radius:14px;padding:18px;font-size:1.1rem;font-weight:700;">${t(lang, '📋 Lihat No Giliran Saya')}</button>
      </div>` : ''}
      <div id="konten-giliran" style="${gated ? 'display:none;' : ''}">
        <div class="tiket-stats">
          <div class="tiket-stat">
            <div class="tiket-stat-value"><span class="badge badge-${opts.status}" id="status-badge">${statusLabel[opts.status] || opts.status}</span></div>
            <div class="tiket-stat-label">${t(lang, 'Status')}</div>
          </div>
          <div id="baki-wrap" style="display:${opts.status === 'menunggu' ? 'contents' : 'none'};">
            <div class="tiket-stat">
              <div class="tiket-stat-value" id="no-semasa">${opts.sedangDilayan || '-'}</div>
              <div class="tiket-stat-label">${t(lang, 'Sedang Dilayan')}</div>
            </div>
            <div class="tiket-stat">
              <div class="tiket-stat-value" id="baki">${opts.baki}</div>
              <div class="tiket-stat-label">${t(lang, 'Baki Sebelum Anda')}</div>
            </div>
          </div>
        </div>
        ${opts.status === 'menunggu' ? `<p id="jangkaan-tiba" class="muted" style="text-align:center;margin:0 0 10px;">${t(lang, 'Jangkaan sampai klinik: ')}<b>${escapeHtml(labelJangkaanTiba(lang, opts.jangkaanTibaMinit))}</b></p>` : ''}
        <p id="anggaran-masa" class="muted" style="text-align:center;margin:0 0 10px;${opts.status === 'menunggu' && opts.anggaran ? '' : 'display:none;'}">${t(lang, 'Anggaran menunggu: ')}<b id="anggaran-nilai">${escapeHtml(opts.anggaran || '')}</b></p>
        <div id="bahagian-selesai" style="display:${selesai ? '' : 'none'};text-align:center;padding:26px 20px 30px;">
          <div style="font-size:3rem;line-height:1;">✅</div>
          <h2 style="margin:10px 0 6px;">${t(lang, 'Lawatan anda sudah selesai')}</h2>
          <p class="muted" style="margin:0;">${t(lang, 'Terima kasih kerana berkunjung. Semoga anda sentiasa sihat.')}</p>
        </div>
        <div id="bahagian-nombor" class="tiket-number-section" style="${selesai ? 'display:none;' : ''}">
          <p class="tiket-number-label">${t(lang, 'Nombor Giliran Anda')}</p>
          <div class="queue-number" id="no-sendiri">${opts.noGiliran}</div>
          <button id="btn-aktif-bunyi" class="tiket-cta" style="margin-top:16px;width:100%;border:none;border-radius:14px;padding:18px;">
            <div style="font-size:1rem;font-weight:700;margin-bottom:8px;">${t(lang, 'Sila tekan butang ini:')}</div>
            <div style="font-size:1.15rem;font-weight:700;">${t(lang, '✅ Sahkan No Giliran ')}${opts.noGiliran}</div>
          </button>
        </div>
        ${opts.status !== 'selesai' ? `
        <div id="kad-notif" style="padding:14px 18px 20px;border-top:1px dashed var(--line);text-align:center;">
          <p style="margin:0 0 4px;font-weight:700;">${t(lang, '🔔 Terima notifikasi walaupun skrin ditutup')}</p>
          <p class="muted" style="margin:0 0 12px;font-size:.88rem;">${t(lang, 'Telefon akan berbunyi bila giliran anda hampir tiba dan bila dipanggil.')}</p>
          <button type="button" id="btn-notif-push" style="display:none;width:100%;margin:0 0 8px;padding:14px;">${t(lang, '📲 Hidupkan Notifikasi Telefon')}</button>
          <a id="btn-notif-tg" href="#" target="_blank" rel="noopener" class="btn btn-secondary" style="display:none;width:100%;box-sizing:border-box;margin:0 0 8px;padding:14px;">${t(lang, '✈️ Terima Mesej di Telegram')}</a>
          <p id="notif-msg" class="muted" style="margin:6px 0 0;font-size:.88rem;"></p>
        </div>` : ''}
      </div>
    </div>
    <p class="muted" id="status-bunyi" style="text-align:center;margin-top:10px;"></p>
    <div id="overlay-dipanggil" role="alertdialog" aria-live="assertive" style="display:none;position:fixed;inset:0;z-index:9999;background:#0f7a3d;color:#fff;text-align:center;padding:28px 20px;overflow:auto;">
      <div style="max-width:420px;margin:0 auto;display:flex;flex-direction:column;justify-content:center;min-height:100%;">
        <div style="font-size:3.2rem;line-height:1;">🔔</div>
        <h1 style="margin:10px 0 6px;font-size:2rem;color:#fff;">${t(lang, 'ANDA DIPANGGIL')}</h1>
        <p style="margin:0 0 4px;font-size:1.1rem;">${t(lang, 'Nombor giliran anda')}</p>
        <div style="font-size:5rem;font-weight:800;line-height:1.1;">${opts.noGiliran}</div>
        <p id="teks-masuk" style="margin:6px 0 22px;font-size:1.15rem;font-weight:700;">${t(lang, 'Sila masuk ke bilik rawatan sekarang.')}</p>
        <button type="button" id="btn-dengar-panggilan" style="width:100%;border:none;border-radius:14px;padding:18px;font-size:1.15rem;font-weight:800;background:#fff;color:#0f7a3d;">${t(lang, '🔊 Tekan untuk dengar')}</button>
        <p style="margin:16px 0 0;font-size:.85rem;opacity:.9;">${t(lang, '📵 Tak dengar bunyi? Pada iPhone, matikan suis senyap di tepi telefon.')}</p>
        <button type="button" id="btn-tutup-panggilan" style="width:100%;margin-top:12px;border:2px solid rgba(255,255,255,.7);border-radius:14px;padding:14px;font-size:1rem;background:transparent;color:#fff;">${t(lang, 'Tutup')}</button>
      </div>
    </div>
    <p id="amaran-awal" style="text-align:center;margin-top:8px;display:none;color:var(--gold);font-weight:700;"></p>
    <p id="wl-info" class="muted" style="text-align:center;margin-top:6px;font-size:13px;display:none;"></p>
    ${adaQr ? `
    <div class="card" id="kad-bayaran" style="text-align:center;display:none;">
      <h2 style="margin-top:0;">${t(lang, 'Bayaran')}</h2>
      <p class="muted" id="jumlah-bayaran-wrap" style="display:none;">${t(lang, 'Jumlah perlu dibayar: ')}<b id="jumlah-bayaran"></b></p>
      <button type="button" id="btn-bank" style="width:100%;background:var(--brand);color:#fff;border:none;border-radius:14px;padding:16px;font-size:1.05rem;font-weight:700;">${t(lang, '🏦 Bayar Guna Bank (Papar QR)')}</button>
      <div id="wrap-qr" style="display:none;margin-top:14px;">
        <img src="${escapeHtml(opts.qrBayaranUrl || '')}" alt="QR Bayaran Bank" style="max-width:260px;width:100%;border:1px solid #eee;border-radius:12px;" />
        <p class="muted" style="margin-top:8px;">${t(lang, 'Buka aplikasi bank anda → Scan QR → Masukkan jumlah bayaran.')}</p>
      </div>
    </div>` : ''}
    ${opts.status !== 'selesai' ? `<script>
    (function () {
      var id = ${JSON.stringify(String(opts.id))};
      var kad = document.getElementById('kad-notif');
      if (!kad) return;
      var btnPush = document.getElementById('btn-notif-push');
      var btnTg = document.getElementById('btn-notif-tg');
      var msg = document.getElementById('notif-msg');
      var T = {
        pushAktif: ${JSON.stringify(t(lang, '✅ Notifikasi telefon dihidupkan.'))},
        tgAktif: ${JSON.stringify(t(lang, '✅ Telegram disambung.'))},
        disekat: ${JSON.stringify(t(lang, 'Notifikasi disekat. Buka tetapan pelayar → Notifikasi → Benarkan untuk laman ini.'))},
        ios: ${JSON.stringify(t(lang, 'iPhone: tekan butang Kongsi → "Tambah ke Skrin Utama", kemudian buka app dari ikon itu dan hidupkan notifikasi di sana.'))},
        gagal: ${JSON.stringify(t(lang, 'Gagal menghidupkan notifikasi. Cuba lagi.'))},
        tiadaSokongan: ${JSON.stringify(t(lang, 'Pelayar ini tidak menyokong notifikasi telefon.'))}
      };
      var sokongPush = ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
      var iosBelumPasang = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
      var pushAktif = false, tgAktif = false;

      function u8(b64) {
        var pad = '='.repeat((4 - b64.length % 4) % 4);
        var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
        var out = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
        return out;
      }
      function paparMesej() {
        var bahagian = [];
        if (pushAktif) bahagian.push(T.pushAktif);
        if (tgAktif) bahagian.push(T.tgAktif);
        if (bahagian.length) msg.textContent = bahagian.join(' ');
      }
      function kemasButang() {
        if (pushAktif) btnPush.style.display = 'none';
        if (tgAktif) btnTg.style.display = 'none';
        paparMesej();
      }
      async function maklumat() {
        var r = await fetch('/giliran/status/' + id + '/notif-info');
        if (!r.ok) throw new Error('info');
        return r.json();
      }
      async function langgan(info) {
        var reg = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        var sub = await reg.pushManager.getSubscription();
        if (!sub) {
          sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(info.vapid) });
        }
        var res = await fetch('/giliran/status/' + id + '/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()) });
        if (!res.ok) throw new Error('daftar');
        pushAktif = true;
      }

      btnPush.addEventListener('click', async function () {
        msg.textContent = '';
        try {
          var izin = await Notification.requestPermission();
          if (izin !== 'granted') { msg.textContent = T.disekat; return; }
          await langgan(await maklumat());
          kemasButang();
        } catch (e) { msg.textContent = T.gagal; }
      });

      async function mula() {
        var info;
        try { info = await maklumat(); } catch (e) { return; }
        // Notifikasi telefon
        if (sokongPush && !iosBelumPasang) {
          if (Notification.permission === 'granted') {
            // Dah dibenarkan pada lawatan lepas → daftarkan tiket ini secara senyap.
            try { await langgan(info); } catch (e) { btnPush.style.display = ''; }
          } else if (Notification.permission === 'denied') {
            msg.textContent = T.disekat;
          } else {
            btnPush.style.display = '';
          }
        } else if (iosBelumPasang) {
          msg.textContent = T.ios;
        } else {
          msg.textContent = T.tiadaSokongan;
        }
        // Telegram
        if (info.telegram) {
          btnTg.href = info.telegram;
          if (info.telegramSambung) tgAktif = true; else btnTg.style.display = '';
        }
        kemasButang();
      }
      mula();
      // Dipanggil dari butang "Sahkan No Giliran" / "Sila Dapatkan No Giliran":
      // satu tekanan = aktifkan bunyi + minta kebenaran notifikasi telefon, supaya
      // pesakit tak terlepas panggilan bila skrin dikunci. Hanya jika butang
      // notifikasi sedang dipaparkan (belum dibenarkan/disekat).
      window.__hidupkanNotifBilaSahkan = function () {
        try {
          if (btnPush.style.display !== 'none' && sokongPush && !iosBelumPasang && Notification.permission === 'default') btnPush.click();
        } catch (e) {}
      };
      // Selepas pesakit tekan Start di Telegram dan kembali ke skrin ini.
      document.addEventListener('visibilitychange', function () {
        if (document.hidden || tgAktif) return;
        maklumat().then(function (info) { if (info.telegramSambung) { tgAktif = true; kemasButang(); } }).catch(function () {});
      });
    })();
    </script>` : ''}
    <script>
    (function () {
      var id = ${JSON.stringify(String(opts.id))};
      var gated = ${JSON.stringify(gated)};
      var statusLabelMap = { menunggu: ${JSON.stringify(t(lang, 'Menunggu'))}, dipanggil: ${JSON.stringify(t(lang, 'Sedang Dilayan'))}, selesai: ${JSON.stringify(t(lang, 'Selesai'))} };
      var statusBadge = document.getElementById('status-badge');
      var bakiWrap = document.getElementById('baki-wrap');
      var noSemasaEl = document.getElementById('no-semasa');
      var bakiEl = document.getElementById('baki');
      var anggaranEl = document.getElementById('anggaran-masa');
      var anggaranNilaiEl = document.getElementById('anggaran-nilai');
      var btnAktif = document.getElementById('btn-aktif-bunyi');
      var btnDapatkan = document.getElementById('btn-dapatkan');
      var kontenGiliran = document.getElementById('konten-giliran');
      var statusBunyi = document.getElementById('status-bunyi');
      var amaranAwalEl = document.getElementById('amaran-awal');
      var sudahAmaranAwal = false;
      var kadBayaran = document.getElementById('kad-bayaran');
      var btnBank = document.getElementById('btn-bank');
      var wrapQr = document.getElementById('wrap-qr');
      var jumlahWrap = document.getElementById('jumlah-bayaran-wrap');
      var jumlahEl = document.getElementById('jumlah-bayaran');
      var noSendiri = ${JSON.stringify(opts.noGiliran)};
      // Melayu: nombor 100+ disebut angka demi angka ("sembilan kosong dua"); 1-99 kekal biasa.
      function sebutNo(n) {
        n = Number(n);
        if (${lang === 'en' ? 'true' : 'false'} || !(n >= 100)) return n;
        var kd = ['kosong', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'lapan', 'sembilan'];
        return String(n).split('').map(function (d) { return kd[Number(d)]; }).join(' ');
      }
      // Klinik berbilik banyak (2–9): bilik pesakit diketahui bila dipanggil; fail suara
      // disediakan awal-awal untuk SETIAP bilik. Satu bilik: BILIK_N = 1, tiada perubahan.
      var BILIK_N = ${bilikN({ bilangan_bilik: opts.nBilik })};
      var bilikPanggil = 0;
      var urlBilik = {}, bilikDimuat = {}, cubaBilik = {};
      var teksMasukEl = document.getElementById('teks-masuk');
      var KATA_BILIK = ${JSON.stringify(lang === 'en' ? 'Room ' : 'Bilik ')};
      var TEKS_MASUK_AWAL = ${JSON.stringify(t(lang, 'Sila masuk ke') + ' ')};
      var TEKS_MASUK_AKHIR = ${JSON.stringify(' ' + t(lang, 'sekarang.'))};
      function setBilik(b) {
        b = Number(b);
        if (BILIK_N < 2 || !b || b < 1 || b > 9) return;
        bilikPanggil = b;
        if (teksMasukEl) teksMasukEl.textContent = TEKS_MASUK_AWAL + KATA_BILIK + b + TEKS_MASUK_AKHIR;
      }
      var lastStatus = ${JSON.stringify(opts.status)};
      var audioCtx = null;
      var intervalId = null;
      var overlayEl = document.getElementById('overlay-dipanggil');
      var judulAsal = document.title;

      // Laporan diagnostik ringkas ke pelayan (apa yang berlaku di telefon ini):
      // supaya punca "senyap" dapat dilihat terus, bukan diteka.
      function diag(e, d) {
        try {
          fetch('/giliran/status/' + id + '/diag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e: e, d: String(d == null ? '' : d) }), keepalive: true }).catch(function () {});
        } catch (x) {}
      }
      diag('muat', 'standalone=' + (window.navigator.standalone ? 'ya' : 'tidak') + ' audioSession=' + (navigator.audioSession ? navigator.audioSession.type : 'tiada') + ' suara=' + ('speechSynthesis' in window) + ' wake=' + ('wakeLock' in navigator) + ' push=' + ('PushManager' in window) + ' notif=' + (window.Notification ? Notification.permission : 'tiada'));

      // Muat turun fail pengumuman awal-awal (lihat sediaPengumuman di bawah).
      setTimeout(function () { try { sediaPengumuman(); } catch (e) {} }, 0);

      // Loceng melalui elemen <audio> (bukan Web Audio): pada iPhone, Web Audio
      // disenyapkan oleh suis senyap di tepi telefon, tetapi elemen <audio>
      // tetap berbunyi. Fail WAV dijana terus di sini (tiada fail luar).
      function janaWav(saat, kuat) {
        var sr = 22050, n = Math.floor(sr * saat);
        var buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
        function tulis(o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); }
        tulis(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); tulis(8, 'WAVE'); tulis(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
        tulis(36, 'data'); v.setUint32(40, n * 2, true);
        for (var i = 0; i < n; i++) {
          var t = i / sr, k = t % 0.55, f = (Math.floor(t / 0.55) % 2 === 0) ? 880 : 1175;
          var env = k < 0.01 ? k / 0.01 : Math.exp(-(k - 0.01) * 5);
          var x = kuat ? Math.sin(2 * Math.PI * f * t) * env * 0.85 : 0;
          v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true);
        }
        return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
      }
      var urlLoceng = null, urlSenyap = null, elLoceng = null, loncengBuka = false;
      function sediaLoceng() {
        try {
          if (!elLoceng) { elLoceng = new Audio(); elLoceng.preload = 'auto'; }
          if (!urlLoceng) urlLoceng = janaWav(2.2, true);
          if (!urlSenyap) urlSenyap = janaWav(0.15, false);
        } catch (e) { elLoceng = null; }
        return elLoceng;
      }
      function setAudioSession() { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} }
      // Mesti dipanggil dalam gerak isyarat pengguna (sentuhan/ketukan).
      var loncengSedangBuka = false;
      function bukaKunciLoceng() {
        setAudioSession();
        if (loncengBuka || loncengSedangBuka || !sediaLoceng()) return;
        loncengSedangBuka = true;
        try {
          elLoceng.src = urlSenyap;
          var p = elLoceng.play();
          if (p && p.then) {
            p.then(function () { loncengSedangBuka = false; loncengBuka = true; diag('kunci_loceng', 'ok'); }).catch(function (er) { loncengSedangBuka = false; diag('kunci_loceng', 'ralat ' + (er && er.name)); });
          } else { loncengSedangBuka = false; loncengBuka = true; }
        } catch (e) { loncengSedangBuka = false; diag('kunci_loceng', 'ralat ' + (e && e.name)); }
      }

      // Suara pengumuman sebagai FAIL AUDIO (bukan speechSynthesis): pada iPhone,
      // speechSynthesis disenyapkan oleh suis senyap (rekod diagnostik: 'suara_mula'
      // dicatat tetapi tiada bunyi), manakala elemen <audio> tetap berbunyi —
      // loceng terbukti didengar. Fail WAV (loceng + "nombor X, sila masuk bilik
      // rawatan", diulang sekali) dibina oleh pelayan dan dimuat turun awal-awal
      // supaya sedia bila giliran dipanggil. Jika gagal, guna suara telefon seperti dulu.
      var urlPengumuman = null, pengumumanDimuat = false, cubaMuat = 0, pengumumanPasang = false;
      // Suara perempuan Melayu (Google, disimpan di pelayan) untuk pengumuman BM:
      // fail mp3 dinyahkod di sini, lalu digabung dengan loceng menjadi SATU fail
      // WAV (loceng, suara, jeda, ulang sekali) supaya dimainkan melalui elemen
      // <audio> yang sama seperti sebelum ini. Jika gagal, guna suara espeak
      // dari pelayan.
      var ADA_BM = ${JSON.stringify(lang !== 'en')};
      // Suara Google (jelas) digunakan untuk BM dan English; espeak hanya simpanan jika Google gagal.
      var BAHASA_SUARA = ${JSON.stringify(lang === 'en' ? 'en' : 'ms')};
      var eIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      function nyahkodMp3(ab) {
        return new Promise(function (ok, gagal) {
          var AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          if (!AC) { gagal(new Error('tiada OfflineAudioContext')); return; }
          var ctx = new AC(1, 1, 24000);
          var p = ctx.decodeAudioData(ab, ok, function (e) { gagal(e || new Error('nyahkod gagal')); });
          if (p && p.then) p.then(ok, function (e) { gagal(e || new Error('nyahkod gagal')); });
        }).then(function (buf) { return { data: buf.getChannelData(0), sr: buf.sampleRate }; });
      }
      function gabungPengumuman(suara, sr) {
        var puncak = 0, i;
        for (i = 0; i < suara.length; i++) { var a = Math.abs(suara[i]); if (a > puncak) puncak = a; }
        var skala = puncak > 0.01 ? Math.min(4, 0.9 / puncak) : 1;
        var sv = new Float32Array(suara.length);
        for (i = 0; i < suara.length; i++) sv[i] = Math.max(-1, Math.min(1, suara[i] * skala));
        function senyapPcm(s) { return new Float32Array(Math.floor(sr * s)); }
        function locengPcm(s) {
          var n = Math.floor(sr * s), o = new Float32Array(n);
          for (var j = 0; j < n; j++) {
            var t = j / sr, k = t % 0.55, f = (Math.floor(t / 0.55) % 2 === 0) ? 880 : 1175;
            var env = k < 0.01 ? k / 0.01 : Math.exp(-(k - 0.01) * 5);
            o[j] = Math.sin(2 * Math.PI * f * t) * env * 0.85;
          }
          return o;
        }
        var sekali = [locengPcm(2.2), senyapPcm(0.5), sv];
        var bhg = sekali.concat([senyapPcm(2.0)], sekali);
        var jum = 0;
        for (i = 0; i < bhg.length; i++) jum += bhg[i].length;
        var buf = new ArrayBuffer(44 + jum * 2), v = new DataView(buf);
        function tulis(o, t) { for (var q = 0; q < t.length; q++) v.setUint8(o + q, t.charCodeAt(q)); }
        tulis(0, 'RIFF'); v.setUint32(4, 36 + jum * 2, true); tulis(8, 'WAVE'); tulis(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
        tulis(36, 'data'); v.setUint32(40, jum * 2, true);
        var pos = 44;
        for (i = 0; i < bhg.length; i++) {
          for (var m = 0; m < bhg[i].length; m++) { v.setInt16(pos, Math.round(Math.max(-1, Math.min(1, bhg[i][m])) * 32767), true); pos += 2; }
        }
        return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
      }
      function ambilGoogleMs(bilik) {
        return fetch('/giliran/suara-' + BAHASA_SUARA + '/' + encodeURIComponent(noSendiri) + (bilik ? '/' + bilik : ''))
          .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
          .then(nyahkodMp3)
          .then(function (d) {
            if (!d.data || d.data.length < d.sr * 0.5) throw new Error('suara terlalu pendek');
            var urlSiap = gabungPengumuman(d.data, d.sr);
            if (typeof bilik === 'number') urlBilik[bilik] = urlSiap; else urlPengumuman = urlSiap;
            diag('suara_fail', 'sedia google ' + d.data.length + (bilik ? ' bilik ' + bilik : ''));
          });
      }
      function ambilEspeak(bilik) {
        return fetch('/giliran/suara/' + ${JSON.stringify(lang === 'en' ? 'en' : 'bm')} + '/' + encodeURIComponent(noSendiri) + (bilik ? '/' + bilik : ''))
          .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.blob(); })
          .then(function (b) {
            var urlWav = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
            if (typeof bilik === 'number') urlBilik[bilik] = urlWav; else urlPengumuman = urlWav;
            diag('suara_fail', 'sedia ' + b.size + (bilik ? ' bilik ' + bilik : ''));
          });
      }
      // Berbilik banyak: sediakan fail suara untuk setiap bilik (bilik 0 = tanpa bilik,
      // hanya atas permintaan). Setiap bilik cuba semula sendiri jika gagal.
      function sediaBilik(b) {
        if (urlBilik[b] || bilikDimuat[b] || (cubaBilik[b] || 0) >= 4 || lastStatus === 'selesai') return;
        if (!window.fetch || !window.URL || !URL.createObjectURL) return;
        bilikDimuat[b] = true; cubaBilik[b] = (cubaBilik[b] || 0) + 1;
        var kerjaB = ambilGoogleMs(b).catch(function (er) { diag('suara_fail', 'google ralat bilik ' + b + ' ' + (er && er.message) + ' -> espeak'); return ambilEspeak(b); });
        kerjaB.catch(function (er) {
          bilikDimuat[b] = false;
          diag('suara_fail', 'ralat bilik ' + b + ' ' + (er && er.message));
          setTimeout(function () { sediaBilik(b); }, 4000 * cubaBilik[b]);
        });
      }
      function sediaSemuaBilik() {
        for (var b = 1; b <= BILIK_N; b++) (function (bb) { setTimeout(function () { sediaBilik(bb); }, (bb - 1) * 400); })(b);
      }
      var semuaBilikDisedia = false;
      function sediaPengumuman() {
        if (BILIK_N >= 2) {
          if (!semuaBilikDisedia) { semuaBilikDisedia = true; sediaSemuaBilik(); }
          return;
        }
        if (urlPengumuman || pengumumanDimuat || cubaMuat >= 4 || lastStatus === 'selesai') return;
        if (!window.fetch || !window.URL || !URL.createObjectURL) return;
        pengumumanDimuat = true; cubaMuat++;
        var kerja = ambilGoogleMs().catch(function (er) { diag('suara_fail', 'google ralat ' + (er && er.message) + ' -> espeak'); return ambilEspeak(); });
        kerja.catch(function (er) {
          pengumumanDimuat = false;
          diag('suara_fail', 'ralat ' + (er && er.message));
          setTimeout(sediaPengumuman, 4000 * cubaMuat);
        });
      }
      // Dipanggil bila giliran dipanggil. Pulangkan true jika fail audio sedang
      // dimainkan; bilaGagal dipanggil jika pelayar menolak main (cth. belum
      // disentuh) supaya suara telefon digunakan sebagai gantian.
      function mainkanPengumuman(siri, bilaGagal) {
        if (!urlPengumuman) { sediaPengumuman(); return false; }
        try {
          if (!sediaLoceng()) return false;
          setAudioSession();
          if (!pengumumanPasang) {
            pengumumanPasang = true;
            elLoceng.addEventListener('ended', function () { if (elLoceng.src === urlPengumuman) diag('pengumuman', 'tamat'); });
          }
          elLoceng.src = urlPengumuman;
          try { elLoceng.currentTime = 0; } catch (e) {}
          var p = elLoceng.play();
          if (p && p.then) {
            p.then(function () { loncengBuka = true; diag('pengumuman', 'ok audio'); }).catch(function (er) {
              diag('pengumuman', 'ralat ' + (er && er.name) + ' -> suara telefon');
              if (siri === siriUmum) bilaGagal();
            });
          } else {
            diag('pengumuman', 'ok audio (tanpa janji)');
          }
          return true;
        } catch (e) {
          diag('pengumuman', 'pengecualian ' + (e && e.name));
          return false;
        }
      }

      // Pilih suara TTS yang betul-betul dipasang di telefon (bukan biar
      // pelayar guna suara lalai Inggeris bila tiada suara Melayu dipasang
      // rasmi) — cuba Melayu dulu, kalau tiada cuba Bahasa Indonesia
      // (sebutan jauh lebih dekat berbanding suara Inggeris).
      var suaraSenarai = [];
      function kemaskiniSenaraiSuara() {
        try { suaraSenarai = window.speechSynthesis.getVoices() || []; } catch (e) {}
      }
      if ('speechSynthesis' in window) {
        kemaskiniSenaraiSuara();
        window.speechSynthesis.onvoiceschanged = kemaskiniSenaraiSuara;
      }
      function cariSuaraTerbaik(langKod) {
        if (!suaraSenarai.length) kemaskiniSenaraiSuara();
        var carian = langKod === 'en' ? ['en-us', 'en-gb', 'en'] : ['ms-my', 'ms', 'id-id', 'id'];
        for (var i = 0; i < carian.length; i++) {
          for (var j = 0; j < suaraSenarai.length; j++) {
            var v = suaraSenarai[j];
            if (v.lang && v.lang.toLowerCase().indexOf(carian[i]) === 0) return v;
          }
        }
        return null;
      }

      if (btnBank) {
        btnBank.addEventListener('click', function () {
          wrapQr.style.display = '';
          btnBank.style.display = 'none';
        });
      }
      function paparBayaranJikaSelesai(jumlahRm) {
        if (!kadBayaran) return;
        kadBayaran.style.display = '';
        if (jumlahRm !== null && jumlahRm !== undefined) {
          jumlahWrap.style.display = '';
          jumlahEl.textContent = 'RM ' + Number(jumlahRm).toFixed(2);
        }
      }
      // Doktor tekan Selesai → nombor, butang sahkan, amaran "jangan tutup skrin"
      // dan kad notifikasi hilang serta-merta; diganti mesej selesai. Kad bayaran
      // (jika ada) kekal. Selamat dipanggil berulang kali.
      function paparSelesai() {
        var sembunyi = ['bahagian-nombor', 'kad-notif', 'status-bunyi', 'amaran-awal', 'jangkaan-tiba', 'ayat-tunggu', 'overlay-dipanggil'];
        for (var i = 0; i < sembunyi.length; i++) { var e = document.getElementById(sembunyi[i]); if (e) e.style.display = 'none'; }
        var sel = document.getElementById('bahagian-selesai');
        if (sel) sel.style.display = '';
      }
      if (lastStatus === 'selesai') { paparSelesai(); paparBayaranJikaSelesai(null); }

      function bunyiLocengWebAudio() {
        try {
          if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          var kali = 0;
          function beep() {
            var osc = audioCtx.createOscillator();
            var gain = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.value = 880;
            gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.3, audioCtx.currentTime + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.4);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.4);
            kali++;
            if (kali < 2) setTimeout(beep, 350);
          }
          beep();
        } catch (e) {}
      }

      // bilaTamat (pilihan) dipanggil SELEPAS loceng betul-betul habis berbunyi
      // (peristiwa 'ended', dengan jaring masa) — supaya suara tak bermula
      // sambil loceng masih berbunyi (bertindih/berlaga).
      function bunyikanLoceng(bilaTamat) {
        var sudahTamat = false;
        function tamat() { if (sudahTamat) return; sudahTamat = true; if (bilaTamat) bilaTamat(); }
        var cuba = false;
        try {
          setAudioSession();
          if (sediaLoceng()) {
            if (bilaTamat) {
              var urlIni = urlLoceng;
              var pendengar = function () {
                // Abaikan 'ended' milik fail lain (cth. fail pengumuman).
                if (elLoceng.src !== urlIni) return;
                elLoceng.removeEventListener('ended', pendengar);
                tamat();
              };
              elLoceng.addEventListener('ended', pendengar);
              // Jaring: loceng 2.2 saat; jika 'ended' tak datang, teruskan juga.
              setTimeout(function () { try { elLoceng.removeEventListener('ended', pendengar); } catch (e) {} tamat(); }, 3200);
            }
            elLoceng.src = urlLoceng;
            elLoceng.currentTime = 0;
            var p = elLoceng.play();
            cuba = true;
            if (p && p.then) {
              p.then(function () { loncengBuka = true; diag('loceng', 'ok audio'); }).catch(function (er) {
                diag('loceng', 'audio ralat ' + (er && er.name) + ' -> web audio');
                bunyiLocengWebAudio();
                if (bilaTamat) setTimeout(tamat, 900);
              });
            }
          }
        } catch (e) { cuba = false; diag('loceng', 'pengecualian ' + (e && e.name)); }
        if (!cuba) {
          bunyiLocengWebAudio();
          if (bilaTamat) setTimeout(tamat, 900);
        }
      }

      // Amaran awal (lagu dua-nada lembut, berbeza drpd bunyi panggilan
      // sebenar) — bunyi sekali sahaja bila baki sikit sebelum giliran,
      // supaya pelanggan ada masa bergerak balik ke klinik sebelum dipanggil.
      function bunyikanAmaranAwal() {
        try {
          if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          var nada = [523.25, 659.25];
          nada.forEach(function (freq, i) {
            setTimeout(function () {
              var osc = audioCtx.createOscillator();
              var gain = audioCtx.createGain();
              osc.type = 'sine';
              osc.frequency.value = freq;
              gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
              gain.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + 0.02);
              gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5);
              osc.connect(gain);
              gain.connect(audioCtx.destination);
              osc.start();
              osc.stop(audioCtx.currentTime + 0.5);
            }, i * 300);
          });
        } catch (e) {}
      }

      function sebutGiliranSaya(bilaSiap) {
        // bilaSiap (pilihan) dipanggil lepas suara betul-betul habis
        // dituturkan (onend) — digunakan untuk jadualkan ulangan ke-2 selepas
        // 2 saat SEBENAR dari habis cakap, bukan masa tetap yang boleh
        // bertindih/terlalu cepat kalau nama panjang.
        if (!('speechSynthesis' in window)) {
          if (bilaSiap) setTimeout(bilaSiap, 1500);
          return;
        }
        try {
          var teks = (BILIK_N >= 2 && bilikPanggil)
            ? ${lang === 'en' ? "'number ' + noSendiri + ', please go to room ' + bilikPanggil + '.'" : "'nombor ' + sebutNo(noSendiri) + ', sila masuk bilik rawatan ' + bilikPanggil + '.'"}
            : ${lang === 'en' ? "'number ' + noSendiri + ', please enter the treatment room.'" : "'nombor ' + sebutNo(noSendiri) + ', sila masuk bilik rawatan.'"};
          var ucap = new SpeechSynthesisUtterance(teks);
          ucap.lang = ${JSON.stringify(lang === 'en' ? 'en-US' : 'ms-MY')};
          var suaraPilih = cariSuaraTerbaik(${JSON.stringify(lang === 'en' ? 'en' : 'ms')});
          if (suaraPilih) ucap.voice = suaraPilih;
          ucap.rate = 0.9;
          ucap.onstart = function () { suaraMula = true; diag('suara_mula', ''); };
          if (!bilaSiap) ucap.onerror = function (ev) { diag('suara_ralat', ev && ev.error); };
          if (bilaSiap) {
            var sudahPanggil = false;
            var panggilSekali = function () {
              if (sudahPanggil) return;
              sudahPanggil = true;
              bilaSiap();
            };
            ucap.onend = function () { suaraMula = true; diag('suara_tamat', ''); panggilSekali(); };
            ucap.onerror = function (ev) { diag('suara_ralat', ev && ev.error); panggilSekali(); };
            // Jaring keselamatan — sesetengah pelayar kadang tak panggil
            // onend/onerror, jadi pastikan ulangan tetap jadi lepas 8 saat
            // walaupun begitu.
            setTimeout(panggilSekali, 8000);
          }
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(ucap);
        } catch (e) {
          if (bilaSiap) setTimeout(bilaSiap, 1500);
        }
      }

      // Bunyi loceng + panggilan suara diulang 2 kali supaya pelanggan lebih
      // pasti perasan giliran dia dipanggil. Ulangan ke-2 tunggu BETUL-BETUL
      // sehingga suara pertama habis dituturkan (bukan masa tetap) + 2 saat
      // lagi, supaya tak bertindih walaupun nama panjang.
      // Jika skrin tiket sedang tersembunyi (cth. telefon baru tukar ke
      // WhatsApp, atau skrin dikunci), pelayar sering senyapkan bunyi halaman —
      // jadi diulang sekali lagi sebaik pesakit kembali ke skrin ini.
      var umumTertunda = false;
      // Skrin besar "ANDA DIPANGGIL" — penting pada iPhone/Safari yang menyenyapkan
      // bunyi & suara sehingga skrin disentuh: ketukan pada butang di sini membuka
      // kunci bunyi dan terus menyebut nombor, jadi pesakit tetap dapat tahu
      // walaupun belum pernah tekan "Sahkan No Giliran".
      function paparPanggilan() {
        diag('overlay', 'hidden=' + document.hidden + ' vis=' + document.visibilityState);
        try { document.title = '🔔 ' + ${JSON.stringify(t(lang, 'ANDA DIPANGGIL'))} + ' - ' + noSendiri; } catch (e) {}
        try { if (navigator.vibrate) navigator.vibrate([500, 250, 500, 250, 500]); } catch (e) {}
        if (overlayEl) overlayEl.style.display = '';
      }
      function tutupPanggilan() {
        if (overlayEl) overlayEl.style.display = 'none';
        try { document.title = judulAsal; } catch (e) {}
      }
      // Hentikan pengumuman "dipanggil" yang sedang berjalan atau tertunda:
      // matikan rantaian ulangan (siriUmum), potong suara telefon yang mungkin
      // tersangkut dalam baris gilir pelayar semasa skrin tersembunyi (ia akan
      // bersuara sendiri sebaik skrin kembali), dan hentikan fail audio.
      function batalPengumuman() {
        siriUmum++;
        umumTertunda = false;
        try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
        try { if (elLoceng) elLoceng.pause(); } catch (e) {}
      }
      // Pesakit kembali ke skrin ini selepas pengumuman dimainkan semasa skrin
      // tersembunyi (bunyi mungkin disenyapkan pelayar). Ulang HANYA jika
      // pelayan masih kata giliran ini sedang dipanggil — status dalam
      // pembolehubah boleh lapuk kerana pemasa dilambatkan semasa skrin tutup,
      // dan tanpa semakan ini nombor yang sudah ditanda selesai dipanggil semula.
      function ulangJikaMasihDipanggil() {
        batalPengumuman();
        fetch('/giliran/status/' + id + '/json', { cache: 'no-store' }).then(function (r2) { return r2.json(); }).then(function (data) {
          if (data && data.status === 'dipanggil') {
            if (BILIK_N >= 2 && data.bilik) setBilik(data.bilik);
            diag('ulang_panggil', 'masih dipanggil');
            umumkanBunyiDipanggil();
          } else {
            diag('ulang_batal', (data && data.status) || 'tiada');
            if (data && data.status && data.status !== 'dipanggil') tutupPanggilan();
          }
        }).catch(function () {
          if (lastStatus === 'dipanggil') umumkanBunyiDipanggil();
        });
      }
      function bukaKunciBunyi(sertaiLoceng) {
        if (sertaiLoceng !== false) bukaKunciLoceng();
        try {
          if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          if (audioCtx.state === 'suspended') audioCtx.resume();
          diag('kunci', 'ctx=' + audioCtx.state);
        } catch (e) {}
        try {
          var senyap = new SpeechSynthesisUtterance(' ');
          senyap.volume = 0;
          window.speechSynthesis.speak(senyap);
          kemaskiniSenaraiSuara();
        } catch (e) {}
      }
      // Sebarang sentuhan pertama pada halaman pun cukup untuk membuka kunci bunyi.
      // Ulang pada sentuhan seterusnya sehingga berjaya (sentuhan yang cuma
      // menatal skrin tak dikira sebagai gerak isyarat oleh iOS), maks. 30 kali.
      (function () {
        var cubaan = 0;
        function sekali() {
          cubaan++;
          bukaKunciBunyi();
          if ((loncengBuka && audioCtx && audioCtx.state === 'running') || cubaan >= 30) {
            document.removeEventListener('touchend', sekali, true);
            document.removeEventListener('click', sekali, true);
          }
        }
        document.addEventListener('touchend', sekali, true);
        document.addEventListener('click', sekali, true);
      })();
      if (overlayEl) {
        document.getElementById('btn-dengar-panggilan').addEventListener('click', function () {
          diag('ketuk_dengar', '');
          bukaKunciBunyi(false);
          umumkanBunyiDipanggil();
        });
        document.getElementById('btn-tutup-panggilan').addEventListener('click', tutupPanggilan);
      }

      function umumkanDipanggil() {
        if (BILIK_N >= 2 && !bilikPanggil) {
          // Bilik belum diketahui (halaman dibuka selepas dipanggil): tanya pelayan dahulu.
          paparPanggilan();
          fetch('/giliran/status/' + id + '/json', { cache: 'no-store' }).then(function (r2) { return r2.json(); }).then(function (d) {
            if (d && d.bilik) setBilik(d.bilik);
          }).catch(function () {}).then(function () { umumkanBunyiDipanggil(); });
          return;
        }
        paparPanggilan();
        umumkanBunyiDipanggil();
      }
      // Hanya SATU rantaian pengumuman aktif pada satu masa: bila pesakit ketuk
      // "Tekan untuk dengar" semasa pengumuman automatik masih berjalan,
      // rantaian lama dihentikan (jika tidak, suara saling memotong — rekod
      // diagnostik menunjukkan ralat 'canceled' berulang).
      var siriUmum = 0, suaraMula = false;
      // Telefon (bukan iPhone) yang ada suara Melayu sendiri: guna suara itu dahulu
      // (lebih semula jadi). iPhone sentiasa guna fail audio kerana suara telefon
      // disenyapkan oleh suis senyap.
      function suaraTelefonMelayuAda() {
        if (!ADA_BM || eIos || !('speechSynthesis' in window)) return false;
        if (!suaraSenarai.length) kemaskiniSenaraiSuara();
        for (var i = 0; i < suaraSenarai.length; i++) {
          if ((suaraSenarai[i].lang || '').toLowerCase().indexOf('ms') === 0) return true;
        }
        return false;
      }
      function umumkanBunyiDipanggil() {
        if (BILIK_N >= 2) {
          urlPengumuman = urlBilik[bilikPanggil] || null;
          if (!urlPengumuman) sediaBilik(bilikPanggil);
        }
        var siri = ++siriUmum;
        umumTertunda = !!document.hidden;
        if (suaraTelefonMelayuAda()) {
          suaraMula = false;
          diag('pengumuman', 'suara telefon Melayu');
          umumSuaraTelefon(siri);
          // Jaring keselamatan: jika suara telefon tak bermula dalam 6 saat
          // (loceng 2.2s + jeda 0.5s berlalu dahulu; cth. pelayar menyekat suara),
          // guna fail audio yang sudah sedia. Suara telefon dibatalkan dahulu
          // supaya tak berbunyi serentak dengan fail audio.
          setTimeout(function () {
            if (siri !== siriUmum || suaraMula || !urlPengumuman) return;
            diag('pengumuman', 'suara telefon senyap -> fail audio');
            var siri2 = ++siriUmum;
            try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
            mainkanPengumuman(siri2, function () {});
          }, 6000);
          return;
        }
        if (mainkanPengumuman(siri, function () { umumSuaraTelefon(siri); })) return;
        umumSuaraTelefon(siri);
      }
      // Gantian: loceng + suara speechSynthesis telefon (boleh disenyapkan oleh
      // suis senyap iPhone).
      function umumSuaraTelefon(siri) {
        // Urutan: loceng (habis sepenuhnya) -> jeda 0.5s -> suara -> jeda 2s ->
        // loceng -> jeda 0.5s -> suara. Sama seperti fail audio pengumuman.
        bunyikanLoceng(function () {
          setTimeout(function () {
            if (siri !== siriUmum) return;
            sebutGiliranSaya(function () {
              if (siri !== siriUmum) return;
              setTimeout(function () {
                if (siri !== siriUmum) return;
                bunyikanLoceng(function () {
                  setTimeout(function () { if (siri === siriUmum) sebutGiliranSaya(); }, 500);
                });
              }, 2000);
            });
          }, 500);
        });
      }

      var cubaanLepasSelesai = 0;
      var sudahLaporPoll = false;
      function kemaskini() {
        fetch('/giliran/status/' + id + '/json').then(function (r2) { return r2.json(); }).then(function (data) {
          if (data.error) return;
          if (!sudahLaporPoll) { sudahLaporPoll = true; diag('poll_ok', data.status + ' hidden=' + document.hidden); }
          if (BILIK_N >= 2 && data.status === 'dipanggil' && data.bilik) setBilik(data.bilik);
          if (data.status !== lastStatus) {
            diag('status', lastStatus + '->' + data.status + ' hidden=' + document.hidden + ' vis=' + document.visibilityState);
            statusBadge.textContent = statusLabelMap[data.status] || data.status;
            statusBadge.className = 'badge badge-' + data.status;
            if (data.status === 'dipanggil' && lastStatus === 'menunggu') {
              umumkanDipanggil();
            }
            // Giliran sudah selesai / ditunda: hentikan sebarang pengumuman
            // "dipanggil" yang masih tertunda atau tersangkut supaya tak
            // dimainkan semula selepas itu.
            if (data.status !== 'dipanggil' && lastStatus === 'dipanggil') {
              batalPengumuman();
              tutupPanggilan();
            }
            if (data.status !== 'menunggu') {
              bakiWrap.style.display = 'none';
              if (anggaranEl) anggaranEl.style.display = 'none';
            }
            lastStatus = data.status;
          }
          if (data.status === 'menunggu') {
            noSemasaEl.textContent = data.sedang_dilayan || '-';
            bakiEl.textContent = data.baki;
            if (anggaranEl && anggaranNilaiEl) {
              if (data.anggaran) { anggaranNilaiEl.textContent = data.anggaran; anggaranEl.style.display = ''; }
              else { anggaranEl.style.display = 'none'; }
            }
            if (!sudahAmaranAwal && typeof data.baki === 'number' && data.baki <= 3) {
              sudahAmaranAwal = true;
              bunyikanAmaranAwal();
              amaranAwalEl.style.display = '';
              amaranAwalEl.innerHTML = ${JSON.stringify(t(lang, '🔔 Giliran anda hampir tiba — sila bergerak ke klinik sekarang!'))};
            }
          }
          if (data.status === 'selesai') {
            tutupPanggilan();
            paparSelesai();
            lepasWakeLock();
            wlPapar('');
            try { localStorage.removeItem('giliranAktif'); } catch (e) {}
            paparBayaranJikaSelesai(data.jumlah_rm);
            cubaanLepasSelesai++;
            // Staff mungkin rekod bayaran sekejap lepas tandakan selesai —
            // terus poll seketika (maks ~10 minit) supaya jumlah muncul bila
            // staff selesai rekod, bukan terus berhenti serta-merta.
            var jumlahSudahAda = data.jumlah_rm !== null && data.jumlah_rm !== undefined;
            if (intervalId && (jumlahSudahAda || cubaanLepasSelesai > 120)) {
              clearInterval(intervalId);
            }
          }
        }).catch(function () {});
      }

      // Kekalkan skrin menyala (maks. 60 minit) supaya telefon tak tidur dan
      // pesakit tak terlepas panggilan. Pelayar lepaskan kunci ini sendiri bila
      // skrin ditutup atau tab disembunyi — dipohon semula bila skrin kembali.
      var WL_MAKS_MS = 60 * 60 * 1000;
      var WL_T = {
        aktif: ${JSON.stringify(t(lang, '🔆 Skrin akan kekal menyala sehingga 1 jam supaya anda tak terlepas panggilan.'))},
        tiada: ${JSON.stringify(t(lang, '⚠️ Telefon ini tak dapat kekalkan skrin menyala. Jangan kunci telefon, atau hidupkan notifikasi telefon di bawah.'))},
        tamat: ${JSON.stringify(t(lang, '⏱️ Skrin menyala 1 jam sudah tamat.'))},
        sambung: ${JSON.stringify(t(lang, 'Sambung 1 jam lagi'))}
      };
      var wlKunci = null, wlMula = 0, wlTimer = null, wlTamat = false;
      var wlInfo = document.getElementById('wl-info');
      function wlPapar(html) {
        if (!wlInfo) return;
        wlInfo.style.display = html ? '' : 'none';
        wlInfo.innerHTML = html || '';
      }
      function mintaWakeLock() {
        if (!wlMula || wlTamat || lastStatus === 'selesai') return;
        if (!('wakeLock' in navigator)) { wlPapar(WL_T.tiada); return; }
        if (wlKunci && wlKunci.released) wlKunci = null;
        if (document.hidden || wlKunci) return;
        navigator.wakeLock.request('screen').then(function (kunci) {
          wlKunci = kunci;
          kunci.addEventListener('release', function () { if (wlKunci === kunci) wlKunci = null; });
          wlPapar(WL_T.aktif);
        }).catch(function () { wlPapar(WL_T.tiada); });
      }
      function lepasWakeLock() {
        if (wlTimer) { clearTimeout(wlTimer); wlTimer = null; }
        if (wlKunci) { try { wlKunci.release(); } catch (e) {} wlKunci = null; }
      }
      function tamatWakeLock() {
        wlTamat = true;
        lepasWakeLock();
        wlPapar(WL_T.tamat + ' <button type="button" id="wl-sambung" style="margin-top:6px;">' + WL_T.sambung + '</button>');
      }
      function mulaWakeLock() {
        if (!wlMula) {
          wlMula = Date.now();
          wlTimer = setTimeout(tamatWakeLock, WL_MAKS_MS);
        }
        mintaWakeLock();
      }
      if (wlInfo) {
        wlInfo.addEventListener('click', function (e) {
          if (e.target && e.target.id === 'wl-sambung') { wlTamat = false; wlMula = 0; mulaWakeLock(); }
        });
      }
      document.addEventListener('visibilitychange', function () {
        diag('lihat', document.visibilityState);
        if (document.hidden) return;
        mintaWakeLock();
        if (umumTertunda) {
          umumTertunda = false;
          ulangJikaMasihDipanggil();
        }
        // Timer dilambatkan/dihentikan semasa skrin tutup — kejar status terkini serta-merta.
        if (intervalId) kemaskini();
      });
      // Ingat giliran aktif pada telefon ini supaya boleh dibuka semula jika tab tertutup.
      try { if (lastStatus !== 'selesai') localStorage.setItem('giliranAktif', JSON.stringify({ id: id, t: Date.now() })); } catch (e) {}

      function aktifkanBunyi(papar) {
        if (papar) bukaKunciLoceng();
        try {
          if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          if (audioCtx.state === 'suspended') audioCtx.resume();
        } catch (e) {}
        diag(papar ? 'sahkan' : 'auto_aktif', 'ctx=' + (audioCtx ? audioCtx.state : 'tiada'));
        try {
          var ujian = new SpeechSynthesisUtterance(' ');
          ujian.volume = 0;
          window.speechSynthesis.speak(ujian);
          kemaskiniSenaraiSuara();
        } catch (e) {}
        if (papar) {
          statusBunyi.innerHTML = '<span class="notis-kelip">' + ${JSON.stringify(t(lang, '⚠️ AMARAN: JANGAN TUTUP SKRIN INI ⚠️'))} + '</span><br/><span style="color:var(--danger);font-weight:700;">' + ${JSON.stringify(t(lang, 'Nombor giliran anda disahkan ✅ — biarkan skrin ini terbuka sehingga dipanggil.'))} + '</span>';
          btnAktif.disabled = true;
          btnAktif.style.opacity = '0.6';
        }
        mulaWakeLock();
        if (intervalId) clearInterval(intervalId);
        kemaskini();
        intervalId = setInterval(kemaskini, 5000);
      }

      if (gated) {
        // Pautan status dibuka semula (bukan terus lepas isi borang) — nombor
        // & status disembunyikan dahulu; pesakit kena tekan "Sila Dapatkan No
        // Giliran" dulu baru nombor keluar & bunyi diaktifkan sekali gus.
        btnDapatkan.addEventListener('click', function () {
          if (window.__hidupkanNotifBilaSahkan) window.__hidupkanNotifBilaSahkan();
          var sudahDipanggil = lastStatus === 'dipanggil';
          btnDapatkan.style.display = 'none';
          kontenGiliran.style.display = '';
          btnAktif.style.display = 'none';
          aktifkanBunyi(true);
          // Pautan dibuka semula (cth. tab dibuang pelayar semasa di WhatsApp)
          // selepas giliran sudah dipanggil: tiada peralihan untuk dikesan,
          // jadi umumkan sekarang.
          if (sudahDipanggil) umumkanDipanggil();
        });
      } else {
        // Cuba aktifkan automatik serta-merta (senyap, tanpa papar mesej) —
        // berjaya pada kebanyakan Android/Chrome sebab muka surat ni dibuka
        // hasil tap pengguna pada langkah sebelum ini. Butang "Sahkan No
        // Giliran" tetap ada untuk pesakit tekan (tindakan semula jadi lepas
        // daftar), dan tap itu sekali gus pastikan bunyi aktif walaupun pada
        // pelayar yang sekat bunyi automatik (cth. Safari iPhone).
        aktifkanBunyi(false);
        btnAktif.addEventListener('click', function () {
          if (window.__hidupkanNotifBilaSahkan) window.__hidupkanNotifBilaSahkan();
          aktifkanBunyi(true);
        });
      }
    })();
    </script>
  `;
}

// "Baki sebelum anda" = kedudukan sebenar dalam barisan: bilangan pesakit YANG MASIH MENUNGGU hari klinik
// pesakit itu dan giliran mereka tiba sebelum atau sama dengan pesakit ini (termasuk pesakit sendiri), ikut
// susunan sebenar barisan (pesakit yang ditunda ke hujung ikut ditunda_pada). Dahulu dikira no. giliran
// tolak no. yang sedang dilayan; bila tiada sesiapa sedang dilayan (semua sudah selesai) nilainya jadi
// no. giliran sendiri (cth. #22 -> "22 sebelum anda", anggaran "lebih 2 jam") walaupun tiada sesiapa di hadapan.
// Selain status "menunggu" (nilai tidak dipapar) atau jika pertanyaan gagal, guna kiraan lama.
export async function bakiBarisan(db: ReturnType<typeof sql>, id: number | string, status: unknown, noGiliran: number, sedangDilayan: number): Promise<number> {
  const lama = Math.max(0, noGiliran - sedangDilayan);
  if (status !== 'menunggu') return lama;
  try {
    const rows = await db`
      SELECT count(*)::int AS kedudukan
      FROM pesakit_giliran w, pesakit_giliran me
      WHERE me.id = ${id} AND w.status = 'menunggu'
        AND (w.dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = (me.dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date
        AND (COALESCE(w.ditunda_pada, w.dicipta_pada), w.id) <= (COALESCE(me.ditunda_pada, me.dicipta_pada), me.id)
    `;
    const n = Number((rows as any[])[0]?.kedudukan);
    return Number.isFinite(n) && n >= 1 ? n : lama;
  } catch {
    return lama;
  }
}

// Kiraan giliran atomik (bukan COUNT(*) biasa) supaya dua pesakit yang ambil
// giliran serentak (cth. dalam saat yang sama) tak boleh dapat no. yang sama.
export async function ambilNomborGiliran(db: ReturnType<typeof sql>, profil: { id: number; nama: string; no_telefon: string; no_kp: string; alamat: string }, jangkaanTibaMinit: number | null = null) {
  const kaunterRows = await db`
    INSERT INTO giliran_kaunter (tarikh, seterusnya)
    VALUES (((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date, 1)
    ON CONFLICT (tarikh) DO UPDATE SET seterusnya = giliran_kaunter.seterusnya + 1
    RETURNING seterusnya
  `;
  const noGiliran = kaunterRows[0].seterusnya as number;
  const inserted = await db`INSERT INTO pesakit_giliran (no_giliran, nama, no_telefon, no_kp, alamat, profil_id, jangkaan_tiba_minit) VALUES (${noGiliran}, ${profil.nama}, ${profil.no_telefon}, ${profil.no_kp}, ${profil.alamat}, ${profil.id}, ${jangkaanTibaMinit}) RETURNING id`;
  const id = inserted[0].id as number;
  const current = await db`SELECT no_giliran FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
  const sedangDilayan = current.length ? (current[0].no_giliran as number) : 0;
  const baki = await bakiBarisan(db, id, 'menunggu', noGiliran, sedangDilayan);
  return { id, noGiliran, sedangDilayan, baki };
}

giliranRoute.post('/giliran', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const form = await c.req.formData();
  const nama = String(form.get('nama') || '').trim();
  const no_kp = String(form.get('no_kp') || '').trim();
  const alamat = String(form.get('alamat') || '').trim();
  const no_telefon = String(form.get('no_telefon') || '').trim();
  const jangkaanTibaRaw = String(form.get('jangkaan_tiba_minit') || '').trim();
  const jangkaanTibaMinit = jangkaanTibaRaw ? parseInt(jangkaanTibaRaw, 10) : null;
  // Nama & no. telefon bimbit sah wajib — no. telefon dipakai admin untuk
  // hantar WhatsApp terima kasih. Papar ralat dengan butang "Kembali" supaya
  // maklumat yang sudah ditaip (cth. hasil scan IC) tidak hilang.
  const ralatDaftar = semakNamaTelefon(nama, no_telefon);
  if (ralatDaftar) {
    const bodyRalat = `
      <div class="card" style="text-align:center;">
        <h2>${t(lang, 'Maklumat belum lengkap')}</h2>
        <p style="color:var(--danger);font-weight:700;">${t(lang, ralatDaftar)}</p>
        <a class="btn" href="javascript:history.back()" style="display:block;">${t(lang, 'Kembali & betulkan')}</a>
      </div>`;
    return c.html(page({ title: t(lang, 'Ambil Giliran'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: bodyRalat, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }), 400);
  }
  const db = sql(c.env);
  // Pendaftaran (profil) buat sekali sahaja per no. telefon — lawatan akan
  // datang guna semula profil yang sama, tak payah isi borang lagi.
  const tokenBaru = crypto.randomUUID();
  const profilRows = await db`
    INSERT INTO pesakit_profil (token, nama, no_kp, alamat, no_telefon)
    VALUES (${tokenBaru}, ${nama}, ${no_kp}, ${alamat}, ${no_telefon})
    ON CONFLICT (no_telefon) DO UPDATE SET nama = EXCLUDED.nama, no_kp = EXCLUDED.no_kp, alamat = EXCLUDED.alamat
    RETURNING id, token
  `;
  const token = profilRows[0].token as string;
  const profilId = profilRows[0].id as number;

  // Elak nombor berganda: orang yang SAMA (no. telefon + nama sama) yang masih
  // ada giliran aktif hari ini terus dibawa ke tiketnya — cth. butang daftar
  // ditekan dua kali, atau borang dihantar semula. Ahli keluarga lain (nama
  // berbeza, telefon sama) tetap dapat nombor baharu.
  const sama = await db`
    SELECT id FROM pesakit_giliran
    WHERE no_telefon = ${no_telefon}
      AND lower(btrim(nama)) = lower(btrim(${nama}))
      AND status IN ('menunggu', 'dipanggil')
      AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
    ORDER BY dicipta_pada DESC LIMIT 1
  `;
  let giliranId: number;
  if (sama.length > 0) {
    giliranId = (sama[0] as any).id as number;
  } else {
    giliranId = (await ambilNomborGiliran(db, { id: profilId, nama, no_telefon, no_kp, alamat }, jangkaanTibaMinit)).id;
  }

  // POST-Redirect-GET: tiket dipaparkan melalui GET supaya bila halaman dimuat
  // semula (pelayar buang tab, tarik untuk refresh, buka semula dari WhatsApp)
  // tiada amaran "Confirm Form Resubmission" — dan menekan "Continue" tidak lagi
  // menghantar borang sekali lagi (yang dulu mengambil nombor giliran baharu).
  return c.redirect(`/p/${token}/tiket/${giliranId}?baru=1`, 303);
});

// Tiket pesakit selepas daftar / ambil nombor (sasaran redirect POST di atas).
// Paparan sama seperti keputusan POST dahulu (nombor terus kelihatan, tidak
// "gated"), tetapi melalui GET jadi selamat dimuat semula. Status sebenar
// dipaparkan — tiket yang sudah selesai terus papar skrin selesai.
giliranRoute.get('/p/:token/tiket/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const token = c.req.param('token');
  const id = c.req.param('id');
  const db = sql(c.env);
  const profilRows = await db`SELECT id, nama, no_telefon FROM pesakit_profil WHERE token = ${token}`;
  if (profilRows.length === 0) {
    return c.html(page({ title: t(lang, 'Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Pautan tidak sah. Sila daftar semula di ')}<a href="/giliran">${t(lang, 'sini')}</a>.</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }), 404);
  }
  const profil = profilRows[0] as any;
  if (!/^\d{1,12}$/.test(id)) return c.redirect(`/p/${token}`, 302);
  const rows = await db`
    SELECT no_giliran, nama, status, jangkaan_tiba_minit FROM pesakit_giliran
    WHERE id = ${id} AND (profil_id = ${profil.id} OR no_telefon = ${profil.no_telefon})
  `;
  if (rows.length === 0) return c.redirect(`/p/${token}`, 302);
  const r = rows[0] as any;
  const current = await db`SELECT no_giliran FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
  const sedangDilayan = current.length ? (current[0].no_giliran as number) : 0;
  const baki = await bakiBarisan(db, id, r.status, r.no_giliran, sedangDilayan);
  const anggaran = await anggaranTiket(db, r.status, baki, lang);
  const url = new URL(c.req.url);
  const pautanPeribadi = `${url.protocol}//${url.host}/p/${token}`;
  const baru = c.req.query('baru') === '1';
  const body = `
    ${r.status === 'selesai' ? '' : `<p id="ayat-tunggu" class="muted" style="text-align:center;margin:0 0 14px;">${t(lang, 'Terima kasih, ')}<b style="color:var(--ink);">${escapeHtml(r.nama)}</b>${t(lang, ' — biarkan skrin ini terbuka sehingga giliran anda tiba.')}</p>`}
    ${statusBunyiBody({ anggaran, nBilik: bilikN(tetapan), id, noGiliran: r.no_giliran, nama: r.nama, status: r.status, sedangDilayan, baki, jangkaanTibaMinit: r.jangkaan_tiba_minit, qrBayaranUrl: tetapan.qr_bayaran_url, namaKlinik: tetapan.nama_klinik, alamat: tetapan.alamat, logoUrl: tetapan.logo_url, lang })}
    ${banerDoktorTiadaHtml(tetapan, lang)}
    ${pasangAppHtml(lang)}
    ${baru ? `<div class="card" style="text-align:center;">
      <h2 style="margin-top:0;">${t(lang, '⭐ Penting — Simpan Pautan Peribadi Anda')}</h2>
      <p class="muted">${t(lang, 'Pautan ini khas untuk anda sahaja. Lawatan akan datang, terus buka pautan ini — ')}<b>${t(lang, 'tak payah isi borang lagi')}</b>${t(lang, ', terus boleh tekan dapatkan no. giliran.')}</p>
      <input readonly value="${escapeHtml(pautanPeribadi)}" onclick="this.select()" style="font-size:.82rem;" />
    </div>` : ''}
  `;
  return c.html(page({ title: t(lang, 'Nombor Giliran'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, manifestToken: token, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

// Pautan peribadi pelanggan (disimpan sekali, guna selama-lamanya). Buka
// pautan ni tak minta apa-apa — terus kenal pelanggan & papar butang untuk
// dapatkan no. giliran hari ini (atau terus papar giliran aktif kalau ada).
giliranRoute.get('/p/:token', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const token = c.req.param('token');
  const db = sql(c.env);
  const profilRows = await db`SELECT id, nama, no_kp, alamat, no_telefon FROM pesakit_profil WHERE token = ${token}`;
  if (profilRows.length === 0) {
    return c.html(page({ title: t(lang, 'Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Pautan tidak sah. Sila daftar semula di ')}<a href="/giliran">${t(lang, 'sini')}</a>.</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const profil = profilRows[0] as any;
  const aktif = await db`
    SELECT id, no_giliran, status, jangkaan_tiba_minit FROM pesakit_giliran
    WHERE no_telefon = ${profil.no_telefon}
      AND status IN ('menunggu', 'dipanggil')
      AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
    ORDER BY dicipta_pada DESC LIMIT 1
  `;

  let kad: string;
  if (aktif.length > 0) {
    const r = aktif[0] as any;
    const current = await db`SELECT no_giliran FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
    const sedangDilayan = current.length ? (current[0].no_giliran as number) : 0;
    const baki = await bakiBarisan(db, r.id, r.status, r.no_giliran, sedangDilayan);
    const anggaran = await anggaranTiket(db, r.status, baki, lang);
    kad = statusBunyiBody({ anggaran, nBilik: bilikN(tetapan), id: r.id, noGiliran: r.no_giliran, nama: profil.nama, status: r.status, sedangDilayan, baki, gated: true, jangkaanTibaMinit: r.jangkaan_tiba_minit, qrBayaranUrl: tetapan.qr_bayaran_url, namaKlinik: tetapan.nama_klinik, alamat: tetapan.alamat, logoUrl: tetapan.logo_url, lang });
  } else {
    const huruf = (tetapan.nama_klinik || 'K').trim().charAt(0).toUpperCase() || 'K';
    kad = `
      <div class="tiket">
        <div class="tiket-header">
          <div class="tiket-klinik-row">
            ${avatarKlinikHtml(tetapan.logo_url, huruf)}
            <div>
              <p class="tiket-klinik-nama">${escapeHtml(tetapan.nama_klinik)}</p>
              <p class="tiket-klinik-alamat">${escapeHtml(tetapan.alamat || t(lang, 'Giliran Digital'))}</p>
            </div>
          </div>
        </div>
        <div class="tiket-number-section">
          <p style="margin:0 0 4px;">${t(lang, 'Hai, ')}<b>${escapeHtml(profil.nama)}</b> 👋</p>
          <p class="muted" style="margin:0 0 16px;">${t(lang, 'Tiada giliran aktif sekarang.')}</p>
          <form method="post" action="/p/${token}/ambil">
            <label style="text-align:left;">${t(lang, 'Jangkaan sampai klinik (pilihan)')}</label>
            <select name="jangkaan_tiba_minit">
              <option value="">${t(lang, 'Sudah berada di klinik / tidak pasti')}</option>
              <option value="15">${t(lang, '≈15 minit lagi')}</option>
              <option value="30">${t(lang, '≈30 minit lagi')}</option>
              <option value="45">${t(lang, '≈45 minit lagi')}</option>
              <option value="60">${t(lang, '≈1 jam lagi')}</option>
            </select>
            <button type="submit" class="tiket-cta" style="width:100%;border:none;border-radius:14px;padding:18px;font-size:1.15rem;font-weight:700;">${t(lang, '📋 Dapatkan No Giliran')}</button>
          </form>
        </div>
      </div>
    `;
  }

  const body = `
    ${kad}
    ${banerDoktorTiadaHtml(tetapan, lang)}
    ${pasangAppHtml(lang)}
  `;
  return c.html(page({ title: t(lang, 'Giliran Saya'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, manifestToken: token, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

giliranRoute.post('/p/:token/ambil', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const token = c.req.param('token');
  const form = await c.req.formData();
  const jangkaanTibaRaw = String(form.get('jangkaan_tiba_minit') || '').trim();
  const jangkaanTibaMinit = jangkaanTibaRaw ? parseInt(jangkaanTibaRaw, 10) : null;
  const db = sql(c.env);
  const profilRows = await db`SELECT id, nama, no_kp, alamat, no_telefon FROM pesakit_profil WHERE token = ${token}`;
  if (profilRows.length === 0) {
    return c.html(page({ title: t(lang, 'Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Pautan tidak sah. Sila daftar semula di ')}<a href="/giliran">${t(lang, 'sini')}</a>.</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const profil = profilRows[0] as any;
  // Langkah selamat — elak nombor berganda kalau butang ditekan dua kali /
  // dah ada giliran aktif untuk hari ini.
  const aktif = await db`
    SELECT id FROM pesakit_giliran
    WHERE no_telefon = ${profil.no_telefon}
      AND status IN ('menunggu', 'dipanggil')
      AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
    LIMIT 1
  `;
  if (aktif.length > 0) {
    return c.redirect(`/p/${token}`, 303);
  }

  const { id } = await ambilNomborGiliran(db, profil, jangkaanTibaMinit);
  // POST-Redirect-GET (lihat catatan di POST /giliran): tiada "Confirm Form Resubmission".
  return c.redirect(`/p/${token}/tiket/${id}`, 303);
});

// JSON ringkas untuk skrin "Semak Status Giliran" poll setiap beberapa saat
// (supaya bunyi/suara boleh bunyi di telefon pesakit sendiri bila giliran dia
// tiba, tanpa reload penuh — reload penuh akan putuskan kebenaran bunyi yang
// dah diaktifkan oleh pesakit).
giliranRoute.get('/giliran/status/:id/json', async (c) => {
  const id = c.req.param('id');
  const db = sql(c.env);
  const rows = await db`SELECT no_giliran, status, bilik FROM pesakit_giliran WHERE id = ${id}`;
  if (rows.length === 0) return c.json({ error: 'tiada_rekod' }, 404);
  const r = rows[0] as any;
  const current = await db`SELECT no_giliran FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
  const sedangDilayan = current.length ? (current[0].no_giliran as number) : 0;
  const baki = await bakiBarisan(db, id, r.status, r.no_giliran, sedangDilayan);
  const anggaran = await anggaranTiket(db, r.status, baki, getLang(c));
  let jumlahRm: number | null = null;
  if (r.status === 'selesai') {
    const bayaranRows = await db`SELECT jumlah_rm FROM bayaran WHERE giliran_id = ${id} ORDER BY dicipta_pada DESC LIMIT 1`;
    if (bayaranRows.length > 0) jumlahRm = Number((bayaranRows[0] as any).jumlah_rm);
  }
  const bilikPesakit = r.status === 'dipanggil' && Number.isInteger(Number(r.bilik)) && Number(r.bilik) >= 1 && Number(r.bilik) <= 9 ? Number(r.bilik) : null;
  return c.json({ no_giliran: r.no_giliran as number, status: r.status as string, sedang_dilayan: sedangDilayan, baki, anggaran, jumlah_rm: jumlahRm, bilik: bilikPesakit });
});

giliranRoute.get('/giliran/status/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const id = c.req.param('id');
  const db = sql(c.env);
  const rows = await db`SELECT no_giliran, nama, status, jangkaan_tiba_minit FROM pesakit_giliran WHERE id = ${id}`;
  if (rows.length === 0) {
    return c.html(page({ title: t(lang, 'Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p>${t(lang, 'Rekod tidak dijumpai.')}</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const r = rows[0] as any;
  const current = await db`SELECT no_giliran FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC LIMIT 1`;
  const sedangDilayan = current.length ? (current[0].no_giliran as number) : 0;
  const baki = await bakiBarisan(db, id, r.status, r.no_giliran, sedangDilayan);
  const anggaran = await anggaranTiket(db, r.status, baki, lang);

  const body = `
    ${statusBunyiBody({ anggaran, nBilik: bilikN(tetapan), id, noGiliran: r.no_giliran, nama: r.nama, status: r.status, sedangDilayan, baki, gated: true, jangkaanTibaMinit: r.jangkaan_tiba_minit, qrBayaranUrl: tetapan.qr_bayaran_url, namaKlinik: tetapan.nama_klinik, alamat: tetapan.alamat, logoUrl: tetapan.logo_url, lang })}
    ${banerDoktorTiadaHtml(tetapan, lang)}
  `;
  return c.html(page({ title: t(lang, 'Status Giliran'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});
