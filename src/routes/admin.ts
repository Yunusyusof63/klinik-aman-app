import { Hono } from 'hono';
import type { Env } from '../db';
import { sql, getTetapan } from '../db';
import { page, escapeHtml } from '../layout';
import { verifyAdminPassword, verifyStaffPassword, hashPassword, createSession, ambilAkses, getCookie, setCookie, clearCookie } from '../auth';
import { MODUL, IZIN_LALAI, bolehLaluan, bolehModul, bacaIzin, simpanIzin, type Akses } from '../akses';
import { jam12, jam12Html, tempohBertugas, minitBertugas, formatMinit, tarikhPendek, bulanSah } from '../hadir';
import { muatMcLawatan, muatResitLawatan, binaPautanWaDokumen } from '../dokumen';
import { TOKEN_MC_SAH } from '../pesanwa';
import { ocrPerbelanjaan } from '../ocr';
import { getLang, t, butangTukarBahasa, type Lang } from '../i18n';
import { nomborWaSah, formatNoPapar, muatNoWaKlinik, semakNoWaKlinik, pilihPenghantar, balikAdminSelamat } from '../telefon';
import { muatWaDihantar, muatWaMasa, sudahDihantarUntukLawatan, kelasWa, kelasWaSemua, atrWa, waTandaSnippet, KUNCI_WA_SAH } from '../watanda';
import { hantarPanggilan, telegramApi } from '../notif';
import { BILIK_MAKS, bilikN, bacaBilik, bilikSah, labelBilik } from '../bilik';
import { bacaMinitSeorang, kosongkanSimpananAnggaran } from '../anggaran';
import { infoDoktorStaf, bilikDoktorHariIni, pilihBilikSendiri, kiraBilikAuto, segerakDoktorHadir, bilikAutoSelepasMasuk, bilikAutoSelepasKeluar } from '../bilik_auto';
import { PILIHAN_PERCUMA, TEKS_UJI, janaGoogle, keBase64 } from '../suara_tts';
import { ambilNomborGiliran } from './giliran';
import { catatLog, labelTindakan, TINDAKAN_LOG_GAGAL } from '../log';
import { pasangRoutePanel, muatPanelAktif, sahkanPanel } from './panel';
import { skripUkurSaiz } from '../ukursaiz';
import { pasangRouteSusulan, muatTarikhSusulan, simpanTarikhSusulan, bacaTarikhSusulan } from './susulan';
import { binaSkema, pertanyaanJadual, binaCsv, namaMesra, tarikhFail, HAD_BARIS_JADUAL } from '../sandaran';
import { semakTemujanji, hariIniMy, tambahHari, fmtMasa12, fmtTarikhTemujanji, masaKePemilih, binaMesejTemujanji, statusPapar, type NilaiTemujanji } from '../temujanji';

export const adminRoute = new Hono<{ Bindings: Env }>();

// Ikon garis-tunggal ringkas (bukan emoji) untuk setiap pautan menu admin —
// gaya konsisten dengan sistem reka bentuk (lihat tandaJenama() di layout.ts).
const svgIkon = (laluan: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${laluan}</svg>`;
const ikonNav = {
  keluar: svgIkon('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>'),
  tetapan: svgIkon('<line x1="4" y1="6" x2="20" y2="6"/><circle cx="14" cy="6" r="2"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="8" cy="12" r="2"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="16" cy="18" r="2"/>'),
  paparan: svgIkon('<rect x="3" y="4" width="18" height="12" rx="2"/><line x1="8" y1="20" x2="16" y2="20"/><line x1="12" y1="16" x2="12" y2="20"/>'),
  akaun: svgIkon('<line x1="4" y1="20" x2="4" y2="12"/><line x1="12" y1="20" x2="12" y2="6"/><line x1="20" y1="20" x2="20" y2="15"/>'),
  staff: svgIkon('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.3"/><path d="M15.5 14.2c2.4.5 4.2 2.4 4.5 5.8"/>'),
  kehadiran: svgIkon('<circle cx="11" cy="12" r="8"/><path d="M11 7v5l3 3"/>'),
  pelanggan: svgIkon('<line x1="8" y1="6" x2="20" y2="6"/><line x1="8" y1="12" x2="20" y2="12"/><line x1="8" y1="18" x2="20" y2="18"/><circle cx="4" cy="6" r="1.3"/><circle cx="4" cy="12" r="1.3"/><circle cx="4" cy="18" r="1.3"/>'),
  doktor: svgIkon('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
  ubat: svgIkon('<rect x="3" y="8" width="18" height="8" rx="4"/><line x1="12" y1="8" x2="12" y2="16"/>'),
  bekalan: svgIkon('<rect x="2" y="7" width="12" height="9" rx="1"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/>'),
  pembekal: svgIkon('<path d="M3 9l1-5h16l1 5"/><path d="M4 9v10h16V9"/><path d="M9 19v-5h6v5"/>'),
  rekod: svgIkon('<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="16" y2="15"/>'),
};

// Ikon untuk kad statistik di dashboard (gaya "icon badge" bulat berwarna).
const ikonStat = {
  menunggu: svgIkon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>'),
  pesakit: svgIkon('<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/>'),
  wang: svgIkon('<circle cx="12" cy="12" r="9"/><path d="M9.5 15.5c.5 1 1.5 1.5 2.7 1.5 1.8 0 3-1 3-2.3 0-3-6-1.3-6-4.2 0-1.3 1.3-2.3 3-2.3 1.2 0 2.2.5 2.7 1.5M12 6.5v1.2M12 16.3v1.2"/>'),
  selesai: svgIkon('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>'),
  ubat: svgIkon('<rect x="3" y="9" width="18" height="6" rx="3"/><line x1="12" y1="9" x2="12" y2="15"/>'),
  purataMasa: svgIkon('<circle cx="12" cy="13" r="8"/><path d="M12 13V9"/><path d="M9 3h6"/>'),
};

function sapaanMasa(): string {
  const jam = parseInt(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()), 10);
  if (jam < 12) return 'Selamat Pagi';
  if (jam < 15) return 'Selamat Tengah Hari';
  if (jam < 19) return 'Selamat Petang';
  return 'Selamat Malam';
}

// Tarikh penuh Bahasa Melayu ikut zon waktu Malaysia (UTC+8, tiada DST jadi
// selamat guna offset tetap — teknik sama seperti kehadiran tester sistem lain).
function tarikhMalaysiaPenuh(): string {
  const HARI = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
  const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
  const my = new Date(Date.now() + 8 * 3600000);
  return `${HARI[my.getUTCDay()]}, ${my.getUTCDate()} ${BULAN[my.getUTCMonth()]} ${my.getUTCFullYear()}`;
}

// Ikon tambahan untuk reka bentuk papan pemuka baharu (header jenama, loceng,
// grid menu, nav bawah) — gaya sama (garis tunggal) seperti ikonNav/ikonStat.
const ikon2 = {
  logoKlinik: svgIkon('<path d="M12 3v7M8 7h8"/><rect x="5" y="10" width="14" height="10" rx="2"/>'),
  loceng: svgIkon('<path d="M6 10a6 6 0 0 1 12 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6Z"/><path d="M10 19a2 2 0 0 0 4 0"/>'),
  nadi: svgIkon('<path d="M2 12h4l2-7 3 14 2-7h9"/>'),
  megafon: svgIkon('<path d="M3 10v4h3l7 4V6l-7 4H3Z"/><path d="M16 9a4 4 0 0 1 0 6"/>'),
  rumah: svgIkon('<path d="M4 11.5 12 5l8 6.5"/><path d="M6 10v9h12v-9"/>'),
  carta: svgIkon('<line x1="5" y1="20" x2="5" y2="11"/><line x1="12" y1="20" x2="12" y2="6"/><line x1="19" y1="20" x2="19" y2="15"/>'),
  profil: svgIkon('<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/>'),
  daftar: svgIkon('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 10h6M9 14h6"/><path d="M9 7h1"/>'),
  temujanji: svgIkon('<rect x="4" y="5" width="16" height="15" rx="2"/><line x1="4" y1="10" x2="20" y2="10"/><line x1="8" y1="3" x2="8" y2="7"/><line x1="16" y1="3" x2="16" y2="7"/>'),
};

// Tukar no. telefon tempatan (cth. 012-3456789) kepada format antarabangsa
// tanpa simbol, untuk pautan wa.me (cth. 60123456789).
function noTelefonWa(noTelefon: string): string {
  let digit = (noTelefon || '').replace(/\D/g, '');
  if (digit.startsWith('0')) digit = '60' + digit.slice(1);
  else if (!digit.startsWith('60')) digit = '60' + digit;
  return digit;
}

// Kotak pilih "telefon ini guna no. yang mana" — hanya muncul bila 2 atau lebih
// nombor berdaftar. Pilihan disimpan dalam kuki pada telefon itu, jadi setiap
// staf pilih sekali sahaja; nombor itu yang disebut dalam mesej Terima Kasih.
function pemilihPenghantarHtml(lang: Lang, senarai: string[], dipilih: string | null, balikKe: string): string {
  if (senarai.length < 2) return '';
  const pilihan = senarai.map((n) => `<option value="${escapeHtml(n)}"${n === dipilih ? ' selected' : ''}>${escapeHtml(formatNoPapar(n))}</option>`).join('');
  return `<form method="post" action="/admin/wa-penghantar" style="margin:0 0 12px;padding:10px 12px;border-radius:10px;background:var(--brand-pale);">
      <input type="hidden" name="balik" value="${escapeHtml(balikKe)}" />
      <label style="margin-top:0;font-weight:700;">${t(lang, '📱 Telefon ini hantar guna no. WhatsApp:')}</label>
      <select name="no" onchange="this.form.submit()">${pilihan}</select>
      <noscript><button type="submit">${t(lang, 'Simpan')}</button></noscript>
      <p class="muted" style="margin:6px 0 0;font-size:.82rem;">${t(lang, 'Pilih sekali di setiap telefon staf. Nombor ini yang disebut dalam mesej Terima Kasih.')}</p>
    </form>`;
}

// Butang WhatsApp "terima kasih atas pendaftaran" untuk senarai admin. Pautan
// wa.me membuka WhatsApp pada telefon admin dengan mesej siap ditulis — admin
// tekan hantar. Nombor tak sah (data lama) papar nota, bukan butang rosak.
function butangWaTerimaKasih(lang: Lang, namaKlinik: string, nama: string, noTelefon: string, waMasa: Map<string, number> | undefined, terakhirMs: number | null, penghantar: string | null): string {
  const wa = nomborWaSah(noTelefon);
  if (!wa) return `<span class="muted" style="font-size:.8rem;">${t(lang, 'No. telefon tidak sah — tiada butang WhatsApp')}</span>`;
  const noPapar = penghantar ? formatNoPapar(penghantar) : '';
  const mesej = lang === 'en'
    ? `Hello ${nama}, thank you for registering at ${namaKlinik}. We wish you good health.${noPapar ? ` For any questions, contact us on WhatsApp ${noPapar}.` : ''}`
    : `Salam ${nama}, terima kasih kerana mendaftar di ${namaKlinik}. Semoga anda sentiasa sihat.${noPapar ? ` Sebarang pertanyaan, hubungi kami di WhatsApp ${noPapar}.` : ''}`;
  return `<a class="btn btn-secondary${sudahDihantarUntukLawatan(waMasa, 'terima:' + wa, terakhirMs) ? ' wa-sudah' : ''}" ${atrWa('terima:' + wa)} style="margin-top:6px;background:#25D366;border-color:#1ebe57;color:#fff;" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(mesej)}">${t(lang, '💬 Hantar Terima Kasih')}</a>`;
}

// Nama tetap (BM) bagi akaun admin utama dalam rekod kehadiran — tidak bergantung bahasa paparan.
const NAMA_ADMIN_UTAMA = 'Admin Utama';

// Jarak antara 2 titik GPS (meter), guna formula Haversine — untuk semak
// kehadiran staff berada berdekatan klinik.
function jarakMeter(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function halamanTiadaAkses(c: any, mesej: string) {
  c.set('disekat', true);
  const lang = getLang(c);
  return c.html(page({ title: t(lang, 'Tiada Akses'), appName: 'Klinik', body: `<p style="text-align:center;">${t(lang, mesej)}</p><p class="top-link" style="text-align:center;"><a href="/admin">${t(lang, 'Kembali')}</a></p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }), 403);
}

// Akses semasa (sesi + peranan + bahagian dibenarkan) — dibaca sekali setiap permintaan.
async function dapatAkses(c: any): Promise<Akses> {
  const ada = c.get('akses') as Akses | undefined;
  if (ada) return ada;
  const akses = await ambilAkses(c.env, getCookie(c, 'admin_sesi'));
  c.set('akses', akses);
  return akses;
}

async function requireAuth(c: any, next: any) {
  // '/admin' dan '/admin/*' kedua-duanya padan dengan laluan /admin — jangan
  // semak sesi dua kali (setiap semakan = satu perjalanan ke pangkalan data).
  if (c.get('authOk')) return next();
  const akses = await dapatAkses(c);
  if (!akses.sah) return c.redirect('/admin/login');
  c.set('authOk', true);
  // Staf biasa hanya boleh masuk bahagian yang dibenarkan admin.
  if (!bolehLaluan(akses, c.req.path)) {
    return halamanTiadaAkses(c, 'Anda tidak mempunyai akses ke bahagian ini. Minta admin atau doktor memberi akses.');
  }
  await next();
}

// Halaman pentadbiran (Staff, Tetapan, Laporan Kewangan, Panel, Log, Sandaran...) untuk
// akaun utama dan akaun doktor sahaja, supaya staf biasa tak boleh beri diri sendiri
// atau orang lain akses lebih.
async function requireOwner(c: any, next: any) {
  const akses = await dapatAkses(c);
  if (!akses.penuh) return halamanTiadaAkses(c, 'Hanya admin utama atau doktor boleh akses panel ini.');
  await next();
}

function borangLogMasuk(lang: Lang, nama: string, ralat = ''): string {
  return `
    <h1>${t(lang, 'Log Masuk Admin')}</h1>
    <div class="card">
      ${ralat ? `<p style="color:var(--danger);">${t(lang, ralat)}</p>` : ''}
      <form method="post" action="/admin/login">
        <label>${t(lang, 'Nama Staff (kosongkan jika admin utama)')}</label>
        <input name="nama" autocomplete="off" value="${escapeHtml(nama)}" />
        <label>${t(lang, 'Kata Laluan')}</label>
        <input name="kata_laluan" type="password" required />
        <button type="submit">${t(lang, 'Log Masuk')}</button>
      </form>
    </div>
  `;
}

// Sekat meneka kata laluan: selepas beberapa cubaan gagal daripada IP yang sama (atau terlalu banyak untuk satu nama staf
// daripada mana-mana IP) log masuk ditolak sementara. Kegagalan dikira daripada log aktiviti.
const HAD_GAGAL_IP = 8;
const HAD_GAGAL_NAMA = 40;
async function terkunciLogMasuk(c: any, nama: string): Promise<boolean> {
  try {
    const pelaku = nama || NAMA_ADMIN_UTAMA;
    const ip = 'IP ' + String(c.req.header('cf-connecting-ip') || '?').slice(0, 45);
    const r = await sql(c.env)`SELECT COUNT(*) FILTER (WHERE butiran = ${ip})::int AS ip_ini, COUNT(*)::int AS semua
      FROM log_aktiviti WHERE tindakan = ${TINDAKAN_LOG_GAGAL} AND lower(pelaku) = lower(${pelaku}) AND masa > now() - interval '15 minutes'`;
    const ipIni = Number((r[0] as any)?.ip_ini ?? 0);
    const semua = Number((r[0] as any)?.semua ?? 0);
    return ipIni >= HAD_GAGAL_IP || (!!nama && semua >= HAD_GAGAL_NAMA);
  } catch {
    return false;
  }
}

adminRoute.get('/admin/login', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  return c.html(page({ title: t(lang, 'Log Masuk Admin'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: borangLogMasuk(lang, ''), lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/login', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const form = await c.req.formData();
  const nama = String(form.get('nama') || '').trim();
  const kataLaluan = String(form.get('kata_laluan') || '');
  const paparLogMasuk = (ralat: string, status = 200) => c.html(page({ title: t(lang, 'Log Masuk Admin'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: borangLogMasuk(lang, nama, ralat), lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }), status as any);

  if (await terkunciLogMasuk(c, nama)) {
    return paparLogMasuk('Terlalu banyak cubaan log masuk yang gagal. Sila cuba lagi selepas 15 minit.', 429);
  }

  let token: string | null = null;
  if (nama) {
    const staff = await verifyStaffPassword(c.env, nama, kataLaluan);
    if (staff) token = await createSession(c.env, staff.id);
  } else {
    const ok = await verifyAdminPassword(c.env, kataLaluan);
    if (ok) token = await createSession(c.env);
  }

  if (!token) {
    await catatBelakang(c, nama || NAMA_ADMIN_UTAMA, TINDAKAN_LOG_GAGAL, 'IP ' + String(c.req.header('cf-connecting-ip') || '?').slice(0, 45));
    return paparLogMasuk('Nama / kata laluan salah. Sila cuba lagi.');
  }
  await catatBelakang(c, nama || NAMA_ADMIN_UTAMA, 'Log masuk');
  c.header('Set-Cookie', setCookie('admin_sesi', token));
  return c.redirect('/admin');
});

adminRoute.get('/admin/logout', async (c) => {
  c.header('Set-Cookie', clearCookie('admin_sesi'));
  return c.redirect('/admin/login');
});

adminRoute.use('/admin', requireAuth);
adminRoute.use('/admin/*', requireAuth);

// Catat tindakan POST penting (lihat LABEL_TINDAKAN dalam log.ts) ke log aktiviti.
// Dijalankan selepas tindakan siap; tindakan yang disekat (bukan pemilik) atau gagal tidak dicatat.
// Penulisan log dibuat di belakang tabir (waitUntil) supaya tidak melambatkan respons.
function catatBelakang(c: any, pelaku: string, tindakan: string, butiran = '') {
  const kerja = catatLog(c.env, pelaku, tindakan, butiran);
  try { c.executionCtx.waitUntil(kerja); } catch { /* tiada ExecutionContext (ujian) — kerja tetap berjalan */ }
  return kerja;
}

async function catatTindakanAdmin(c: any, next: any) {
  await next();
  try {
    if (c.req.method !== 'POST' || c.get('disekat') || c.res.status >= 400) return;
    const lbl = labelTindakan(new URL(c.req.url).pathname);
    if (!lbl) return;
    const pengguna = await kenaliPengguna(c, sql(c.env));
    await catatBelakang(c, pengguna?.nama || '?', lbl.tindakan, lbl.butiran);
  } catch { /* log tak boleh menjejaskan tindakan sebenar */ }
}
adminRoute.use('/admin/*', catatTindakanAdmin);

adminRoute.get('/admin', async (c) => {
  const lang = getLang(c);
  const db = sql(c.env);
  const akses = await dapatAkses(c);
  const boleh = (kunci: Parameters<typeof bolehModul>[1]) => bolehModul(akses, kunci);
  // Pangkalan data jauh dari Worker (rangkaian merentas lautan), jadi setiap
  // pertanyaan berasingan = satu perjalanan pergi-balik yang lambat. Semua
  // pertanyaan papan pemuka dihantar SEKALIGUS (satu transaksi baca-sahaja) dan
  // tetapan diambil serentak — sebelum ini 9 pertanyaan berturut-turut.
  const [tetapan, hasilDash] = await Promise.all([
    getTetapan(c.env),
    db.transaction(
      [
        db`SELECT id, no_giliran, nama, no_telefon, no_kp, jangkaan_tiba_minit, ditunda_pada FROM pesakit_giliran WHERE status = 'menunggu' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY COALESCE(ditunda_pada, dicipta_pada) ASC`,
        db`SELECT id, no_giliran, nama, no_telefon, bilik, dipanggil_pada FROM pesakit_giliran WHERE status = 'dipanggil' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date ORDER BY dipanggil_pada DESC`,
        db`SELECT COUNT(*)::int AS n FROM pesakit_giliran WHERE (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date`,
        db`SELECT COUNT(*)::int AS n FROM pesakit_giliran WHERE status = 'selesai' AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date`,
        db`
    SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (dipanggil_pada - dicipta_pada)) / 60), 0)::numeric AS purata_minit
    FROM pesakit_giliran
    WHERE dipanggil_pada IS NOT NULL
      AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
  `,
        db`SELECT nama_ubat, kuantiti, unit FROM stok_ubat WHERE kuantiti <= 10 ORDER BY kuantiti ASC LIMIT 5`,
        db`SELECT COUNT(*)::int AS n FROM temujanji WHERE status = 'dijadual' AND tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date`,
        db`SELECT (s.staff_id IS NULL) AS pemilik, k.masa_masuk, k.masa_keluar FROM admin_sesi s LEFT JOIN admin_staff st ON st.id = s.staff_id LEFT JOIN kehadiran k ON k.nama_staff = COALESCE(st.nama, ${NAMA_ADMIN_UTAMA}) AND k.tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date WHERE s.token = ${getCookie(c, 'admin_sesi') || ''} LIMIT 1`,
        db`SELECT bilik, doktor_id FROM bilik_doktor WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date`,
        db`SELECT id, nama FROM doktor WHERE aktif = true ORDER BY nama ASC`,
      ],
      { readOnly: true }
    ),
  ]);
  const [menunggu, dipanggil, pesakitHariIni, selesaiHariIni, purataTungguRows, stokRendah] = hasilDash as any[][];
  const temujanjiHariIni = Number(((hasilDash as any[][])[6]?.[0] as any)?.n) || 0;
  const rekodKehadiranSaya = (hasilDash as any[][])[7]?.[0] as RekodSaya;
  const doktorBilikHariIni = new Map<number, number>();
  for (const r of ((hasilDash as any[][])[8] || []) as any[]) doktorBilikHariIni.set(Number(r.bilik), Number(r.doktor_id));
  const doktorAktif = ((hasilDash as any[][])[9] || []) as any[];
  // Mod bilik automatik: selaraskan bilangan bilik (contoh: hari klinik baharu, atau pesakit terakhir di
  // bilik tinggi sudah Selesai). Dikira daripada data yang SUDAH diambil di atas — tiada perjalanan DB
  // tambahan dalam keadaan biasa; hanya bila nilai perlu berubah, satu kemas kini dihantar, dan paparan
  // ini terus memakai nilai yang betul. (Papan pemuka muat semula sendiri setiap 20 saat.)
  if (tetapan.bilik_auto === true) {
    let tertinggi = 1;
    for (const b of doktorBilikHariIni.keys()) tertinggi = Math.max(tertinggi, b);
    // Sama seperti kiraBilikAuto: hanya pesakit yang dipanggil dalam 2 jam lepas menahan bilik.
    const dua_jam = 2 * 3600 * 1000;
    for (const d of dipanggil as any[]) {
      const b = bilikSah(d.bilik);
      const masa = d.dipanggil_pada ? new Date(d.dipanggil_pada).getTime() : NaN;
      if (b && Number.isFinite(masa) && Date.now() - masa < dua_jam) tertinggi = Math.max(tertinggi, b);
    }
    tertinggi = Math.min(tertinggi, BILIK_MAKS);
    if (tertinggi !== bilikN(tetapan)) {
      tetapan.bilangan_bilik = tertinggi;
      try { await kiraBilikAuto(db); } catch { /* terbaik-usaha */ }
    }
  }
  const sedang = dipanggil[0] as any;
  // Bilik rawatan. nBilik = 1 → tiada pilihan bilik, semua kekal seperti biasa.
  // 2–9 → Panggil minta pilih bilik dan semua pesakit sedang dilayan dipaparkan.
  const nBilik = bilikN(tetapan);
  const banyakBilik = nBilik >= 2;
  const diduduki = new Map<number, any>();
  if (banyakBilik) {
    for (const d of dipanggil as any[]) {
      const b = bilikSah(d.bilik);
      if (b && b <= nBilik && !diduduki.has(b)) diduduki.set(b, d);
    }
  }
  const sedangSemua: any[] = banyakBilik
    ? [...(dipanggil as any[])].sort((x, y) => {
        const bx = bilikSah(x.bilik); const by = bilikSah(y.bilik);
        return (bx && bx <= nBilik ? bx : 99) - (by && by <= nBilik ? by : 99);
      })
    : sedang ? [sedang] : [];
  const semuaBilikPenuh = banyakBilik && diduduki.size >= nBilik;
  // Butang pilih bilik (hanya bila bilik ≥ 2). Bilik yang sedang digunakan dimatikan.
  const butangBilik = (besar: boolean): string =>
    Array.from({ length: nBilik }, (_, i) => {
      const b = i + 1;
      const o = diduduki.get(b);
      const tajuk = o ? ` title="#${o.no_giliran}"` : '';
      if (besar) {
        return `<button type="submit" name="bilik" value="${b}"${o ? ' disabled' : ''}${tajuk} class="btn-panggil-semua" style="flex:1 1 92px;width:auto;margin:0;${o ? 'background:var(--line);color:var(--muted);' : ''}">${ikon2.megafon}${labelBilik(lang, b)}</button>`;
      }
      return `<button type="submit" name="bilik" value="${b}"${o ? ' disabled' : ''}${tajuk} style="padding:6px 12px;font-size:.78rem;margin:0;${o ? 'opacity:.4;' : ''}">${labelBilik(lang, b)}</button>`;
    }).join('');
  const formPanggil = (r: any): string =>
    banyakBilik
      ? `<form method="post" action="/admin/panggil/${r.id}"${suaraAttr(r)} style="flex:1 1 100%;display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:0;"><span class="muted" style="font-size:.78rem;">${t(lang, 'Panggil ke:')}</span>${butangBilik(false)}</form>`
      : `<form method="post" action="/admin/panggil/${r.id}"${suaraAttr(r)}><button type="submit">${t(lang, 'Panggil')}</button></form>`;
  // Mesej ralat selepas Panggil (bilik penuh / bilik tak dipilih).
  const ralatQ = c.req.query('ralat');
  let ralatBilikHtml = '';
  if (banyakBilik && (ralatQ === 'bilik_sibuk' || ralatQ === 'pilih_bilik')) {
    let mesej = t(lang, 'Sila pilih bilik untuk panggil pesakit.');
    if (ralatQ === 'bilik_sibuk') {
      const bb = bacaBilik(c.req.query('b'), nBilik);
      const o = bb ? diduduki.get(bb) : undefined;
      if (bb && o) mesej = `${labelBilik(lang, bb)} ${t(lang, 'sedang digunakan oleh')} #${o.no_giliran}. ${t(lang, 'Tekan Selesai dahulu atau pilih bilik lain.')}`;
      else if (bb) mesej = `${labelBilik(lang, bb)} ${t(lang, 'baru sahaja digunakan. Sila cuba lagi.')}`;
      else mesej = t(lang, 'Panggilan tidak dihantar. Sila cuba lagi.');
    }
    ralatBilikHtml = `<div role="alert" style="background:#FDECEA;border:1px solid #E8A39B;color:#8A1F11;border-radius:10px;padding:10px 12px;margin:8px 0;font-weight:600;">${escapeHtml(mesej)}</div>`;
  }
  const purataTunggu = Math.round(Number((purataTungguRows[0] as any).purata_minit));

  // Doktor bilik hari ini (hanya bila bilik ≥ 2). Setiap bilik dipilih seorang doktor;
  // simpanan automatik bila pilihan ditukar. Sah untuk hari klinik ini sahaja —
  // esok pagi kosong semula, jadi doktor semalam tak tersangkut pada MC hari lain.
  const kadDoktorBilik = banyakBilik && doktorAktif.length
    ? `<div class="card" style="border-left:4px solid var(--teal);">
      <b>${t(lang, 'Doktor Bilik Hari Ini')}</b>
      <p class="muted" style="margin:2px 0 10px;font-size:.82rem;">${t(lang, 'Pilih doktor bagi setiap bilik. Borang bayaran dan cuti sakit akan memilih doktor ini untuk pesakit bilik itu, kecuali doktor memanggil sendiri dengan akaunnya. Bilik tanpa pilihan guna doktor lalai klinik.')}${tetapan.bilik_auto ? ` ${t(lang, 'Bilik automatik hidup: bilik diberi apabila doktor Tanda Masuk dan dikosongkan apabila Tanda Keluar.')}` : ''}</p>
      ${Array.from({ length: nBilik }, (_, i) => {
        const b = i + 1;
        const dipilih = doktorBilikHariIni.get(b);
        return `<form method="post" action="/admin/doktor-bilik" style="display:flex;gap:8px;align-items:center;margin:0 0 8px;">
          <span style="min-width:64px;font-weight:700;">${labelBilik(lang, b)}</span>
          <input type="hidden" name="bilik" value="${b}" />
          <select name="doktor_id" onchange="this.form.submit()" style="flex:1;margin:0;">
            <option value="">${t(lang, '— Tiada (guna doktor lalai klinik)')}</option>
            ${doktorAktif.map((d: any) => `<option value="${d.id}"${dipilih === Number(d.id) ? ' selected' : ''}>${escapeHtml(d.nama)}</option>`).join('')}
          </select>
          <noscript><button type="submit" class="btn-secondary">${t(lang, 'Simpan')}</button></noscript>
        </form>`;
      }).join('')}
    </div>`
    : '';

  // Teks suara pilihan: bila "Sebut nama" dihidupkan, telefon/komputer staff
  // menyebut nombor & nama pesakit SEBELUM panggilan dihantar. Sama bunyi dengan
  // suara pada skrin tiket pesakit.
  const teksSuaraPanggil = (r: any): string => {
    const nama = String(r.nama || '').toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_m: string, sep: string, h: string) => sep + h.toUpperCase());
    return lang === 'en'
      ? `Number ${r.no_giliran}, ${nama}.`
      : `Nombor ${r.no_giliran}, ${nama}.`;
  };
  const suaraAttr = (r: any): string =>
    ` data-suara="${escapeHtml(teksSuaraPanggil(r))}" data-lang="${lang === 'en' ? 'en-US' : 'ms-MY'}"`;

  const senarai = menunggu.map((r: any) => `
    <div class="row"${banyakBilik ? ' style="flex-wrap:wrap;"' : ''}>
      <span>#${r.no_giliran} — ${escapeHtml(r.nama)}${r.ditunda_pada ? ` <span class="muted">(${t(lang, 'ditunda')})</span>` : ''}${r.jangkaan_tiba_minit ? ` <span class="muted">(&asymp;${r.jangkaan_tiba_minit}${t(lang, ' minit lagi)')}</span>` : ''}<br/><span class="muted">${escapeHtml(r.no_telefon)}${r.no_kp ? ' &middot; ' + escapeHtml(r.no_kp) : ''}</span></span>
      ${formPanggil(r)}
    </div>
  `).join('') || `<p class="muted">${t(lang, 'Tiada pesakit menunggu.')}</p>`;

  const badanSedang = (r: any): string => `
    <div class="queue-number">${r.no_giliran}</div>
    <p class="muted" style="text-align:center;">${escapeHtml(r.nama)}</p>
    <div class="actions">
      <form method="post" action="/admin/selesai/${r.id}"><button type="submit">${t(lang, 'Tandakan Selesai')}</button></form>
      <form method="post" action="/admin/tunda/${r.id}" onsubmit="return confirm(${escapeHtml(JSON.stringify(t(lang, 'Tunda ')))} + ${escapeHtml(JSON.stringify(r.nama))} + ${escapeHtml(JSON.stringify(t(lang, '? Dia akan dimasukkan semula ke hujung senarai menunggu.')))});"><button type="submit" class="btn-secondary">${t(lang, 'Tunda (Belum Sampai)')}</button></form>
      ${boleh('bayaran') ? `<a class="btn btn-secondary" href="/admin/bayaran/${r.id}">${t(lang, 'Bayaran / Resit / Cuti Sakit')}</a>` : ''}
      ${boleh('rekod') ? `<a class="btn btn-secondary" href="/admin/rekod/${r.id}">${t(lang, 'Rekod Perubatan')}</a>` : ''}
    </div>
  `;
  const sedangKosong = `<p class="muted" style="text-align:center;padding:20px 0;margin:0;">${t(lang, 'Tiada pesakit sedang dilayan.')}</p>`;
  const sedangBody = !banyakBilik
    ? (sedang ? badanSedang(sedang) : sedangKosong)
    : sedangSemua.length
      ? sedangSemua.map((r: any) => `<div style="border-top:1px solid rgba(255,255,255,.18);padding-top:10px;margin-top:10px;"><p style="margin:0 0 4px;text-align:center;font-weight:700;color:var(--gold);">${bilikSah(r.bilik) && Number(r.bilik) <= nBilik ? labelBilik(lang, Number(r.bilik)) : t(lang, 'Tiada bilik')}</p>${badanSedang(r)}</div>`).join('')
      : sedangKosong;

  // Baris gabungan untuk kad "Pengurusan Giliran" — pesakit sedang dilayan
  // (jika ada) diletak dahulu, diikuti baki senarai menunggu, dihadkan 4 baris
  // supaya kad tak terlalu panjang (senarai penuh kekal di bawah).
  const girlianRingkas = [
    ...sedangSemua.map((d: any) => ({ id: d.id, no_giliran: d.no_giliran, nama: d.nama, no_telefon: d.no_telefon, status: 'dipanggil' as const, bilik: banyakBilik ? bilikSah(d.bilik) : null })),
    ...menunggu.slice(0, 4).map((r: any) => ({ id: r.id, no_giliran: r.no_giliran, nama: r.nama, no_telefon: r.no_telefon, status: 'menunggu' as const, bilik: null as number | null })),
  ].slice(0, banyakBilik ? Math.max(4, sedangSemua.length + 2) : 4);

  const girlianRingkasHtml = girlianRingkas.length
    ? girlianRingkas
        .map(
          (r) => `
    <div class="giliran2-row"${banyakBilik ? ' style="flex-wrap:wrap;"' : ''}>
      <span class="giliran2-no">#${r.no_giliran}</span>
      <span class="giliran2-info">
        <span class="giliran2-nama">${escapeHtml(r.nama)}</span>
        <span class="badge ${r.status === 'dipanggil' ? 'badge-dipanggil' : 'badge-menunggu'}">${r.status === 'dipanggil' ? t(lang, 'Sedang Dilayan') + (r.bilik && r.bilik <= nBilik ? ' · ' + labelBilik(lang, r.bilik) : '') : t(lang, 'Menunggu')}</span>
      </span>
      ${
        r.status === 'dipanggil'
          ? `<form method="post" action="/admin/selesai/${r.id}"><button type="submit">${t(lang, 'Selesai')}</button></form>`
          : formPanggil(r)
      }
    </div>`
        )
        .join('')
    : `<p class="muted" style="padding:8px 0;">${t(lang, 'Tiada pesakit dalam giliran hari ini.')}</p>`;

  const panggilSeterusnyaId = menunggu.length ? menunggu[0].id : null;

  const body = `
    <style>.ribbon{display:none}.wrap{padding-top:0;padding-bottom:84px}</style>
    ${ralatBilikHtml}
    <div class="dash2-header">
      <div class="dash2-brand">
        <div class="dash2-brand-mark">${ikon2.logoKlinik}</div>
        <div class="dash2-brand-text">
          <b>${escapeHtml(tetapan.nama_klinik)}</b>
          <span>Sistem Pengurusan Klinik</span>
        </div>
      </div>
      <div class="dash2-actions">
        ${butangTukarBahasa(lang, c.req.path)}
        <span class="dash2-bell">${ikon2.loceng}${stokRendah.length ? `<span class="dash2-bell-badge">${stokRendah.length}</span>` : ''}</span>
        <a href="#menuUtama" onclick="document.getElementById('menuUtama').open=true;return false;" class="dash2-avatar" style="text-decoration:none;color:#fff;">A</a>
      </div>
    </div>

    <details class="nav-bar" id="menuUtama" style="margin:0 -16px 0;border-radius:0;">
      <summary>&#9776; ${t(lang, 'Menu Penuh')}</summary>
      <div class="nav-menu-list">
        <a href="/admin/logout"><span class="nav-ikon">${ikonNav.keluar}</span>${t(lang, 'Log keluar')}</a>
        ${akses.penuh ? `<a href="/admin/tetapan"><span class="nav-ikon">${ikonNav.tetapan}</span>${t(lang, 'Tetapan Klinik')}</a>` : ''}
        <a href="/paparan"><span class="nav-ikon">${ikonNav.paparan}</span>${t(lang, 'Paparan')}</a>
        ${akses.penuh ? `<a href="/admin/akaun"><span class="nav-ikon">${ikonNav.akaun}</span>${t(lang, 'Laporan Kewangan')}</a>` : ''}
        ${akses.penuh ? `<a href="/admin/staff"><span class="nav-ikon">${ikonNav.staff}</span>${t(lang, 'Staff')}</a>` : ''}
        ${akses.penuh ? `<a href="/admin/log"><span class="nav-ikon">${ikonNav.staff}</span>${t(lang, 'Log Aktiviti')}</a><a href="/admin/sandaran"><span class="nav-ikon">${ikonNav.akaun}</span>${t(lang, 'Sandaran Data')}</a><a href="/admin/panel"><span class="nav-ikon">${ikonNav.pelanggan}</span>${t(lang, 'Panel / Syarikat')}</a>` : ''}
        <a href="/admin/kehadiran"><span class="nav-ikon">${ikonNav.kehadiran}</span>${t(lang, 'Kehadiran')}</a>
        ${boleh('pesakit') ? `<a href="/admin/pelanggan"><span class="nav-ikon">${ikonNav.pelanggan}</span>${t(lang, 'Senarai Pelanggan')}</a>` : ''}
        ${akses.penuh ? `<a href="/admin/doktor"><span class="nav-ikon">${ikonNav.doktor}</span>${t(lang, 'Doktor')}</a>` : ''}
        ${boleh('ubat') ? `<a href="/admin/ubat"><span class="nav-ikon">${ikonNav.ubat}</span>${t(lang, 'Stok Ubat')}</a>` : ''}
        ${boleh('pembekal') ? `<a href="/admin/pembekalan"><span class="nav-ikon">${ikonNav.bekalan}</span>${t(lang, 'Bekalan Ubat (Resit Pembekal)')}</a>` : ''}
        ${boleh('pembekal') ? `<a href="/admin/supplier"><span class="nav-ikon">${ikonNav.pembekal}</span>${t(lang, 'Pembekal')}</a>` : ''}
        ${boleh('rekod') ? `<a href="/admin/rekod"><span class="nav-ikon">${ikonNav.rekod}</span>${t(lang, 'Rekod Perubatan')}</a>` : ''}
        ${boleh('susulan') ? `<a href="/admin/susulan"><span class="nav-ikon">${ikonNav.rekod}</span>${t(lang, 'Susulan Pesakit')}</a>` : ''}
      </div>
    </details>

    <div class="dash2-welcome">
      <div>
        <h1 style="margin:0;">${t(lang, 'Selamat Datang, Admin')}</h1>
        <div class="dash2-welcome-date">${ikon2.temujanji}<span>${tarikhMalaysiaPenuh()}</span></div>
      </div>
      <div class="dash2-pulse">${ikon2.nadi}</div>
    </div>

    ${kadKehadiranSayaHtml(lang, rekodKehadiranSaya, tetapan.lokasi_lat !== null && tetapan.lokasi_lng !== null, rekodKehadiranSaya?.pemilik === true)}

    ${kadStatusDoktorHtml(lang, tetapan)}

    ${kadDoktorBilik}

    <div class="stat-grid2">
      <div class="stat-card2 stat-card2-brand">
        <p class="stat-card2-label">${ikonStat.pesakit} ${t(lang, 'Pesakit Hari Ini')}</p>
        <p class="stat-card2-value">${pesakitHariIni[0].n}</p>
      </div>
      <div class="stat-card2 stat-card2-gold">
        <p class="stat-card2-label">${ikonStat.menunggu} ${t(lang, 'Menunggu')}</p>
        <p class="stat-card2-value">${menunggu.length}</p>
      </div>
      <div class="stat-card2 stat-card2-teal">
        <p class="stat-card2-label">${ikonStat.pesakit} ${t(lang, 'Sedang Dilayan')}</p>
        <p class="stat-card2-value">${banyakBilik ? sedangSemua.length : (sedang ? 1 : 0)}</p>
      </div>
      <div class="stat-card2 stat-card2-green">
        <p class="stat-card2-label">${ikonStat.selesai} ${t(lang, 'Selesai')}</p>
        <p class="stat-card2-value">${selesaiHariIni[0].n}</p>
      </div>
    </div>

    <div class="dash2-section-head">
      <h2>${t(lang, 'Pengurusan Giliran')}</h2>
      <a href="#senarai-menunggu">${t(lang, 'Lihat Semua ›')}</a>
    </div>
    <div class="dash2-card-body">
      ${girlianRingkasHtml}
      ${
        panggilSeterusnyaId
          ? (banyakBilik
              ? `<form method="post" action="/admin/panggil/${panggilSeterusnyaId}"${suaraAttr(menunggu[0])} style="margin:0;"><p class="muted" style="margin:10px 0 2px;font-weight:600;">${t(lang, 'Panggil Seterusnya')} (#${menunggu[0].no_giliran}) ${t(lang, 'ke:')}</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">${butangBilik(true)}</div>${semuaBilikPenuh ? `<p class="muted" style="margin:8px 0 0;">${t(lang, 'Semua bilik sedang digunakan. Tekan Selesai pada salah satu dahulu.')}</p>` : ''}</form>`
              : `<form method="post" action="/admin/panggil/${panggilSeterusnyaId}"${suaraAttr(menunggu[0])}><button type="submit" class="btn-panggil-semua">${ikon2.megafon}${t(lang, 'Panggil Seterusnya')}</button></form>`)
          : `<button type="button" class="btn-panggil-semua" disabled style="background:var(--line);color:var(--muted);">${ikon2.megafon}${t(lang, 'Tiada Pesakit Menunggu')}</button>`
      }
    </div>

    <h2>${t(lang, 'Menu Pengurusan')}</h2>
    <div class="menu2-grid">
      ${boleh('pesakit') ? `<a class="menu2-item" href="/admin/pelanggan"><span class="menu2-item-icon" style="background:var(--brand-pale);color:var(--brand);">${ikonNav.pelanggan}</span>${t(lang, 'Pesakit')}</a>` : ''}
      <a class="menu2-item" href="/giliran"><span class="menu2-item-icon" style="background:var(--teal-pale);color:var(--teal);">${ikon2.daftar}</span>${t(lang, 'Pendaftaran')}</a>
      <a class="menu2-item" href="/paparan"><span class="menu2-item-icon" style="background:var(--gold-pale);color:var(--gold);">${ikonNav.paparan}</span>${t(lang, 'Giliran')}</a>
      ${boleh('rekod') ? `<a class="menu2-item" href="/admin/rekod"><span class="menu2-item-icon" style="background:var(--brand-pale);color:var(--brand);">${ikonNav.rekod}</span>${t(lang, 'Rekod Rawatan')}</a>` : ''}
      ${akses.penuh ? `<a class="menu2-item" href="/admin/doktor"><span class="menu2-item-icon" style="background:var(--teal-pale);color:var(--teal);">${ikonNav.doktor}</span>${t(lang, 'Doktor & Staf')}</a>` : ''}
      ${boleh('temujanji') ? `<a class="menu2-item" href="/admin/temujanji"><span class="menu2-item-icon" style="background:var(--gold-pale);color:var(--gold);">${ikon2.temujanji}</span><span>${t(lang, 'Temujanji')}${temujanjiHariIni > 0 ? `<span class="soon" style="color:var(--brand);font-weight:700;">${temujanjiHariIni} ${t(lang, 'hari ini')}</span>` : ''}</span></a>` : ''}
      ${boleh('ubat') ? `<a class="menu2-item" href="/admin/ubat"><span class="menu2-item-icon" style="background:var(--brand-pale);color:var(--brand);">${ikonNav.ubat}</span>${t(lang, 'Farmasi')}</a>` : ''}
      ${boleh('susulan') ? `<a class="menu2-item" href="/admin/susulan"><span class="menu2-item-icon" style="background:var(--gold-pale);color:var(--gold);">${ikonNav.rekod}</span>${t(lang, 'Susulan Pesakit')}</a>` : ''}
      ${boleh('pembekal') ? `<a class="menu2-item" href="/admin/pembekalan"><span class="menu2-item-icon" style="background:var(--teal-pale);color:var(--teal);">${ikonNav.bekalan}</span>${t(lang, 'Bekalan Ubat')}</a>` : ''}
      <a class="menu2-item" href="/admin/kehadiran"><span class="menu2-item-icon" style="background:var(--brand-pale);color:var(--brand);">${ikonNav.kehadiran}</span>${t(lang, 'Kehadiran')}</a>
      ${akses.penuh ? `<a class="menu2-item" href="/admin/akaun"><span class="menu2-item-icon" style="background:var(--teal-pale);color:var(--teal);">${ikon2.carta}</span>${t(lang, 'Laporan Kewangan')}</a>` : ''}
    </div>

    <div class="card" id="senarai-menunggu">
      <h2 style="margin-top:0;">${t(lang, 'Senarai Menunggu Penuh (')}${menunggu.length})</h2>
      ${senarai}
    </div>

    <div class="dark-card">
      <h2 style="color:#fff;margin-top:0;">${t(lang, 'Sedang Dilayan — Tindakan Lanjut')}</h2>
      ${sedangBody}
    </div>

    <script>
    // Tekan Panggil: panggilan dihantar terus (status Dipanggil — loceng + suara pada
    // tiket pesakit, serta notifikasi). Butang dimatikan selepas borang bertolak supaya
    // tak terhantar dua kali. Tiada WhatsApp dalam panggilan.
    (function () {
      // Buang sisa panggilan tertangguh daripada versi lama (tunggu WhatsApp).
      try { sessionStorage.removeItem('panggilTertunda'); } catch (e) {}
${banyakBilik ? "      try { if (location.search.indexOf('ralat=') !== -1) history.replaceState(null, '', '/admin'); } catch (e) {}\n" : ''}      document.addEventListener('submit', function (e) {
        var f = e.target;
        if (!f || !f.getAttribute || !f.getAttribute('data-suara') || (f.action || '').indexOf('/admin/panggil/') === -1) return;
        if (f.getAttribute('data-hantar')) { e.preventDefault(); return; }
        f.setAttribute('data-hantar', '1');
        var btns = f.querySelectorAll('button');
        setTimeout(function () { for (var i = 0; i < btns.length; i++) btns[i].disabled = true; }, 0);
      });
    })();
    </script>
    <nav class="bottom-nav2">
      <a href="/admin" class="active">${ikon2.rumah}${t(lang, 'Utama')}</a>
      ${boleh('pesakit') ? `<a href="/admin/pelanggan">${ikonNav.pelanggan}${t(lang, 'Pesakit')}</a>` : ''}
      <a href="/paparan">${ikonNav.paparan}${t(lang, 'Giliran')}</a>
      ${akses.penuh ? `<a href="/admin/akaun">${ikon2.carta}${t(lang, 'Kewangan')}</a>` : ''}
      ${akses.penuh ? `<a href="/admin/tetapan">${ikon2.profil}${t(lang, 'Profil')}</a>` : `<a href="/admin/kehadiran/saya">${ikon2.profil}${t(lang, 'Kehadiran')}</a>`}
    </nav>
  `;
  return c.html(page({ title: t(lang, 'Admin'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: body + skripUkurSaiz(), refresh: 20, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

// Halaman ujian sementara: dengar suara perempuan Melayu percuma sebelum pilih satu.
adminRoute.get('/admin/suara-uji', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const butang = PILIHAN_PERCUMA.map((p) => `<div class="card" style="margin:10px 0;"><b>${escapeHtml(p.label)}</b><br/><button class="btn" data-id="${escapeHtml(p.id)}" data-jenis="${escapeHtml(p.jenis)}" style="margin-top:8px;width:100%;">▶ Dengar</button><div class="muted" id="st-${escapeHtml(p.id)}" style="margin-top:6px;font-size:.85rem;"></div></div>`).join('');
  const body = `
    <p class="muted">Ayat ujian: <b>${escapeHtml(TEKS_UJI)}</b><br/>Tekan Dengar pada setiap suara dan pilih yang paling sedap & jelas. Semua pilihan di sini percuma.</p>
    ${butang}
    <audio id="pemain" controls style="width:100%;margin-top:10px;"></audio>
    <script>
    (function () {
      var TEKS = ${JSON.stringify(TEKS_UJI)};
      var pemain = document.getElementById('pemain');
      function suaraPeranti(st) {
        if (!('speechSynthesis' in window)) { st.textContent = '❌ Telefon ini tiada suara bercakap'; return; }
        var senarai = speechSynthesis.getVoices().filter(function (v) { return /^(ms|may)/i.test(v.lang); });
        if (!senarai.length) { st.textContent = '❌ Tiada suara Melayu dipasang dalam telefon ini'; return; }
        speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(TEKS);
        u.lang = 'ms-MY'; u.voice = senarai[0];
        u.onend = function () { st.textContent = '✅ Selesai (suara: ' + senarai[0].name + ')'; };
        u.onerror = function (e) { st.textContent = '❌ Ralat: ' + (e.error || ''); };
        st.textContent = 'Bermain (suara: ' + senarai[0].name + ')…';
        speechSynthesis.speak(u);
      }
      if ('speechSynthesis' in window) { speechSynthesis.getVoices(); }
      document.querySelectorAll('button[data-id]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-id'), st = document.getElementById('st-' + id);
          if (b.getAttribute('data-jenis') === 'peranti') { suaraPeranti(st); return; }
          st.textContent = 'Menjana suara… (beberapa saat)'; b.disabled = true;
          fetch('/admin/suara-uji/jana', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id }) })
            .then(function (r) { return r.json(); })
            .then(function (d) {
              b.disabled = false;
              if (!d.ok) { st.textContent = '❌ ' + d.mesej; return; }
              st.textContent = '✅ Dimainkan';
              pemain.src = d.url; pemain.play().catch(function () { st.textContent = '✅ Siap — tekan butang main di bawah'; });
            })
            .catch(function (e) { b.disabled = false; st.textContent = '❌ ' + e.message; });
        });
      });
    })();
    </script>
    <p class="top-link" style="text-align:center;"><a href="/admin">Kembali</a></p>`;
  return c.html(page({ title: 'Ujian Suara', appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/suara-uji/jana', async (c) => {
  const db = sql(c.env);
  let id = '';
  try { id = String(((await c.req.json()) as any)?.id || ''); } catch {}
  const p = PILIHAN_PERCUMA.find((x) => x.id === id && x.jenis === 'google');
  if (!p) return c.json({ ok: false, mesej: 'Pilihan tidak sah' }, 400);
  try {
    const { bytes, jenis } = await janaGoogle(TEKS_UJI, p.kelajuan ?? 1);
    await db`INSERT INTO suara_log (pilihan, ok, mesej) VALUES (${id}, true, ${`${bytes.length} bait ${jenis}`})`;
    return c.json({ ok: true, url: 'data:audio/mpeg;base64,' + keBase64(bytes) });
  } catch (e: any) {
    const mesej = String(e?.message || e).slice(0, 500);
    await db`INSERT INTO suara_log (pilihan, ok, mesej) VALUES (${id}, false, ${mesej})`;
    return c.json({ ok: false, mesej: mesej.slice(0, 200) });
  }
});

adminRoute.post('/admin/panggil/:id', async (c) => {
  const db = sql(c.env);
  const id = c.req.param('id');
  // Klinik berbilik banyak (2–9): mesti pilih bilik, dan satu bilik hanya boleh
  // ada seorang pesakit sedang dilayan. Satu bilik (lalai): tiada pilihan bilik,
  // sama seperti dahulu.
  const tetapanBilik = (await db`SELECT bilangan_bilik FROM tetapan_klinik WHERE id = 1`)[0] as any;
  const nBilik = bilikN(tetapanBilik);
  if (nBilik >= 2) {
    const form = await c.req.formData();
    const bilik = bacaBilik(form.get('bilik'), nBilik);
    if (!bilik) return c.redirect('/admin?ralat=pilih_bilik');
    let dikemaskini: any[] = [];
    try {
      // Satu pernyataan: tolak jika bilik itu sudah ada pesakit lain (hari klinik
      // sama) atau pesakit ini bukan lagi "menunggu" (cth. sudah dipanggil dari
      // peranti lain). Indeks unik pangkalan data menjadi benteng terakhir jika
      // dua panggilan tiba serentak.
      dikemaskini = await db`UPDATE pesakit_giliran SET status = 'dipanggil', dipanggil_pada = now(), bilik = ${bilik}
        WHERE id = ${id} AND status = 'menunggu'
        AND NOT EXISTS (
          SELECT 1 FROM pesakit_giliran o
          WHERE o.status = 'dipanggil' AND o.bilik = ${bilik} AND o.id <> ${id}
          AND (o.dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
        )
        RETURNING id`;
    } catch (e: any) {
      if (!/duplicate key|unique/i.test(String(e?.message || e))) throw e;
      return c.redirect('/admin?ralat=bilik_sibuk&b=' + bilik);
    }
    if (!dikemaskini.length) {
      const masihMenunggu = await db`SELECT 1 FROM pesakit_giliran WHERE id = ${id} AND status = 'menunggu'`;
      return c.redirect(masihMenunggu.length ? '/admin?ralat=bilik_sibuk&b=' + bilik : '/admin');
    }
    await catatDoktorPemanggil(c, db, id);
    const urlPanggilBilik = new URL(c.req.url);
    c.executionCtx.waitUntil(hantarPanggilan(c.env, id, `${urlPanggilBilik.protocol}//${urlPanggilBilik.host}`).catch(() => {}));
    return c.redirect('/admin');
  }
  await db`UPDATE pesakit_giliran SET status = 'dipanggil', dipanggil_pada = now() WHERE id = ${id}`;
  await catatDoktorPemanggil(c, db, id);
  // Maklumkan pesakit melalui notifikasi telefon / Telegram (walaupun skrin
  // tiket sudah ditutup). Di belakang tabir supaya admin tak perlu menunggu.
  const urlPanggil = new URL(c.req.url);
  c.executionCtx.waitUntil(hantarPanggilan(c.env, id, `${urlPanggil.protocol}//${urlPanggil.host}`).catch(() => {}));
  return c.redirect('/admin');
});

adminRoute.post('/admin/selesai/:id', async (c) => {
  const db = sql(c.env);
  const id = c.req.param('id');
  await db`UPDATE pesakit_giliran SET status = 'selesai', selesai_pada = now() WHERE id = ${id}`;
  return c.redirect('/admin');
});

// Pesakit dipanggil tapi belum sampai — tunda, letak semula ke hujung
// senarai menunggu (bukan buang nombor), supaya staff boleh teruskan ke
// pesakit lain dulu. Guna ditunda_pada sebagai kunci susunan baru.
adminRoute.post('/admin/tunda/:id', async (c) => {
  const db = sql(c.env);
  const id = c.req.param('id');
  await db`UPDATE pesakit_giliran SET status = 'menunggu', dipanggil_pada = NULL, ditunda_pada = now(), bilik = NULL, doktor_panggil = NULL WHERE id = ${id}`;
  return c.redirect('/admin');
});

// Catat doktor yang menekan Panggil: akaun staf yang dipautkan kepada seorang doktor
// (aktif). Akaun tanpa pautan (admin utama / staf kaunter) → NULL, dan borang
// bayaran/MC guna doktor bilik hari ini, kemudian syif, kemudian doktor lalai.
// Pernyataan berasingan SELEPAS panggilan berjaya, dan tak pernah menghalang panggilan
// jika ia gagal.
async function catatDoktorPemanggil(c: any, db: any, giliranId: string): Promise<void> {
  try {
    const token = getCookie(c, 'admin_sesi') || '';
    await db`UPDATE pesakit_giliran SET doktor_panggil = (
        SELECT st.doktor_id FROM admin_sesi s
        JOIN admin_staff st ON st.id = s.staff_id
        JOIN doktor d ON d.id = st.doktor_id AND d.aktif = true
        WHERE s.token = ${token} AND s.dicipta_pada > now() - interval '30 days' LIMIT 1
      ) WHERE id = ${giliranId} AND status = 'dipanggil'`;
  } catch {
    // Pemanggil tak dikenali — borang bayaran/MC akan jatuh balik ke cadangan lain.
  }
}

// Pilihan "dijangka tiba": kotak mesti tunjuk baki masa sebenar (pilihan terdekat), bukan
// sentiasa "1 jam", supaya selepas admin pilih 2 jam dan simpan, kotak kekal "≈2 jam lagi".
const PILIHAN_JANGKAAN: Array<[number, string]> = [[15, '≈15 minit lagi'], [30, '≈30 minit lagi'], [45, '≈45 minit lagi'], [60, '≈1 jam lagi'], [90, '≈1 jam 30 minit lagi'], [120, '≈2 jam lagi']];
function pilihanJangkaanTerdekat(tetapan: any): number {
  let dipilih = 60;
  if (!tetapan.doktor_hadir && tetapan.doktor_dijangka_tiba) {
    const baki = Math.max(0, (new Date(tetapan.doktor_dijangka_tiba).getTime() - Date.now()) / 60000);
    dipilih = PILIHAN_JANGKAAN.reduce((a, [m]) => (Math.abs(m - baki) < Math.abs(a - baki) ? m : a), 60);
  }
  return dipilih;
}

// Halaman ini tiada muat semula automatik (papan pemuka muat semula tiap 20 saat dan akan
// menetapkan semula pilihan yang sedang dibuat), jadi tetapan jangkaan dibuat di sini.
adminRoute.get('/admin/doktor-hadir', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const hadir = tetapan.doktor_hadir === true;
  const dipilih = pilihanJangkaanTerdekat(tetapan);
  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    ${kadStatusDoktorHtml(lang, tetapan, false)}
    <div class="card">
      <h2 style="margin-top:0;">${hadir ? t(lang, 'Doktor lewat hari ini?') : t(lang, 'Tukar jangkaan masa tiba')}</h2>
      <form method="post" action="/admin/doktor-hadir/tiada">
        <label>${t(lang, 'Doktor dijangka tiba dalam')}</label>
        <select name="dijangka_minit">
          ${PILIHAN_JANGKAAN.map(([m, label]) => `<option value="${m}"${m === dipilih ? ' selected' : ''}>${t(lang, label)}</option>`).join('')}
        </select>
        <button type="submit" class="btn hadir-btn">${hadir ? t(lang, 'Tandakan Doktor Belum Sampai') : t(lang, 'Kemaskini Jangkaan Tiba')}</button>
      </form>
    </div>`;
  return c.html(page({ title: t(lang, 'Status Doktor'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

// Togol status kehadiran doktor — bila ditandakan "tiada", notis dipaparkan
// di laman pelanggan (borang daftar & skrin tiket/status) supaya pesakit
// dimaklumkan ada kemungkinan kelewatan, walaupun mereka tetap boleh ambil
// nombor giliran seperti biasa.
adminRoute.post('/admin/doktor-hadir/tiada', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const minit = parseInt(String(form.get('dijangka_minit') || '60'), 10) || 60;
  const dijangkaTiba = new Date(Date.now() + minit * 60000);
  // COALESCE pada doktor_tiada_sejak — kekalkan masa asal bila admin cuma
  // kemaskini jangkaan (bukan tanda "tiada" kali pertama).
  await db`UPDATE tetapan_klinik SET doktor_hadir = false, doktor_tiada_sejak = COALESCE(doktor_tiada_sejak, now()), doktor_dijangka_tiba = ${dijangkaTiba.toISOString()} WHERE id = 1`;
  return c.redirect('/admin');
});

adminRoute.post('/admin/doktor-hadir/hadir', async (c) => {
  const db = sql(c.env);
  await db`UPDATE tetapan_klinik SET doktor_hadir = true, doktor_tiada_sejak = NULL, doktor_dijangka_tiba = NULL WHERE id = 1`;
  return c.redirect('/admin');
});

// Tetapkan doktor bagi satu bilik untuk hari klinik ini. Nilai kosong = buang pilihan.
adminRoute.post('/admin/doktor-bilik', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const tetapanBilik = (await db`SELECT bilangan_bilik FROM tetapan_klinik WHERE id = 1`)[0] as any;
  const bilik = bacaBilik(form.get('bilik'), bilikN(tetapanBilik));
  if (!bilik) return c.redirect('/admin');
  const mentah = String(form.get('doktor_id') || '').trim();
  if (!/^\d{1,9}$/.test(mentah)) {
    await db`DELETE FROM bilik_doktor WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date AND bilik = ${bilik}`;
  } else {
    // Hanya doktor aktif yang wujud boleh dipilih (SELECT ... FROM doktor menapis id tak sah).
    await db`INSERT INTO bilik_doktor (tarikh, bilik, doktor_id)
      SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date, ${bilik}, d.id FROM doktor d WHERE d.id = ${parseInt(mentah, 10)} AND d.aktif = true
      ON CONFLICT (tarikh, bilik) DO UPDATE SET doktor_id = EXCLUDED.doktor_id, dikemaskini_pada = now()`;
  }
  // Mod bilik automatik: bilangan bilik mengikut doktor hari ini (tiada kesan jika mod mati).
  try { await kiraBilikAuto(db); } catch { /* terbaik-usaha */ }
  return c.redirect('/admin');
});

// Rekod butang WhatsApp yang telah ditekan (butang jadi merah, kekal selepas muat semula).
adminRoute.post('/admin/wa-dihantar', async (c) => {
  const { kunci } = await c.req.json().catch(() => ({} as any));
  if (typeof kunci !== 'string' || !KUNCI_WA_SAH.test(kunci)) return c.json({ error: 'Kunci tidak sah' }, 400);
  const db = sql(c.env);
  await db`CREATE TABLE IF NOT EXISTS wa_dihantar (kunci text PRIMARY KEY, dihantar_pada timestamptz NOT NULL DEFAULT now())`;
  await db`INSERT INTO wa_dihantar (kunci) VALUES (${kunci}) ON CONFLICT (kunci) DO UPDATE SET dihantar_pada = now()`;
  return c.json({ ok: true });
});

adminRoute.get('/admin/pelanggan', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const q = (c.req.query('q') || '').trim();
  // Disusun ikut LAWATAN TERAKHIR (bukan tarikh profil dicipta) supaya pesakit
  // yang baru datang/selesai hari ini sentiasa di atas, sedia untuk dihantar
  // ucapan Terima Kasih. Hari klinik bermula 7 pagi (sama seperti nombor giliran).
  const pelanggan = q
    ? await db`
        SELECT p.id, p.nama, p.no_kp, p.no_telefon, p.alamat, p.dicipta_pada, v.jumlah AS jumlah_lawatan, (extract(epoch FROM v.terakhir) * 1000)::bigint AS terakhir_ms,
               (v.terakhir IS NOT NULL AND (v.terakhir AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date) AS hari_ini,
               CASE WHEN v.terakhir IS NULL THEN NULL
                    WHEN (v.terakhir AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
                      THEN to_char(v.terakhir AT TIME ZONE 'Asia/Kuala_Lumpur', 'HH12:MI AM')
                    ELSE to_char(v.terakhir AT TIME ZONE 'Asia/Kuala_Lumpur', 'DD/MM/YYYY') END AS masa_terakhir
        FROM pesakit_profil p
        LEFT JOIN LATERAL (SELECT COUNT(*) AS jumlah, MAX(g.dicipta_pada) AS terakhir FROM pesakit_giliran g WHERE g.profil_id = p.id) v ON true
        WHERE p.nama ILIKE ${'%' + q + '%'} OR p.no_telefon ILIKE ${'%' + q + '%'} OR p.no_kp ILIKE ${'%' + q + '%'}
        ORDER BY COALESCE(v.terakhir, p.dicipta_pada) DESC, p.id DESC
      `
    : await db`
        SELECT p.id, p.nama, p.no_kp, p.no_telefon, p.alamat, p.dicipta_pada, v.jumlah AS jumlah_lawatan, (extract(epoch FROM v.terakhir) * 1000)::bigint AS terakhir_ms,
               (v.terakhir IS NOT NULL AND (v.terakhir AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date) AS hari_ini,
               CASE WHEN v.terakhir IS NULL THEN NULL
                    WHEN (v.terakhir AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
                      THEN to_char(v.terakhir AT TIME ZONE 'Asia/Kuala_Lumpur', 'HH12:MI AM')
                    ELSE to_char(v.terakhir AT TIME ZONE 'Asia/Kuala_Lumpur', 'DD/MM/YYYY') END AS masa_terakhir
        FROM pesakit_profil p
        LEFT JOIN LATERAL (SELECT COUNT(*) AS jumlah, MAX(g.dicipta_pada) AS terakhir FROM pesakit_giliran g WHERE g.profil_id = p.id) v ON true
        ORDER BY COALESCE(v.terakhir, p.dicipta_pada) DESC, p.id DESC
      `;

  const [waMasa, noWaKlinik] = await Promise.all([muatWaMasa(db), muatNoWaKlinik(db)]);
  const penghantar = pilihPenghantar(noWaKlinik, getCookie(c, 'wa_penghantar'));
  let kumpulan = '';
  const senarai = pelanggan.map((r: any) => {
    const tajuk = r.hari_ini ? t(lang, 'Lawatan hari ini') : t(lang, 'Sebelum ini');
    let kepala = '';
    if (tajuk !== kumpulan) {
      kumpulan = tajuk;
      kepala = `<h3 style="margin:14px 0 4px;font-size:1rem;color:var(--brand);">${tajuk}</h3>`;
    }
    const terakhir = r.masa_terakhir ? ` &middot; ${t(lang, 'lawatan terakhir')} ${r.hari_ini ? t(lang, 'hari ini') + ' ' : ''}${escapeHtml(r.masa_terakhir)}` : '';
    return `${kepala}
    <div class="row" style="padding:7px 0;">
      <span>
        <a href="/admin/pelanggan/${r.id}" style="text-decoration:none;"><b>${escapeHtml(r.nama)}</b></a><br/>
        <span class="muted">${escapeHtml(r.no_telefon)}${r.no_kp ? ' &middot; ' + escapeHtml(r.no_kp) : ''} &middot; ${r.jumlah_lawatan} ${t(lang, 'lawatan')}${terakhir}</span><br/>
        ${butangWaTerimaKasih(lang, tetapan.nama_klinik, r.nama, r.no_telefon, waMasa, r.terakhir_ms == null ? null : Number(r.terakhir_ms), penghantar)}
      </span>
    </div>
  `;
  }).join('') || `<p class="muted">${t(lang, 'Tiada pelanggan dijumpai.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Senarai Pelanggan')}</h2>
      ${pemilihPenghantarHtml(lang, noWaKlinik, penghantar, '/admin/pelanggan')}
      <form method="get" action="/admin/pelanggan" style="margin-bottom:10px;">
        <input name="q" placeholder="${t(lang, 'Cari nama / no. telefon / no. K/P')}" value="${escapeHtml(q)}" />
      </form>
      ${senarai}
    </div>
    ${waTandaSnippet()}
  `;
  return c.html(page({ title: t(lang, 'Senarai Pelanggan'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.get('/admin/pelanggan/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const id = c.req.param('id');
  const rows = await db`SELECT id, nama, no_kp, no_telefon, alamat, token, dicipta_pada FROM pesakit_profil WHERE id = ${id}`;
  if (rows.length === 0) {
    return c.html(page({ title: t(lang, 'Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p>${t(lang, 'Pelanggan tidak dijumpai.')}</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const p = rows[0] as any;
  const url = new URL(c.req.url);
  const pautanPeribadi = `${url.protocol}//${url.host}/p/${p.token}`;
  const [waSudah, waMasa, noWaKlinik] = await Promise.all([muatWaDihantar(db), muatWaMasa(db), muatNoWaKlinik(db)]);
  const penghantar = pilihPenghantar(noWaKlinik, getCookie(c, 'wa_penghantar'));
  const lawatan = await db`
    SELECT g.id, g.no_giliran, g.status, g.dicipta_pada, r.diagnosis
    FROM pesakit_giliran g
    LEFT JOIN rekod_perubatan r ON r.giliran_id = g.id
    WHERE g.profil_id = ${id}
    ORDER BY g.dicipta_pada DESC
  `;
  const statusLabel: Record<string, string> = { menunggu: t(lang, 'Menunggu'), dipanggil: t(lang, 'Sedang Dilayan'), selesai: t(lang, 'Selesai') };

  const senaraiLawatan = lawatan.map((r: any) => `
    <div class="row">
      <span>
        #${r.no_giliran} — ${new Date(r.dicipta_pada).toLocaleDateString('ms-MY')}
        ${r.diagnosis ? `<br/><span class="muted">${t(lang, 'Diagnosis: ')}${escapeHtml(r.diagnosis)}</span>` : ''}
      </span>
      <span>
        <span class="badge badge-${r.status}">${statusLabel[r.status] || r.status}</span>
        ${bolehModul((c as any).get('akses'), 'rekod') ? `<a class="btn btn-secondary" href="/admin/rekod/${r.id}">${r.diagnosis ? t(lang, 'Lihat/Edit Rekod') : t(lang, 'Tambah Rekod')}</a>` : ''}
        ${bolehModul((c as any).get('akses'), 'bayaran') ? `<a class="btn btn-secondary" href="/admin/bayaran/${r.id}">${t(lang, 'Resit / Sijil')}</a>` : ''}
      </span>
    </div>
  `).join('') || `<p class="muted">${t(lang, 'Tiada rekod lawatan lagi.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin/pelanggan">${t(lang, 'Kembali ke Senarai Pelanggan')}</a></p>
    <div class="card">
      <h2>${escapeHtml(p.nama)}</h2>
      <p class="muted">${t(lang, 'No. K/P: ')}${escapeHtml(p.no_kp || '-')}</p>
      <p class="muted">${t(lang, 'No. Telefon: ')}${escapeHtml(p.no_telefon)}</p>
      ${pemilihPenghantarHtml(lang, noWaKlinik, penghantar, '/admin/pelanggan/' + id)}
      ${butangWaTerimaKasih(lang, tetapan.nama_klinik, p.nama, p.no_telefon, waMasa, lawatan.length ? new Date(lawatan[0].dicipta_pada).getTime() : null, penghantar)}
      <p class="muted">${t(lang, 'Alamat: ')}${escapeHtml(p.alamat || '-')}</p>
      <p class="muted">${t(lang, 'Daftar sejak: ')}${new Date(p.dicipta_pada).toLocaleDateString('ms-MY')}</p>
    </div>
    <div class="card">
      <h2>${t(lang, 'Pautan Peribadi Pelanggan')}</h2>
      <p class="muted" style="margin-top:0;">${t(lang, 'Pautan ni khas untuk ')}<b>${escapeHtml(p.nama)}</b>${t(lang, ' sahaja — buka terus kenal dia, TAK minta isi borang lagi, terus boleh tekan butang dapatkan no. giliran. Hantar sekali pada pelanggan (WhatsApp/SMS), dia simpan & guna semula untuk setiap lawatan akan datang.')}</p>
      <input readonly value="${escapeHtml(pautanPeribadi)}" onclick="this.select()" style="font-size:.82rem;" />
      <a class="btn${kelasWa(waSudah, 'pautan-pelanggan:' + p.id)}" ${atrWa('pautan-pelanggan:' + p.id)} style="margin-top:8px;display:inline-block;" href="https://wa.me/?text=${encodeURIComponent(`Pautan peribadi anda untuk ambil no. giliran ${tetapan.nama_klinik}, ${p.nama}:\n${pautanPeribadi}`)}" target="_blank">${t(lang, 'Hantar via WhatsApp')}</a>
    </div>
    <div class="card">
      <h2>${t(lang, 'Sejarah Lawatan (')}${lawatan.length})</h2>
      ${senaraiLawatan}
    </div>
    ${waTandaSnippet()}
  `;
  return c.html(page({ title: p.nama, appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.use('/admin/staff', requireOwner);
adminRoute.use('/admin/staff/*', requireOwner);

adminRoute.get('/admin/staff', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const [staff, doktorAktif] = await Promise.all([
    db`SELECT s.id, s.nama, s.aktif, s.dicipta_pada, s.doktor_id, s.izin, (d.id IS NOT NULL) AS doktor_aktif
       FROM admin_staff s LEFT JOIN doktor d ON d.id = s.doktor_id AND d.aktif = true ORDER BY s.dicipta_pada DESC`,
    db`SELECT id, nama FROM doktor WHERE aktif = true ORDER BY nama ASC`,
  ]);
  const pilihanDoktorStaf = (dipilih: unknown): string => `<option value="">${t(lang, '— Bukan doktor')}</option>` +
    (doktorAktif as any[]).map((d: any) => `<option value="${d.id}"${Number(dipilih) === Number(d.id) ? ' selected' : ''}>${escapeHtml(d.nama)}</option>`).join('');
  const kotakIzin = (dipilih: string[]): string => MODUL.map((m) =>
    `<label style="display:flex;gap:8px;align-items:center;margin:6px 0;font-weight:500;"><input type="checkbox" name="izin" value="${m.kunci}"${dipilih.includes(m.kunci) ? ' checked' : ''} style="width:auto;margin:0;" /> ${t(lang, m.label)}</label>`).join('');
  const tambah = c.req.query('tambah') === '1';
  const ralat = c.req.query('ralat');
  const simpan = c.req.query('simpan');

  const senarai = staff.map((r: any) => {
    const adaDoktor = r.doktor_aktif === true;
    return `
    <div class="card" style="margin:10px 0;box-shadow:none;">
    <div class="row">
      <span><b>${escapeHtml(r.nama)}</b> ${r.aktif ? '' : `<span class="muted">${t(lang, '(nyahaktif)')}</span>`}<br/><span class="muted">${adaDoktor ? t(lang, 'Doktor — akses semua bahagian') : t(lang, 'Staf — bahagian terhad')}</span></span>
      <span>
        <form method="post" action="/admin/staff/${r.id}/${r.aktif ? 'nyahaktif' : 'aktifkan'}" style="display:inline;">
          <button type="submit">${r.aktif ? t(lang, 'Nyahaktifkan') : t(lang, 'Aktifkan')}</button>
        </form>
        <form method="post" action="/admin/staff/${r.id}/padam" style="display:inline;" onsubmit="return confirm(${JSON.stringify(t(lang, 'Padam akaun '))} + ${JSON.stringify(r.nama)} + '?');">
          <button type="submit">${t(lang, 'Padam')}</button>
        </form>
      </span>
    </div>
    <div class="row">
      <form method="post" action="/admin/staff/${r.id}/doktor" style="display:flex;gap:8px;align-items:center;width:100%;">
        <span class="muted" style="white-space:nowrap;">${t(lang, 'Akaun doktor:')}</span>
        <select name="doktor_id" onchange="this.form.submit()" style="flex:1;margin:0;">${pilihanDoktorStaf(r.doktor_id)}</select>
        <noscript><button type="submit">${t(lang, 'Simpan')}</button></noscript>
      </form>
    </div>
    ${adaDoktor
      ? `<p class="muted" style="margin:8px 0 0;">${t(lang, 'Akaun doktor boleh melihat semua bahagian.')}</p>`
      : `<form method="post" action="/admin/staff/${r.id}/akses" style="margin-top:8px;">
        <p style="margin:0 0 2px;font-weight:600;">${t(lang, 'Bahagian yang dibenarkan')}</p>
        ${kotakIzin(bacaIzin(r.izin))}
        <button type="submit">${t(lang, 'Simpan Akses')}</button>
      </form>`}
    <details style="margin-top:10px;">
      <summary class="muted">${t(lang, 'Tukar kata laluan')}</summary>
      <form method="post" action="/admin/staff/${r.id}/reset" style="display:flex;gap:8px;width:100%;margin-top:8px;">
        <input name="kata_laluan_baru" type="password" autocomplete="new-password" minlength="6" placeholder="${t(lang, 'Kata laluan baru')}" required style="flex:1;" />
        <button type="submit">${t(lang, 'Set Semula Kata Laluan')}</button>
      </form>
    </details>
    </div>
  `;
  }).join('') || `<p class="muted">${t(lang, 'Tiada akaun staff lagi.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Tambah Akaun Staff')}</h2>
      ${tambah ? `<p style="color:var(--brand);">${t(lang, 'Akaun staff berjaya ditambah.')}</p>` : ''}
      ${simpan === '1' ? `<p style="color:var(--brand);">${t(lang, 'Perubahan disimpan.')}</p>` : ''}
      ${ralat === 'wujud' ? `<p style="color:var(--danger);">${t(lang, 'Nama staff tu dah wujud. Guna nama lain.')}</p>` : ''}
      ${ralat === 'pendek' ? `<p style="color:var(--danger);">${t(lang, 'Kata laluan mesti sekurang-kurangnya 6 aksara.')}</p>` : ''}
      <form method="post" action="/admin/staff">
        <label>${t(lang, 'Nama Staff')}</label>
        <input name="nama" autocomplete="off" required />
        <label>${t(lang, 'Kata Laluan (sekurang-kurangnya 6 aksara)')}</label>
        <input name="kata_laluan" type="password" autocomplete="new-password" minlength="6" required />
        ${doktorAktif.length ? `<label>${t(lang, 'Akaun doktor (pilihan)')}</label>
        <select name="doktor_id">${pilihanDoktorStaf(null)}</select>
        <p class="muted" style="margin-top:4px;">${t(lang, 'Jika akaun ini milik seorang doktor, pilih doktor itu. Bila akaun ini tekan Panggil, doktor itu direkodkan sebagai yang memanggil dan dipilih sendiri pada borang bayaran dan cuti sakit. Akaun doktor boleh melihat semua bahagian.')}</p>` : ''}
        <p style="margin:10px 0 2px;font-weight:600;">${t(lang, 'Bahagian yang dibenarkan (untuk staf biasa)')}</p>
        ${kotakIzin(IZIN_LALAI)}
        <p class="muted" style="margin-top:4px;">${t(lang, 'Dashboard giliran (panggil, selesai) dan kehadiran sendiri sentiasa dibenarkan. Staff, Tetapan, Laporan Kewangan, Log Aktiviti, Sandaran Data dan Panel hanya untuk admin utama dan doktor.')}</p>
        <button type="submit">${t(lang, 'Tambah Staff')}</button>
      </form>
    </div>
    <div class="card">
      <h2>${t(lang, 'Senarai Akaun Staff')}</h2>
      ${senarai}
    </div>
  `;
  return c.html(page({ title: t(lang, 'Admin — Staff'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/staff', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const nama = String(form.get('nama') || '').trim();
  if (!nama) return c.redirect('/admin/staff');
  const kataLaluan = String(form.get('kata_laluan') || '');
  if (kataLaluan.length < 6) return c.redirect('/admin/staff?ralat=pendek');
  // Log masuk tak sensitif huruf besar/kecil, jadi nama mesti unik tanpa mengira huruf.
  const ada = await db`SELECT 1 FROM admin_staff WHERE lower(nama) = lower(${nama}) LIMIT 1`;
  if (ada.length) return c.redirect('/admin/staff?ralat=wujud');
  const hash = await hashPassword(kataLaluan);
  const izin = simpanIzin(form.getAll('izin'));
  try {
    const doktorMentah = String(form.get('doktor_id') || '').trim();
    const doktorId = /^\d{1,9}$/.test(doktorMentah) ? parseInt(doktorMentah, 10) : null;
    // Pautan doktor hanya diterima jika doktor itu wujud dan aktif.
    await db`INSERT INTO admin_staff (nama, kata_laluan_hash, doktor_id, izin) VALUES (${nama}, ${hash}, (SELECT id FROM doktor WHERE id = ${doktorId} AND aktif = true), ${izin})`;
  } catch (e) {
    return c.redirect('/admin/staff?ralat=wujud');
  }
  return c.redirect('/admin/staff?tambah=1');
});

// Sesi staf yang dinyahaktifkan atau dipadam ditamatkan serta-merta.
adminRoute.post('/admin/staff/:id/nyahaktif', async (c) => {
  const db = sql(c.env);
  await db`UPDATE admin_staff SET aktif = false WHERE id = ${c.req.param('id')}`;
  await db`DELETE FROM admin_sesi WHERE staff_id = ${c.req.param('id')}`;
  return c.redirect('/admin/staff');
});

adminRoute.post('/admin/staff/:id/aktifkan', async (c) => {
  const db = sql(c.env);
  await db`UPDATE admin_staff SET aktif = true WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/staff');
});

adminRoute.post('/admin/staff/:id/doktor', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const mentah = String(form.get('doktor_id') || '').trim();
  const doktorId = /^\d{1,9}$/.test(mentah) ? parseInt(mentah, 10) : null;
  await db`UPDATE admin_staff SET doktor_id = (SELECT id FROM doktor WHERE id = ${doktorId} AND aktif = true) WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/staff');
});

adminRoute.post('/admin/staff/:id/padam', async (c) => {
  const db = sql(c.env);
  await db`DELETE FROM admin_sesi WHERE staff_id = ${c.req.param('id')}`;
  await db`DELETE FROM admin_staff WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/staff');
});

adminRoute.post('/admin/staff/:id/akses', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const izin = simpanIzin(form.getAll('izin'));
  await db`UPDATE admin_staff SET izin = ${izin} WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/staff?simpan=1');
});

adminRoute.post('/admin/staff/:id/reset', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const kataLaluanBaru = String(form.get('kata_laluan_baru') || '');
  if (kataLaluanBaru.length < 6) return c.redirect('/admin/staff?ralat=pendek');
  const hash = await hashPassword(kataLaluanBaru);
  await db`UPDATE admin_staff SET kata_laluan_hash = ${hash} WHERE id = ${c.req.param('id')}`;
  // Kata laluan baharu berkuat kuasa serta-merta: sesi lama staf itu ditamatkan.
  await db`DELETE FROM admin_sesi WHERE staff_id = ${c.req.param('id')}`;
  return c.redirect('/admin/staff?simpan=1');
});

// Akaun Klinik — ringkasan untung rugi syarikat. Pendapatan dikira automatik
// dari rekod bayaran (resit); perbelanjaan dimasukkan manual oleh admin utama.
// Data kewangan sensitif, jadi had kepada admin utama sahaja (sama macam staff).
adminRoute.use('/admin/akaun', requireOwner);
adminRoute.use('/admin/akaun/*', requireOwner);

adminRoute.get('/admin/akaun', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);

  const bulanQuery = (c.req.query('bulan') || '').trim();
  const bulanSemasa = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
  const bulan = /^\d{4}-\d{2}$/.test(bulanQuery) ? bulanQuery : bulanSemasa;

  const pendapatanRows = await db`
    SELECT id, jumlah_rm, kaedah, no_resit, dicipta_pada
    FROM bayaran
    WHERE to_char(dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYY-MM') = ${bulan}
    ORDER BY dicipta_pada DESC
  `;
  const perbelanjaanRows = await db`
    SELECT id, tarikh, kategori, keterangan, jumlah_rm
    FROM perbelanjaan
    WHERE to_char(tarikh, 'YYYY-MM') = ${bulan}
    ORDER BY tarikh DESC, id DESC
  `;

  const jumlahPendapatan = pendapatanRows.reduce((j: number, r: any) => j + Number(r.jumlah_rm), 0);
  const jumlahPerbelanjaan = perbelanjaanRows.reduce((j: number, r: any) => j + Number(r.jumlah_rm), 0);
  const untungRugi = jumlahPendapatan - jumlahPerbelanjaan;

  const fmtRm = (n: number) => `RM ${n.toFixed(2)}`;
  const fmtTarikh = (d: any) => new Date(d).toLocaleDateString('ms-MY');
  const tarikhSemasa = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  // Pecahan kewangan (dikira daripada baris bulan yang sama — tiada pertanyaan tambahan).
  const labelKaedah = (k: string): string => {
    const n = (k || 'tunai').trim().toLowerCase();
    if (n === 'tunai') return t(lang, 'Tunai');
    return n.replace(/(^|[\s-])([a-z])/g, (_m, sep: string, h: string) => sep + h.toUpperCase());
  };
  const LABEL_KATEGORI: Record<string, string> = { sewa: 'Sewa', utiliti: 'Utiliti', gaji: 'Gaji', ubat_bekalan: 'Ubat / Bekalan', 'lain-lain': 'Lain-lain' };
  const kumpulJumlah = (rows: any[], kunciFn: (r: any) => string): [string, { bil: number; jumlah: number }][] => {
    const m = new Map<string, { bil: number; jumlah: number }>();
    for (const r of rows) {
      const k = kunciFn(r);
      const e = m.get(k) || { bil: 0, jumlah: 0 };
      e.bil++; e.jumlah += Number(r.jumlah_rm);
      m.set(k, e);
    }
    return [...m.entries()].sort((a, b) => b[1].jumlah - a[1].jumlah);
  };
  const ikutKaedah = kumpulJumlah(pendapatanRows, (r) => String(r.kaedah || 'tunai').trim().toLowerCase());
  const ikutKategori = kumpulJumlah(perbelanjaanRows, (r) => String(r.kategori || 'lain-lain'));
  const hariIniMyr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
  const pendapatanHariIni = bulan === bulanSemasa
    ? pendapatanRows.filter((r: any) => hariIniMyr.format(new Date(r.dicipta_pada)) === tarikhSemasa).reduce((j: number, r: any) => j + Number(r.jumlah_rm), 0)
    : null;
  const barisPecahan = (label: string, bil: number, jumlah: number) =>
    `<div class="row"><span>${label} <span class="muted">(${bil})</span></span><span>${fmtRm(jumlah)}</span></div>`;
  const kadPecahan = `
    <div class="card">
      <h2>${t(lang, 'Pecahan Kewangan')}</h2>
      ${pendapatanHariIni !== null ? `<div class="row"><span>${t(lang, 'Pendapatan Hari Ini')}</span><span>${fmtRm(pendapatanHariIni)}</span></div>` : ''}
      <div class="row"><span>${t(lang, 'Bilangan Resit Bulan Ini')}</span><span>${pendapatanRows.length}</span></div>
      <h3 style="margin:16px 0 4px;">${t(lang, 'Pendapatan ikut Kaedah Bayaran')}</h3>
      ${ikutKaedah.length ? ikutKaedah.map(([k, e]) => barisPecahan(escapeHtml(labelKaedah(k)), e.bil, e.jumlah)).join('') : `<p class="muted">${t(lang, 'Tiada pendapatan direkodkan bulan ini.')}</p>`}
      <h3 style="margin:16px 0 4px;">${t(lang, 'Perbelanjaan ikut Kategori')}</h3>
      ${ikutKategori.length ? ikutKategori.map(([k, e]) => barisPecahan(escapeHtml(LABEL_KATEGORI[k] ? t(lang, LABEL_KATEGORI[k]) : k), e.bil, e.jumlah)).join('') : `<p class="muted">${t(lang, 'Tiada perbelanjaan direkodkan bulan ini.')}</p>`}
    </div>`;

  const senaraiPendapatan = pendapatanRows.map((r: any) => `
    <div class="row">
      <span>${fmtTarikh(r.dicipta_pada)} &middot; ${t(lang, 'Resit')} ${escapeHtml(r.no_resit)}<br/><span class="muted">${escapeHtml(r.kaedah || 'tunai')}</span></span>
      <span>${fmtRm(Number(r.jumlah_rm))}</span>
    </div>
  `).join('') || `<p class="muted">${t(lang, 'Tiada pendapatan direkodkan bulan ini.')}</p>`;

  const senaraiPerbelanjaan = perbelanjaanRows.map((r: any) => `
    <div class="row">
      <span>${fmtTarikh(r.tarikh)} &middot; ${escapeHtml(r.keterangan)}<br/><span class="muted">${escapeHtml(r.kategori)}</span></span>
      <span>
        ${fmtRm(Number(r.jumlah_rm))}
        <form method="post" action="/admin/akaun/${r.id}/padam?bulan=${bulan}" style="display:inline;" onsubmit="return confirm(${JSON.stringify(t(lang, 'Padam perbelanjaan ini?'))});">
          <button type="submit" class="btn-danger" style="padding:4px 10px;margin:0 0 0 6px;font-size:.8rem;">${t(lang, 'Padam')}</button>
        </form>
      </span>
    </div>
  `).join('') || `<p class="muted">${t(lang, 'Tiada perbelanjaan direkodkan bulan ini.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Laporan Kewangan — Untung Rugi')}</h2>
      <form method="get" action="/admin/akaun" style="margin-bottom:10px;">
        <label>${t(lang, 'Pilih Bulan')}</label>
        <input name="bulan" type="month" value="${bulan}" onchange="this.form.submit()" />
      </form>
      <div class="row"><span>${t(lang, 'Jumlah Pendapatan')}</span><span>${fmtRm(jumlahPendapatan)}</span></div>
      <div class="row"><span>${t(lang, 'Jumlah Perbelanjaan')}</span><span>${fmtRm(jumlahPerbelanjaan)}</span></div>
      <div class="row" style="border-bottom:none;"><span><b>${untungRugi >= 0 ? t(lang, 'Untung Bersih') : t(lang, 'Rugi Bersih')}</b></span><span style="color:${untungRugi >= 0 ? 'var(--brand)' : 'var(--danger)'};"><b>${fmtRm(Math.abs(untungRugi))}</b></span></div>
    </div>
    ${kadPecahan}
    <div class="card">
      <h2>${t(lang, 'Tambah Perbelanjaan')}</h2>
      <p class="muted">${t(lang, 'Ambil gambar bil/resit — sistem cuba isi tarikh, kategori, keterangan & jumlah secara automatik. Sila semak & betulkan jika perlu.')}</p>
      <input id="gambar-bil" type="file" accept="image/*" capture="environment" onchange="scanBilPerbelanjaan()" />
      <p class="muted" id="status-imbas-bil"></p>
      <form id="borang-perbelanjaan" method="post" action="/admin/akaun?bulan=${bulan}">
        <label>${t(lang, 'Tarikh')}</label>
        <input id="pb-tarikh" name="tarikh" type="date" value="${tarikhSemasa}" required />
        <label>${t(lang, 'Kategori')}</label>
        <select id="pb-kategori" name="kategori">
          <option value="sewa">${t(lang, 'Sewa')}</option>
          <option value="utiliti">${t(lang, 'Utiliti')}</option>
          <option value="gaji">${t(lang, 'Gaji')}</option>
          <option value="ubat_bekalan">${t(lang, 'Ubat / Bekalan')}</option>
          <option value="lain-lain" selected>${t(lang, 'Lain-lain')}</option>
        </select>
        <label>${t(lang, 'Keterangan')}</label>
        <input id="pb-keterangan" name="keterangan" required />
        <label>${t(lang, 'Jumlah (RM)')}</label>
        <input id="pb-jumlah" name="jumlah_rm" type="number" step="0.01" min="0" required />
        <button type="submit">${t(lang, 'Tambah Perbelanjaan')}</button>
      </form>
    </div>
    <script>
      async function scanBilPerbelanjaan() {
        var input = document.getElementById('gambar-bil');
        var status = document.getElementById('status-imbas-bil');
        var file = input.files[0];
        if (!file) return;
        status.textContent = ${JSON.stringify(t(lang, 'Sedang mengimbas bil...'))};
        try {
          var fd = new FormData();
          fd.append('gambar', file);
          var res = await fetch('/admin/akaun/ocr', { method: 'POST', body: fd });
          var data = await res.json();
          var isi = false;
          if (data.tarikh) { document.getElementById('pb-tarikh').value = data.tarikh; isi = true; }
          if (data.kategori) { document.getElementById('pb-kategori').value = data.kategori; isi = true; }
          if (data.keterangan) { document.getElementById('pb-keterangan').value = data.keterangan; isi = true; }
          if (data.jumlah_rm != null) { document.getElementById('pb-jumlah').value = data.jumlah_rm; isi = true; }
          status.textContent = isi
            ? '✅ ' + ${JSON.stringify(t(lang, 'Borang diisi automatik. Sila semak & betulkan jika perlu.'))}
            : '⚠️ ' + ${JSON.stringify(t(lang, 'Tiada maklumat dikesan pada bil ini. Sila isi secara manual. ['))} + (data._debug || data.error || 'tiada respons') + ']';
        } catch (e) {
          status.textContent = ${JSON.stringify(t(lang, 'Imbasan gagal. Sila isi secara manual.'))};
        }
      }
    </script>
    <div class="card">
      <h2>${t(lang, 'Pendapatan Bulan Ini')}</h2>
      ${senaraiPendapatan}
    </div>
    <div class="card">
      <h2>${t(lang, 'Perbelanjaan Bulan Ini')}</h2>
      ${senaraiPerbelanjaan}
    </div>
  `;
  return c.html(page({ title: t(lang, 'Laporan Kewangan'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/akaun/ocr', async (c) => {
  const form = await c.req.formData();
  const fail = form.get('gambar') as unknown as File | null;
  if (!fail || fail.size === 0) return c.json({ error: 'Tiada gambar' }, 400);
  try {
    const buf = await fail.arrayBuffer();
    const data = await ocrPerbelanjaan(c.env, buf, fail.type || 'image/jpeg');
    return c.json(data);
  } catch (e: any) {
    return c.json({ tarikh: '', kategori: 'lain-lain', keterangan: '', jumlah_rm: null, error: String(e?.message || e) }, 500);
  }
});

adminRoute.post('/admin/akaun', async (c) => {
  const db = sql(c.env);
  const bulan = (c.req.query('bulan') || '').trim();
  const form = await c.req.formData();
  const tarikh = String(form.get('tarikh') || '').trim();
  const kategori = String(form.get('kategori') || 'lain-lain').trim();
  const keterangan = String(form.get('keterangan') || '').trim();
  const jumlahRm = parseFloat(String(form.get('jumlah_rm') || '0'));
  if (tarikh && keterangan && jumlahRm > 0) {
    await db`INSERT INTO perbelanjaan (tarikh, kategori, keterangan, jumlah_rm) VALUES (${tarikh}, ${kategori}, ${keterangan}, ${jumlahRm})`;
  }
  return c.redirect(`/admin/akaun${bulan ? '?bulan=' + bulan : ''}`);
});

adminRoute.post('/admin/akaun/:id/padam', async (c) => {
  const db = sql(c.env);
  const bulan = (c.req.query('bulan') || '').trim();
  await db`DELETE FROM perbelanjaan WHERE id = ${c.req.param('id')}`;
  return c.redirect(`/admin/akaun${bulan ? '?bulan=' + bulan : ''}`);
});

// Pemilih waktu 12 jam (Jam + Minit + AM/PM). <input type="time"> ikut tetapan
// 24 jam telefon dan tak boleh dipaksa 12 jam, jadi guna tiga <select>; nilai
// sebenar dihantar sebagai "HH:MM" (24 jam) melalui input tersembunyi.
function pemilihMasa12(nama: string, lang: Lang, awal?: string | null): string {
  const pilih = masaKePemilih(awal);
  const jam = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${pilih && pilih.jam === String(i + 1) ? ' selected' : ''}>${i + 1}</option>`).join('');
  const senaraiMinit = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
  if (pilih && !senaraiMinit.includes(pilih.minit)) senaraiMinit.push(pilih.minit);
  const minit = senaraiMinit.map((m) => `<option value="${m}"${pilih && pilih.minit === m ? ' selected' : ''}>${m}</option>`).join('');
  return `<div class="pilih-masa" style="display:flex;gap:8px;">
    <select class="pm-jam" aria-label="${t(lang, 'Jam')}" style="flex:1;"><option value="">${t(lang, 'Jam')}</option>${jam}</select>
    <select class="pm-minit" aria-label="${t(lang, 'Minit')}" style="flex:1;">${minit}</select>
    <select class="pm-ampm" aria-label="AM/PM" style="flex:1;"><option value="AM"${pilih && pilih.ampm === 'AM' ? ' selected' : ''}>AM</option><option value="PM"${pilih && pilih.ampm === 'PM' ? ' selected' : ''}>PM</option></select>
    <input type="hidden" name="${nama}" value="${pilih ? String(awal).slice(0, 5) : ''}" />
  </div>`;
}

adminRoute.get('/admin/doktor', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const senaraiDoktor = await db`SELECT id, nama, no_pendaftaran, aktif, syif_mula, syif_akhir FROM doktor ORDER BY dicipta_pada DESC`;

  // "21:00:00" -> "9:00 PM" (paparan 12 jam, AM/PM)
  const fmtMasa = (tm: string | null) => {
    if (!tm) return '';
    const [hh, mm] = String(tm).slice(0, 5).split(':');
    const h = parseInt(hh, 10);
    if (isNaN(h)) return String(tm).slice(0, 5);
    return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h >= 12 ? 'PM' : 'AM'}`;
  };

  const senarai = senaraiDoktor.map((r: any) => `
    <div class="row">
      <span>
        ${escapeHtml(r.nama)}${r.no_pendaftaran ? ' &middot; ' + escapeHtml(r.no_pendaftaran) : ''} ${r.aktif ? '' : `<span class="muted">${t(lang, '(nyahaktif)')}</span>`}
        ${r.syif_mula && r.syif_akhir ? `<br/><span class="muted">${t(lang, 'Syif: ')}${fmtMasa(r.syif_mula)} – ${fmtMasa(r.syif_akhir)}</span>` : ''}
      </span>
      <span>
        <form method="post" action="/admin/doktor/${r.id}/${r.aktif ? 'nyahaktif' : 'aktifkan'}" style="display:inline;">
          <button type="submit">${r.aktif ? t(lang, 'Nyahaktifkan') : t(lang, 'Aktifkan')}</button>
        </form>
        <form method="post" action="/admin/doktor/${r.id}/padam" style="display:inline;" onsubmit="return confirm(${JSON.stringify(t(lang, 'Padam '))} + ${JSON.stringify(r.nama)} + '?');">
          <button type="submit">${t(lang, 'Padam')}</button>
        </form>
      </span>
    </div>
  `).join('') || `<p class="muted">${t(lang, 'Tiada doktor didaftarkan lagi.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Tambah Doktor')}</h2>
      <form method="post" action="/admin/doktor">
        <label>${t(lang, 'Nama Doktor')}</label>
        <input name="nama" required />
        <label>${t(lang, 'No. Pendaftaran (pilihan)')}</label>
        <input name="no_pendaftaran" />
        <label>${t(lang, 'Waktu Mula Syif (pilihan)')}</label>
        ${pemilihMasa12('syif_mula', lang)}
        <label>${t(lang, 'Waktu Akhir Syif (pilihan)')}</label>
        ${pemilihMasa12('syif_akhir', lang)}
        <p class="muted">${t(lang, 'Isi waktu syif supaya sistem boleh cadangkan doktor ini secara automatik bila jana sijil cuti sakit ikut waktu. Kosongkan jika tak perlu.')}</p>
        <button type="submit">${t(lang, 'Tambah Doktor')}</button>
      </form>
      <script>
        // Gabung Jam + Minit + AM/PM menjadi nilai 24 jam "HH:MM" dalam input tersembunyi.
        Array.prototype.forEach.call(document.querySelectorAll('.pilih-masa'), function(w){
          var jam = w.querySelector('.pm-jam'), minit = w.querySelector('.pm-minit'), ap = w.querySelector('.pm-ampm'), out = w.querySelector('input[type=hidden]');
          function kemas(){
            if (!jam.value) { out.value = ''; return; }
            var h = parseInt(jam.value, 10) % 12 + (ap.value === 'PM' ? 12 : 0);
            out.value = (h < 10 ? '0' : '') + h + ':' + minit.value;
          }
          jam.addEventListener('change', kemas); minit.addEventListener('change', kemas); ap.addEventListener('change', kemas);
          kemas();
        });
      </script>
    </div>
    <div class="card">
      <h2>${t(lang, 'Senarai Doktor')}</h2>
      ${senarai}
    </div>
  `;
  return c.html(page({ title: t(lang, 'Doktor'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/doktor', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const nama = String(form.get('nama') || '').trim();
  const no_pendaftaran = String(form.get('no_pendaftaran') || '').trim();
  const syif_mula = String(form.get('syif_mula') || '').trim() || null;
  const syif_akhir = String(form.get('syif_akhir') || '').trim() || null;
  if (!nama) return c.redirect('/admin/doktor');
  await db`INSERT INTO doktor (nama, no_pendaftaran, syif_mula, syif_akhir) VALUES (${nama}, ${no_pendaftaran}, ${syif_mula}, ${syif_akhir})`;
  return c.redirect('/admin/doktor');
});

adminRoute.post('/admin/doktor/:id/nyahaktif', async (c) => {
  const db = sql(c.env);
  await db`UPDATE doktor SET aktif = false WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/doktor');
});

adminRoute.post('/admin/doktor/:id/aktifkan', async (c) => {
  const db = sql(c.env);
  await db`UPDATE doktor SET aktif = true WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/doktor');
});

adminRoute.post('/admin/doktor/:id/padam', async (c) => {
  const db = sql(c.env);
  await db`DELETE FROM doktor WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/doktor');
});

// ======================= TEMUJANJI (janji temu pesakit) =======================
// Staf catat temujanji (nama, telefon, tarikh, masa, doktor pilihan). Pada hari
// temujanji, butang "Daftar Hadir" terus memberi nombor giliran. Peringatan
// dihantar melalui WhatsApp (wa.me, staf tekan hantar) — butang jadi merah
// selepas ditekan, sama seperti butang WhatsApp lain.
const ID_TEMUJANJI_SAH = /^\d{1,9}$/;

const SKRIP_PILIH_MASA = `<script>
  // Gabung Jam + Minit + AM/PM menjadi nilai 24 jam "HH:MM" dalam input tersembunyi.
  Array.prototype.forEach.call(document.querySelectorAll('.pilih-masa'), function(w){
    var jam = w.querySelector('.pm-jam'), minit = w.querySelector('.pm-minit'), ap = w.querySelector('.pm-ampm'), out = w.querySelector('input[type=hidden]');
    function kemas(){
      if (!jam.value) { out.value = ''; return; }
      var h = parseInt(jam.value, 10) % 12 + (ap.value === 'PM' ? 12 : 0);
      out.value = (h < 10 ? '0' : '') + h + ':' + minit.value;
    }
    jam.addEventListener('change', kemas); minit.addEventListener('change', kemas); ap.addEventListener('change', kemas);
    kemas();
  });
</script>`;

async function doktorUntukTemujanji(db: any, pilihId: string): Promise<{ id: number; nama: string }[]> {
  const id = ID_TEMUJANJI_SAH.test(pilihId) ? parseInt(pilihId, 10) : 0;
  return (await db`SELECT id, nama FROM doktor WHERE aktif = true OR id = ${id} ORDER BY nama ASC`) as any;
}

// Pulang id doktor yang wujud, atau null (tiada pilihan / doktor sudah dipadam).
async function sahkanDoktorTemujanji(db: any, raw: string): Promise<number | null> {
  if (!ID_TEMUJANJI_SAH.test(raw)) return null;
  const id = parseInt(raw, 10);
  const r = await db`SELECT id FROM doktor WHERE id = ${id}`;
  return r.length ? id : null;
}

function borangTemujanjiHtml(o: { lang: Lang; namaKlinik: string; tajuk: string; action: string; butang: string; nilai: NilaiTemujanji; ralat: string | null; doktor: { id: number; nama: string }[]; hariIni: string }): string {
  const { lang, nilai } = o;
  const pilihanDoktor = o.doktor.length
    ? `<label>${t(lang, 'Doktor (pilihan)')}</label>
       <select name="doktor_id">
         <option value="">${t(lang, 'Tiada pilihan')}</option>
         ${o.doktor.map((d) => `<option value="${d.id}"${String(d.id) === nilai.doktorIdRaw ? ' selected' : ''}>${escapeHtml(d.nama)}</option>`).join('')}
       </select>`
    : '';
  return `
    <h1>${escapeHtml(o.namaKlinik)}</h1>
    <p class="top-link"><a href="/admin/temujanji">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${o.tajuk}</h2>
      ${o.ralat ? `<p style="color:var(--danger);font-weight:700;">${escapeHtml(t(lang, o.ralat))}</p>` : ''}
      <form method="post" action="${o.action}">
        <label>${t(lang, 'Nama Pesakit')}</label>
        <input name="nama" required maxlength="120" autocomplete="off" value="${escapeHtml(nilai.nama)}" />
        <label>${t(lang, 'No. Telefon')}</label>
        <input name="no_telefon" type="tel" inputmode="tel" required maxlength="30" autocomplete="off" placeholder="${t(lang, 'cth. 012-3456789')}" value="${escapeHtml(nilai.no_telefon)}" />
        <label>${t(lang, 'Tarikh')}</label>
        <input name="tarikh" type="date" required min="${o.hariIni}" value="${escapeHtml(nilai.tarikh)}" />
        <label>${t(lang, 'Masa')}</label>
        ${pemilihMasa12('masa', lang, nilai.masa)}
        ${pilihanDoktor}
        <label>${t(lang, 'Catatan (pilihan)')}</label>
        <textarea name="catatan" rows="2" maxlength="300" placeholder="${t(lang, 'cth. susulan tekanan darah')}">${escapeHtml(nilai.catatan)}</textarea>
        <button type="submit">${o.butang}</button>
      </form>
      ${SKRIP_PILIH_MASA}
    </div>`;
}

function nilaiTemujanjiKosong(): NilaiTemujanji {
  return { nama: '', no_telefon: '', tarikh: '', masa: '', doktorIdRaw: '', catatan: '' };
}

async function bacaBorangTemujanji(c: any, hariIni: string) {
  const form = await c.req.formData();
  return semakTemujanji({ nama: form.get('nama'), no_telefon: form.get('no_telefon'), tarikh: form.get('tarikh'), masa: form.get('masa'), doktor_id: form.get('doktor_id'), catatan: form.get('catatan') }, hariIni);
}

adminRoute.get('/admin/temujanji', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const hariIni = hariIniMy();
  const lepas = c.req.query('lepas') === '1';
  const dari = lepas ? tambahHari(hariIni, -14) : hariIni;
  const hingga = lepas ? tambahHari(hariIni, -1) : tambahHari(hariIni, 60);
  const [rows, waSudah] = await Promise.all([
    db`SELECT t.id, t.nama, t.no_telefon, t.tarikh::text AS tarikh, to_char(t.masa, 'HH24:MI') AS masa, t.catatan, t.status, d.nama AS doktor_nama
       FROM temujanji t LEFT JOIN doktor d ON d.id = t.doktor_id
       WHERE t.tarikh >= ${dari}::date AND t.tarikh <= ${hingga}::date
       ORDER BY t.tarikh ASC, t.masa ASC, t.id ASC`,
    muatWaDihantar(db),
  ]);

  const LENCANA: Record<string, { kelas: string; gaya: string; teks: string }> = {
    dijadual: { kelas: 'badge badge-menunggu', gaya: '', teks: 'Dijadual' },
    hadir: { kelas: 'badge badge-selesai', gaya: '', teks: 'Sudah hadir' },
    batal: { kelas: 'badge', gaya: 'background:var(--line);color:var(--muted);', teks: 'Dibatalkan' },
    tidak_hadir: { kelas: 'badge', gaya: 'background:var(--danger-pale);color:var(--danger);', teks: 'Tidak hadir' },
  };

  const kad = (r: any): string => {
    const st = statusPapar(String(r.status), String(r.tarikh), hariIni);
    const noWa = nomborWaSah(r.no_telefon);
    const telPapar = noWa ? formatNoPapar(noWa) : String(r.no_telefon || '');
    const lencana = LENCANA[st];
    const boleh = st === 'dijadual';
    const mesej = binaMesejTemujanji({ lang, nama: String(r.nama), namaKlinik: tetapan.nama_klinik, tarikh: String(r.tarikh), masa: String(r.masa) });
    const kunciWa = `temujanji:${r.id}`;
    const butangWa = boleh
      ? (noWa
        ? `<a class="btn btn-secondary${kelasWa(waSudah, kunciWa)}" ${atrWa(kunciWa)} style="background:#25D366;border-color:#1ebe57;color:#fff;" target="_blank" rel="noopener" href="https://wa.me/${noWa}?text=${encodeURIComponent(mesej)}">${t(lang, '💬 Hantar Peringatan')}</a>`
        : `<span class="muted" style="font-size:.8rem;">${t(lang, 'No. telefon tidak sah — tiada butang WhatsApp')}</span>`)
      : '';
    const butangHadir = boleh && r.tarikh === hariIni
      ? `<form method="post" action="/admin/temujanji/${r.id}/hadir"><button type="submit">${t(lang, 'Daftar Hadir')}</button></form>`
      : '';
    const butangUbah = boleh ? `<a class="btn btn-secondary" href="/admin/temujanji/${r.id}/ubah">${t(lang, 'Ubah')}</a>` : '';
    const butangBatal = boleh
      ? `<form method="post" action="/admin/temujanji/${r.id}/batal" onsubmit="return confirm(${escapeHtml(JSON.stringify(t(lang, 'Batalkan temujanji ') + r.nama + '?'))});"><button type="submit" class="btn-danger">${t(lang, 'Batal')}</button></form>`
      : '';
    return `
    <div class="card" style="padding:14px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <div><b style="font-size:1.05rem;">${escapeHtml(fmtMasa12(String(r.masa)))}</b> &middot; <b>${escapeHtml(String(r.nama))}</b></div>
        <span class="${lencana.kelas}"${lencana.gaya ? ` style="${lencana.gaya}"` : ''}>${t(lang, lencana.teks)}</span>
      </div>
      <div class="muted" style="margin-top:4px;">${escapeHtml(telPapar)}${r.doktor_nama ? ' &middot; ' + escapeHtml(String(r.doktor_nama)) : ''}</div>
      ${r.catatan ? `<div class="muted" style="margin-top:2px;">${escapeHtml(String(r.catatan))}</div>` : ''}
      ${boleh ? `<div class="actions">${butangWa}${butangHadir}${butangUbah}${butangBatal}</div>` : ''}
    </div>`;
  };

  const kumpul = (senarai: any[]): string => {
    const ikutTarikh = new Map<string, any[]>();
    for (const r of senarai) {
      const k = String(r.tarikh);
      if (!ikutTarikh.has(k)) ikutTarikh.set(k, []);
      ikutTarikh.get(k)!.push(r);
    }
    return [...ikutTarikh.entries()].map(([tarikh, item]) => `<h3 style="margin:16px 0 8px;">${escapeHtml(fmtTarikhTemujanji(lang, tarikh))} <span class="muted">(${item.length})</span></h3>${item.map(kad).join('')}`).join('');
  };

  let kandungan: string;
  if (lepas) {
    const mundur = [...rows].reverse();
    kandungan = `
      <h2>${t(lang, 'Temujanji Lepas (14 hari)')}</h2>
      ${mundur.length ? kumpul(mundur) : `<p class="muted">${t(lang, 'Tiada temujanji dalam 14 hari lepas.')}</p>`}
      <p class="top-link"><a href="/admin/temujanji">${t(lang, 'Kembali ke temujanji akan datang')}</a></p>`;
  } else {
    const hariNi = rows.filter((r: any) => r.tarikh === hariIni);
    const akanDatang = rows.filter((r: any) => r.tarikh > hariIni);
    kandungan = `
      <h2>${t(lang, 'Hari Ini')} (${hariNi.length})</h2>
      ${hariNi.length ? hariNi.map(kad).join('') : `<p class="muted">${t(lang, 'Tiada temujanji hari ini.')}</p>`}
      <h2>${t(lang, 'Akan Datang')}</h2>
      ${akanDatang.length ? kumpul(akanDatang) : `<p class="muted">${t(lang, 'Tiada temujanji akan datang.')}</p>`}
      <p class="top-link"><a href="/admin/temujanji?lepas=1">${t(lang, 'Lihat temujanji 14 hari lepas')}</a></p>`;
  }

  // Mesej kejayaan ringkas (senarai putih — nilai lain diabaikan).
  const ok = c.req.query('ok') || '';
  const noHadir = /^\d{1,6}$/.test(c.req.query('hadir') || '') ? c.req.query('hadir') : '';
  const notis = noHadir
    ? `${t(lang, '✅ Pesakit sudah didaftar hadir. No. giliran: #')}${noHadir}`
    : ({ baharu: '✅ Temujanji disimpan.', kemaskini: '✅ Temujanji dikemas kini.', batal: '✅ Temujanji dibatalkan.' } as Record<string, string>)[ok];
  const notisHtml = notis ? `<div class="info-strip" style="color:var(--brand);font-weight:700;">${noHadir ? notis : escapeHtml(t(lang, notis))}</div>` : '';

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    ${notisHtml}
    <a class="btn" href="/admin/temujanji/baharu" style="display:block;text-align:center;margin:0 0 14px;">${t(lang, '+ Temujanji Baharu')}</a>
    ${kandungan}
    ${waTandaSnippet()}
  `;
  return c.html(page({ title: t(lang, 'Temujanji'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path + (lepas ? '?lepas=1' : '')) }));
});

adminRoute.get('/admin/temujanji/baharu', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const body = borangTemujanjiHtml({
    lang, namaKlinik: tetapan.nama_klinik, tajuk: t(lang, 'Temujanji Baharu'), action: '/admin/temujanji', butang: t(lang, 'Simpan Temujanji'),
    nilai: nilaiTemujanjiKosong(), ralat: null, doktor: await doktorUntukTemujanji(db, ''), hariIni: hariIniMy(),
  });
  return c.html(page({ title: t(lang, 'Temujanji Baharu'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/temujanji', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const hariIni = hariIniMy();
  const { nilai, ralat } = await bacaBorangTemujanji(c, hariIni);
  if (ralat) {
    const body = borangTemujanjiHtml({
      lang, namaKlinik: tetapan.nama_klinik, tajuk: t(lang, 'Temujanji Baharu'), action: '/admin/temujanji', butang: t(lang, 'Simpan Temujanji'),
      nilai, ralat, doktor: await doktorUntukTemujanji(db, nilai.doktorIdRaw), hariIni,
    });
    return c.html(page({ title: t(lang, 'Temujanji Baharu'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, '/admin/temujanji/baharu') }), 400);
  }
  const doktorId = await sahkanDoktorTemujanji(db, nilai.doktorIdRaw);
  // Elak rekod berganda bila butang ditekan dua kali / borang dihantar semula:
  // orang yang sama, tarikh & masa sama, masih dijadual -> tidak ditambah lagi.
  await db`
    INSERT INTO temujanji (nama, no_telefon, tarikh, masa, doktor_id, catatan)
    SELECT ${nilai.nama}::text, ${nilai.no_telefon}::text, ${nilai.tarikh}::date, ${nilai.masa}::time, ${doktorId}::int, ${nilai.catatan}::text
    WHERE NOT EXISTS (
      SELECT 1 FROM temujanji
      WHERE status = 'dijadual' AND tarikh = ${nilai.tarikh}::date AND masa = ${nilai.masa}::time
        AND no_telefon = ${nilai.no_telefon}::text AND lower(btrim(nama)) = lower(btrim(${nilai.nama}::text))
    )`;
  return c.redirect('/admin/temujanji?ok=baharu', 303);
});

adminRoute.get('/admin/temujanji/:id/ubah', async (c) => {
  const id = c.req.param('id');
  if (!ID_TEMUJANJI_SAH.test(id)) return c.redirect('/admin/temujanji', 303);
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const hariIni = hariIniMy();
  const r = (await db`SELECT id, nama, no_telefon, tarikh::text AS tarikh, to_char(masa, 'HH24:MI') AS masa, doktor_id, catatan FROM temujanji WHERE id = ${parseInt(id, 10)} AND status = 'dijadual' AND tarikh >= ${hariIni}::date`)[0] as any;
  if (!r) return c.redirect('/admin/temujanji', 303);
  const nilai: NilaiTemujanji = { nama: String(r.nama), no_telefon: String(r.no_telefon), tarikh: String(r.tarikh), masa: String(r.masa), doktorIdRaw: r.doktor_id ? String(r.doktor_id) : '', catatan: String(r.catatan || '') };
  const body = borangTemujanjiHtml({
    lang, namaKlinik: tetapan.nama_klinik, tajuk: t(lang, 'Ubah Temujanji'), action: `/admin/temujanji/${id}`, butang: t(lang, 'Simpan Perubahan'),
    nilai, ralat: null, doktor: await doktorUntukTemujanji(db, nilai.doktorIdRaw), hariIni,
  });
  return c.html(page({ title: t(lang, 'Ubah Temujanji'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/temujanji/:id', async (c) => {
  const id = c.req.param('id');
  if (!ID_TEMUJANJI_SAH.test(id)) return c.redirect('/admin/temujanji', 303);
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const hariIni = hariIniMy();
  const { nilai, ralat } = await bacaBorangTemujanji(c, hariIni);
  if (ralat) {
    const body = borangTemujanjiHtml({
      lang, namaKlinik: tetapan.nama_klinik, tajuk: t(lang, 'Ubah Temujanji'), action: `/admin/temujanji/${id}`, butang: t(lang, 'Simpan Perubahan'),
      nilai, ralat, doktor: await doktorUntukTemujanji(db, nilai.doktorIdRaw), hariIni,
    });
    return c.html(page({ title: t(lang, 'Ubah Temujanji'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, `/admin/temujanji/${id}/ubah`) }), 400);
  }
  const doktorId = await sahkanDoktorTemujanji(db, nilai.doktorIdRaw);
  const kemas = await db`
    UPDATE temujanji SET nama = ${nilai.nama}::text, no_telefon = ${nilai.no_telefon}::text, tarikh = ${nilai.tarikh}::date, masa = ${nilai.masa}::time, doktor_id = ${doktorId}::int, catatan = ${nilai.catatan}::text
    WHERE id = ${parseInt(id, 10)} AND status = 'dijadual' RETURNING id`;
  // Tarikh/masa mungkin berubah -> butang WhatsApp kembali hijau (peringatan baharu perlu dihantar).
  if (kemas.length) { try { await db`DELETE FROM wa_dihantar WHERE kunci = ${'temujanji:' + id}`; } catch { /* jadual penanda belum wujud — tiada apa untuk dipadam */ } }
  return c.redirect('/admin/temujanji?ok=kemaskini', 303);
});

adminRoute.post('/admin/temujanji/:id/batal', async (c) => {
  const id = c.req.param('id');
  if (ID_TEMUJANJI_SAH.test(id)) {
    const db = sql(c.env);
    await db`UPDATE temujanji SET status = 'batal' WHERE id = ${parseInt(id, 10)} AND status = 'dijadual'`;
  }
  return c.redirect('/admin/temujanji?ok=batal', 303);
});

// Daftar hadir: pesakit sampai pada hari temujanji -> terus dapat nombor giliran
// (sama seperti pendaftaran biasa). Status 'hadir' dituntut dahulu secara atomik
// supaya tekan dua kali / dua staf serentak tidak menghasilkan dua nombor.
adminRoute.post('/admin/temujanji/:id/hadir', async (c) => {
  const id = c.req.param('id');
  if (!ID_TEMUJANJI_SAH.test(id)) return c.redirect('/admin/temujanji', 303);
  const idNum = parseInt(id, 10);
  const db = sql(c.env);
  const hariIni = hariIniMy();
  const tuntut = await db`UPDATE temujanji SET status = 'hadir' WHERE id = ${idNum} AND status = 'dijadual' AND tarikh = ${hariIni}::date RETURNING id, nama, no_telefon`;
  if (!tuntut.length) return c.redirect('/admin/temujanji', 303);
  const tj = tuntut[0] as any;
  try {
    const nama = String(tj.nama).trim();
    const wa = nomborWaSah(tj.no_telefon);
    const tempatan = wa && wa.startsWith('60') ? '0' + wa.slice(2) : wa;
    // Profil sedia ada (format no. telefon boleh berbeza: 012-..., 6012..., +6012...)
    let profil = wa
      ? ((await db`SELECT id, nama, no_telefon, COALESCE(no_kp, '') AS no_kp, COALESCE(alamat, '') AS alamat FROM pesakit_profil WHERE regexp_replace(no_telefon, '[^0-9]', '', 'g') IN (${wa}, ${tempatan}) ORDER BY id ASC LIMIT 1`)[0] as any)
      : undefined;
    if (!profil) {
      // Profil baharu — tiada maklumat peribadi lain diisi (staf boleh lengkapkan kemudian).
      profil = (await db`
        INSERT INTO pesakit_profil (token, nama, no_kp, alamat, no_telefon)
        VALUES (${crypto.randomUUID()}, ${nama}, '', '', ${String(tj.no_telefon)})
        ON CONFLICT (no_telefon) DO UPDATE SET nama = pesakit_profil.nama
        RETURNING id, nama, no_telefon, COALESCE(no_kp, '') AS no_kp, COALESCE(alamat, '') AS alamat`)[0] as any;
    }
    // Profil milik ahli keluarga lain (nama berbeza, telefon sama): jangan salin IC/alamat orang lain.
    const orangSama = String(profil.nama).trim().toLowerCase() === nama.toLowerCase();
    const sama = await db`
      SELECT id, no_giliran FROM pesakit_giliran
      WHERE no_telefon = ${String(profil.no_telefon)} AND lower(btrim(nama)) = lower(btrim(${nama}))
        AND status IN ('menunggu', 'dipanggil')
        AND (dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur' - interval '7 hours')::date = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date
      ORDER BY dicipta_pada DESC LIMIT 1`;
    let giliranId: number;
    let noGiliran: number;
    if (sama.length) {
      giliranId = (sama[0] as any).id as number;
      noGiliran = (sama[0] as any).no_giliran as number;
    } else {
      const baru = await ambilNomborGiliran(db, { id: profil.id as number, nama, no_telefon: String(profil.no_telefon), no_kp: orangSama ? String(profil.no_kp) : '', alamat: orangSama ? String(profil.alamat) : '' });
      giliranId = baru.id;
      noGiliran = baru.noGiliran;
    }
    await db`UPDATE temujanji SET giliran_id = ${giliranId}::int WHERE id = ${idNum}`;
    return c.redirect(`/admin/temujanji?hadir=${noGiliran}`, 303);
  } catch (e) {
    // Gagal separuh jalan -> pulihkan status supaya staf boleh cuba lagi.
    try { await db`UPDATE temujanji SET status = 'dijadual', giliran_id = NULL WHERE id = ${idNum}`; } catch { /* abaikan */ }
    throw e;
  }
});

adminRoute.get('/admin/ubat', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const q = (c.req.query('q') || '').trim();
  const senaraiUbat = q
    ? await db`SELECT id, nama_ubat, kuantiti, unit, nota FROM stok_ubat WHERE nama_ubat ILIKE ${'%' + q + '%'} ORDER BY nama_ubat ASC`
    : await db`SELECT id, nama_ubat, kuantiti, unit, nota FROM stok_ubat ORDER BY nama_ubat ASC`;

  const senarai = senaraiUbat.map((r: any) => `
    <div class="row">
      <span>
        <b>${escapeHtml(r.nama_ubat)}</b> &middot; ${r.kuantiti} ${escapeHtml(r.unit)}
        ${r.nota ? `<br/><span class="muted">${escapeHtml(r.nota)}</span>` : ''}
      </span>
      <span>
        <form method="post" action="/admin/ubat/${r.id}/kemaskini" style="display:inline-flex;gap:6px;align-items:center;">
          <input name="kuantiti" type="number" value="${r.kuantiti}" style="width:80px;" required />
          <button type="submit">${t(lang, 'Kemaskini')}</button>
        </form>
        <form method="post" action="/admin/ubat/${r.id}/jual" style="display:inline-flex;gap:6px;align-items:center;margin-top:6px;" onsubmit="return confirm(${JSON.stringify(t(lang, 'Rekod jualan/penggunaan '))} + ${JSON.stringify(r.nama_ubat)} + ${JSON.stringify(t(lang, '? Stok akan dikurangkan.'))});">
          <input name="kuantiti" type="number" min="1" placeholder="${t(lang, 'Jual/guna')}" style="width:90px;" required />
          <button type="submit" class="btn-secondary">${t(lang, 'Jual/Guna')}</button>
        </form>
        <form method="post" action="/admin/ubat/${r.id}/padam" style="display:inline;margin-top:6px;" onsubmit="return confirm(${JSON.stringify(t(lang, 'Padam '))} + ${JSON.stringify(r.nama_ubat)} + '?');">
          <button type="submit" class="btn-danger">${t(lang, 'Padam')}</button>
        </form>
      </span>
    </div>
  `).join('') || `<p class="muted">${t(lang, 'Tiada ubat didaftarkan lagi.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Tambah Ubat')}</h2>
      <form method="post" action="/admin/ubat">
        <label>${t(lang, 'Nama Ubat')}</label>
        <input name="nama_ubat" required />
        <label>${t(lang, 'Kuantiti')}</label>
        <input name="kuantiti" type="number" min="0" value="0" required />
        <label>${t(lang, 'Unit (cth: biji, botol, tiub)')}</label>
        <input name="unit" value="biji" />
        <label>${t(lang, 'Nota (pilihan)')}</label>
        <input name="nota" />
        <button type="submit">${t(lang, 'Tambah Ubat')}</button>
      </form>
    </div>
    <div class="card">
      <h2>${t(lang, 'Senarai Stok Ubat')}</h2>
      <form method="get" action="/admin/ubat" style="margin-bottom:12px;">
        <input name="q" placeholder="${t(lang, 'Cari nama ubat...')}" value="${escapeHtml(q)}" />
        <button type="submit">${t(lang, 'Cari')}</button>
      </form>
      ${senarai}
    </div>
  `;
  return c.html(page({ title: t(lang, 'Stok Ubat'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/ubat', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const nama_ubat = String(form.get('nama_ubat') || '').trim();
  const kuantiti = parseInt(String(form.get('kuantiti') || '0'), 10) || 0;
  const unit = String(form.get('unit') || 'biji').trim() || 'biji';
  const nota = String(form.get('nota') || '').trim();
  if (!nama_ubat) return c.redirect('/admin/ubat');
  await db`INSERT INTO stok_ubat (nama_ubat, kuantiti, unit, nota) VALUES (${nama_ubat}, ${kuantiti}, ${unit}, ${nota})`;
  return c.redirect('/admin/ubat');
});

adminRoute.post('/admin/ubat/:id/kemaskini', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const kuantiti = parseInt(String(form.get('kuantiti') || '0'), 10) || 0;
  await db`UPDATE stok_ubat SET kuantiti = ${kuantiti}, dikemaskini_pada = now() WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/ubat');
});

// Bila klinik jual/guna ubat untuk pesakit, kurangkan stok secara auto —
// tak boleh jadi negatif (clamp kepada 0 jika kuantiti diminta lebih besar
// drpd stok semasa).
adminRoute.post('/admin/ubat/:id/jual', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const kuantiti = Math.max(0, parseInt(String(form.get('kuantiti') || '0'), 10) || 0);
  await db`UPDATE stok_ubat SET kuantiti = GREATEST(kuantiti - ${kuantiti}, 0), dikemaskini_pada = now() WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/ubat');
});

adminRoute.post('/admin/ubat/:id/padam', async (c) => {
  const db = sql(c.env);
  await db`DELETE FROM stok_ubat WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/ubat');
});

adminRoute.get('/admin/supplier', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const q = (c.req.query('q') || '').trim();
  const senaraiPembekal = q
    ? await db`SELECT id, nama_syarikat, nama_kenalan, no_telefon, alamat, barang_dibekalkan, nota, token FROM supplier WHERE nama_syarikat ILIKE ${'%' + q + '%'} ORDER BY nama_syarikat ASC`
    : await db`SELECT id, nama_syarikat, nama_kenalan, no_telefon, alamat, barang_dibekalkan, nota, token FROM supplier ORDER BY nama_syarikat ASC`;

  const url = new URL(c.req.url);
  const asalUrl = `${url.protocol}//${url.host}`;
  const waSudah = await muatWaDihantar(db);

  const senarai = senaraiPembekal.map((r: any) => {
    const pautanScan = `${asalUrl}/pembekal/${r.token}`;
    return `
    <div class="row">
      <span>
        <b>${escapeHtml(r.nama_syarikat)}</b>
        ${r.nama_kenalan ? ' &middot; ' + escapeHtml(r.nama_kenalan) : ''}
        ${r.no_telefon ? ' &middot; ' + escapeHtml(r.no_telefon) : ''}
        ${r.alamat ? `<br/><span class="muted">${escapeHtml(r.alamat)}</span>` : ''}
        ${r.barang_dibekalkan ? `<br/><span class="muted">${t(lang, 'Bekalan: ')}${escapeHtml(r.barang_dibekalkan)}</span>` : ''}
        ${r.nota ? `<br/><span class="muted">${escapeHtml(r.nota)}</span>` : ''}
        <br/><span class="muted">${t(lang, 'Pautan Scan: ')}<a href="${pautanScan}" target="_blank" rel="noopener">${pautanScan}</a></span>
        ${r.no_telefon ? `<br/><a class="btn btn-secondary${kelasWa(waSudah, 'pautan-syarikat:' + r.id)}" ${atrWa('pautan-syarikat:' + r.id)} style="margin-top:6px;background:#25D366;" target="_blank" rel="noopener" href="https://wa.me/${noTelefonWa(r.no_telefon)}?text=${encodeURIComponent((lang === 'en' ? `Hi, here's a special link for ${r.nama_syarikat} to scan & send the delivery receipt for medicine/supplies to ${tetapan.nama_klinik}: ` : 'Salam, ini pautan khas untuk ' + r.nama_syarikat + ' imbas & hantar resit penghantaran ubat/bekalan ke ' + tetapan.nama_klinik + ': ') + pautanScan)}">${t(lang, '📲 Kongsi Pautan ke WhatsApp')}</a>` : ''}
      </span>
      <span>
        <form method="post" action="/admin/supplier/${r.id}/padam" style="display:inline;" onsubmit="return confirm(${JSON.stringify(t(lang, 'Padam '))} + ${JSON.stringify(r.nama_syarikat)} + '?');">
          <button type="submit">${t(lang, 'Padam')}</button>
        </form>
      </span>
    </div>
  `;
  }).join('') || `<p class="muted">${t(lang, 'Tiada pembekal didaftarkan lagi.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Tambah Pembekal')}</h2>
      <form method="post" action="/admin/supplier">
        <label>${t(lang, 'Nama Syarikat')}</label>
        <input name="nama_syarikat" required />
        <label>${t(lang, 'Nama Kenalan (pilihan)')}</label>
        <input name="nama_kenalan" />
        <label>${t(lang, 'No. Telefon (pilihan)')}</label>
        <input name="no_telefon" />
        <label>${t(lang, 'Alamat (pilihan)')}</label>
        <input name="alamat" />
        <label>${t(lang, 'Barang Dibekalkan (pilihan)')}</label>
        <input name="barang_dibekalkan" />
        <label>${t(lang, 'Nota (pilihan)')}</label>
        <input name="nota" />
        <button type="submit">${t(lang, 'Tambah Pembekal')}</button>
      </form>
    </div>
    <div class="card">
      <h2>${t(lang, 'Senarai Pembekal')}</h2>
      <form method="get" action="/admin/supplier" style="margin-bottom:12px;">
        <input name="q" placeholder="${t(lang, 'Cari nama syarikat...')}" value="${escapeHtml(q)}" />
        <button type="submit">${t(lang, 'Cari')}</button>
      </form>
      ${senarai}
    </div>
    ${waTandaSnippet()}
  `;
  return c.html(page({ title: t(lang, 'Pembekal'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/supplier', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const nama_syarikat = String(form.get('nama_syarikat') || '').trim();
  const nama_kenalan = String(form.get('nama_kenalan') || '').trim();
  const no_telefon = String(form.get('no_telefon') || '').trim();
  const alamat = String(form.get('alamat') || '').trim();
  const barang_dibekalkan = String(form.get('barang_dibekalkan') || '').trim();
  const nota = String(form.get('nota') || '').trim();
  if (!nama_syarikat) return c.redirect('/admin/supplier');
  const token = crypto.randomUUID();
  await db`INSERT INTO supplier (nama_syarikat, nama_kenalan, no_telefon, alamat, barang_dibekalkan, nota, token) VALUES (${nama_syarikat}, ${nama_kenalan}, ${no_telefon}, ${alamat}, ${barang_dibekalkan}, ${nota}, ${token})`;
  return c.redirect('/admin/supplier');
});

adminRoute.post('/admin/supplier/:id/padam', async (c) => {
  const db = sql(c.env);
  await db`DELETE FROM supplier WHERE id = ${c.req.param('id')}`;
  return c.redirect('/admin/supplier');
});

// statusPembekalanLabel: dibina ikut lang dalam setiap handler (bukan konstan
// global) supaya label ikut bahasa yang dipilih pelawat.
function statusPembekalanLabelFor(lang: 'bm' | 'en'): Record<string, string> {
  return { menunggu: t(lang, 'Menunggu Pengesahan'), disahkan: t(lang, 'Disahkan'), ditolak: t(lang, 'Ditolak') };
}

// Senarai resit/invois yang dihantar pembekal melalui portal /pembekal/:token
// — admin semak & sahkan di sini sebelum stok ubat dikemaskini secara auto.
adminRoute.get('/admin/pembekalan', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const statusPembekalanLabel = statusPembekalanLabelFor(lang);
  const db = sql(c.env);
  const fmtTarikh = (d: any) => new Date(d).toLocaleDateString('ms-MY');
  const rows = await db`
    SELECT p.id, p.jumlah_rm, p.status, p.dicipta_pada, p.items_json, s.nama_syarikat
    FROM pembekalan p
    JOIN supplier s ON s.id = p.supplier_id
    ORDER BY (p.status = 'menunggu') DESC, p.dicipta_pada DESC
    LIMIT 100
  `;
  const senarai = rows.map((r: any) => {
    let bilItem = 0;
    try { bilItem = JSON.parse(r.items_json).length; } catch (e) { bilItem = 0; }
    return `
      <div class="row">
        <span>
          <b>${escapeHtml(r.nama_syarikat)}</b> <span class="badge badge-${r.status === 'menunggu' ? 'menunggu' : r.status === 'disahkan' ? 'selesai' : 'dipanggil'}">${escapeHtml(statusPembekalanLabel[r.status] || r.status)}</span>
          <br/><span class="muted">${bilItem} item${r.jumlah_rm != null ? ` &middot; RM ${Number(r.jumlah_rm).toFixed(2)}` : ''} &middot; ${fmtTarikh(r.dicipta_pada)}</span>
        </span>
        <a class="btn btn-secondary" href="/admin/pembekalan/${r.id}">${t(lang, 'Lihat')}</a>
      </div>
    `;
  }).join('') || `<p class="muted">${t(lang, 'Tiada resit pembekal dihantar lagi.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Bekalan Ubat (Resit Pembekal)')}</h2>
      <p class="muted">${t(lang, 'Kongsi pautan khas pembekal (lihat di halaman ')}<a href="/admin/supplier">${t(lang, 'Pembekal')}</a>${t(lang, ') supaya mereka boleh imbas & hantar resit terus dari sini.')}</p>
      ${senarai}
    </div>
  `;
  return c.html(page({ title: t(lang, 'Bekalan Ubat'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.get('/admin/pembekalan/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const statusPembekalanLabel = statusPembekalanLabelFor(lang);
  const db = sql(c.env);
  const fmtTarikh = (d: any) => new Date(d).toLocaleDateString('ms-MY');
  const id = c.req.param('id');
  const rows = await db`
    SELECT p.id, p.jumlah_rm, p.status, p.dicipta_pada, p.disahkan_pada, p.items_json, p.gambar_resit, p.nota, s.nama_syarikat
    FROM pembekalan p
    JOIN supplier s ON s.id = p.supplier_id
    WHERE p.id = ${id}
  `;
  if (rows.length === 0) {
    return c.html(page({ title: t(lang, 'Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Rekod tidak dijumpai.')}</p><p class="top-link" style="text-align:center;"><a href="/admin/pembekalan">${t(lang, 'Kembali')}</a></p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const r = rows[0] as any;
  let items: any[] = [];
  try { items = JSON.parse(r.items_json); } catch (e) { items = []; }

  const gambarHtml = r.gambar_resit ? `<img src="${escapeHtml(r.gambar_resit)}" alt="Resit" style="max-width:100%;border-radius:8px;border:1px solid var(--line);margin-bottom:10px;" />` : '';

  if (r.status !== 'menunggu') {
    const senaraiBaca = items.map((it: any) => `<li>${escapeHtml(it.nama)} &middot; ${it.kuantiti} ${escapeHtml(it.unit)}${it.harga_rm != null ? ` &middot; RM ${Number(it.harga_rm).toFixed(2)}` : ''}</li>`).join('');
    const body = `
      <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
      <p class="top-link"><a href="/admin/pembekalan">${t(lang, 'Kembali')}</a></p>
      <div class="card">
        <p><b>${escapeHtml(r.nama_syarikat)}</b> &middot; <span class="badge badge-${r.status === 'disahkan' ? 'selesai' : 'dipanggil'}">${escapeHtml(statusPembekalanLabel[r.status] || r.status)}</span></p>
        ${gambarHtml}
        <ul>${senaraiBaca}</ul>
        ${r.jumlah_rm != null ? `<p><b>${t(lang, 'Jumlah: ')}RM ${Number(r.jumlah_rm).toFixed(2)}</b></p>` : ''}
        ${r.nota ? `<p class="muted">${escapeHtml(r.nota)}</p>` : ''}
      </div>
    `;
    return c.html(page({ title: t(lang, 'Bekalan Ubat'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }

  const barisItem = items.map((it: any, i: number) => `
    <div class="card" style="margin-bottom:8px;padding:14px;">
      <label>${t(lang, 'Nama Barang')}</label>
      <input name="item_nama_${i}" value="${escapeHtml(it.nama)}" required />
      <label>${t(lang, 'Kuantiti')}</label>
      <input name="item_kuantiti_${i}" type="number" min="0" value="${Number(it.kuantiti) || 0}" required />
      <label>${t(lang, 'Unit')}</label>
      <input name="item_unit_${i}" value="${escapeHtml(it.unit || 'biji')}" />
      <label>${t(lang, 'Harga Baris Ini (RM, pilihan)')}</label>
      <input name="item_harga_${i}" type="number" step="0.01" min="0" value="${it.harga_rm != null ? Number(it.harga_rm) : ''}" />
    </div>
  `).join('');

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin/pembekalan">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <p><b>${escapeHtml(r.nama_syarikat)}</b> &middot; <span class="muted">${fmtTarikh(r.dicipta_pada)}</span></p>
      ${gambarHtml}
      ${r.nota ? `<p class="muted">${t(lang, 'Nota pembekal: ')}${escapeHtml(r.nota)}</p>` : ''}
    </div>
    <form method="post" action="/admin/pembekalan/${r.id}/sahkan">
      <h2>${t(lang, 'Semak Item (betulkan jika perlu sebelum sahkan)')}</h2>
      <input type="hidden" name="bil_item" value="${items.length}" />
      ${barisItem}
      <div class="card">
        <label>${t(lang, 'Jumlah Keseluruhan Dibayar (RM)')}</label>
        <input name="jumlah_rm" type="number" step="0.01" min="0" value="${r.jumlah_rm != null ? Number(r.jumlah_rm) : ''}" />
        <p class="muted">${t(lang, 'Lepas sahkan: stok ubat akan ditambah ikut kuantiti di atas, dan jumlah ini direkod secara auto dalam Akaun Klinik (perbelanjaan — Ubat/Bekalan).')}</p>
        <div class="actions">
          <button type="submit">${t(lang, '✅ Sahkan & Rekod Stok')}</button>
        </div>
      </div>
    </form>
    <form method="post" action="/admin/pembekalan/${r.id}/tolak" onsubmit="return confirm(${JSON.stringify(t(lang, 'Tolak resit ini? Stok TIDAK akan dikemaskini.'))});">
      <button type="submit" class="btn-danger">${t(lang, 'Tolak Resit Ini')}</button>
    </form>
  `;
  return c.html(page({ title: t(lang, 'Semak Bekalan Ubat'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/pembekalan/:id/sahkan', async (c) => {
  const db = sql(c.env);
  const id = c.req.param('id');
  const rows = await db`SELECT p.id, p.status, s.nama_syarikat FROM pembekalan p JOIN supplier s ON s.id = p.supplier_id WHERE p.id = ${id}`;
  if (rows.length === 0 || (rows[0] as any).status !== 'menunggu') {
    return c.redirect('/admin/pembekalan');
  }
  const namaSyarikat = (rows[0] as any).nama_syarikat as string;
  const form = await c.req.formData();
  const bilItem = parseInt(String(form.get('bil_item') || '0'), 10) || 0;

  const itemsDisahkan: any[] = [];
  let jumlahItemFallback = 0;
  for (let i = 0; i < bilItem; i++) {
    const nama = String(form.get(`item_nama_${i}`) || '').trim();
    if (!nama) continue;
    const kuantiti = Math.max(0, parseInt(String(form.get(`item_kuantiti_${i}`) || '0'), 10) || 0);
    const unit = String(form.get(`item_unit_${i}`) || 'biji').trim() || 'biji';
    const hargaRaw = String(form.get(`item_harga_${i}`) || '').trim();
    const harga = hargaRaw ? parseFloat(hargaRaw) : null;
    itemsDisahkan.push({ nama, kuantiti, unit, harga_rm: harga });
    jumlahItemFallback += harga || 0;

    // Padan nama ubat sedia ada (case-insensitive, tepat) — tambah kuantiti;
    // jika tiada, daftar ubat baru terus dengan kuantiti ini.
    const sedia = await db`SELECT id FROM stok_ubat WHERE nama_ubat ILIKE ${nama} LIMIT 1`;
    if (sedia.length > 0) {
      await db`UPDATE stok_ubat SET kuantiti = kuantiti + ${kuantiti}, dikemaskini_pada = now() WHERE id = ${(sedia[0] as any).id}`;
    } else {
      await db`INSERT INTO stok_ubat (nama_ubat, kuantiti, unit) VALUES (${nama}, ${kuantiti}, ${unit})`;
    }
  }

  const jumlahRmRaw = String(form.get('jumlah_rm') || '').trim();
  const jumlahRm = jumlahRmRaw ? parseFloat(jumlahRmRaw) : (jumlahItemFallback || null);

  if (jumlahRm) {
    await db`INSERT INTO perbelanjaan (kategori, keterangan, jumlah_rm) VALUES ('ubat_bekalan', ${'Bekalan ubat - ' + namaSyarikat}, ${jumlahRm})`;
  }

  await db`UPDATE pembekalan SET status = 'disahkan', disahkan_pada = now(), items_json = ${JSON.stringify(itemsDisahkan)}, jumlah_rm = ${jumlahRm} WHERE id = ${id}`;
  return c.redirect(`/admin/pembekalan/${id}`);
});

adminRoute.post('/admin/pembekalan/:id/tolak', async (c) => {
  const db = sql(c.env);
  const id = c.req.param('id');
  await db`UPDATE pembekalan SET status = 'ditolak' WHERE id = ${id} AND status = 'menunggu'`;
  return c.redirect('/admin/pembekalan');
});

// Kehadiran staff — rekod masa masuk/keluar harian. Mana-mana akaun yang
// log masuk (staff atau admin utama) boleh tandakan kehadiran sesiapa sahaja,
// supaya staff boleh tanda diri sendiri atau rakan sekerja di kaunter yang sama.
adminRoute.get('/admin/kehadiran', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const akses = await dapatAkses(c);
  const pengguna = await kenaliPengguna(c, db);

  const tarikhSemasa = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const tarikhQuery = (c.req.query('tarikh') || '').trim();
  const tarikh = /^\d{4}-\d{2}-\d{2}$/.test(tarikhQuery) ? tarikhQuery : tarikhSemasa;
  const isHariIni = tarikh === tarikhSemasa;
  const bulan = bulanSah(c.req.query('bulan'), tarikhSemasa.slice(0, 7));
  const ralat = c.req.query('ralat');
  const lokasiDitetapkan = tetapan.lokasi_lat !== null && tetapan.lokasi_lng !== null;

  const staffAktif = await db`SELECT id, nama FROM admin_staff WHERE aktif = true ORDER BY nama ASC`;
  const senaraiOrang = [{ id: '', nama: NAMA_ADMIN_UTAMA, papar: t(lang, 'Admin Utama') }, ...staffAktif.map((s: any) => ({ id: String(s.id), nama: s.nama as string, papar: s.nama as string }))];
  // Rekod bulanan: admin utama dan doktor boleh lihat semua orang (atau tapis satu nama); staf biasa hanya rekod sendiri.
  const lihatSemua = akses.penuh === true;
  const namaTapis = lihatSemua ? (c.req.query('nama') || '').trim().slice(0, 100) : (pengguna?.nama || '');
  const mulaBulan = `${bulan}-01`;
  const [rekod, rekodBulan] = await Promise.all([
    db`SELECT nama_staff, masa_masuk, masa_keluar FROM kehadiran WHERE tarikh = ${tarikh}`,
    db`SELECT tarikh::text AS tarikh, nama_staff, masa_masuk, masa_keluar FROM kehadiran
       WHERE tarikh >= ${mulaBulan}::date AND tarikh < (${mulaBulan}::date + interval '1 month')::date
         AND (${namaTapis}::text = '' OR nama_staff = ${namaTapis}::text)
       ORDER BY tarikh DESC, nama_staff ASC, masa_masuk DESC LIMIT 600`,
  ]);
  const rekodMap = new Map((rekod as any[]).map((r: any) => [r.nama_staff, r]));

  const formGps = (label: 'Masuk' | 'Keluar', action: string, extraHidden: string) => `
    <form method="post" action="${action}" class="form-gps" style="display:inline;">
      ${extraHidden}
      <input type="hidden" name="lat" class="input-lat" />
      <input type="hidden" name="lng" class="input-lng" />
      <button type="button" data-label-asal="${t(lang, label)}" onclick="hantarKehadiran(this)" style="margin:0;padding:9px 18px;">${t(lang, label)}</button>
    </form>`;

  const senarai = senaraiOrang.map((o) => {
    const r: any = rekodMap.get(o.nama);
    const masuk = r?.masa_masuk || null;
    const keluar = r?.masa_keluar || null;
    let aksi: string;
    if (!masuk) {
      aksi = isHariIni
        ? (lokasiDitetapkan
            ? formGps('Masuk', `/admin/kehadiran/masuk?tarikh=${tarikh}`, `<input type="hidden" name="nama_staff" value="${escapeHtml(o.nama)}" /><input type="hidden" name="staff_id" value="${escapeHtml(o.id)}" />`)
            : `<span class="muted">${t(lang, 'Lokasi klinik belum ditetapkan')}</span>`)
        : `<span class="muted">${t(lang, 'Tiada rekod')}</span>`;
    } else if (!keluar) {
      aksi = isHariIni
        ? (lokasiDitetapkan ? formGps('Keluar', `/admin/kehadiran/keluar?tarikh=${tarikh}`, `<input type="hidden" name="nama_staff" value="${escapeHtml(o.nama)}" />`) : `<span class="badge badge-dipanggil">${t(lang, 'Sedang bertugas')}</span>`)
        : `<span class="hadir-lewat">${t(lang, 'Tiada rekod keluar')}</span>`;
    } else {
      aksi = `<span class="badge badge-selesai">&#10003; ${t(lang, 'Lengkap')}</span>`;
    }
    return `<div class="hadir-orang">
      <div class="hadir-kepala" style="margin-bottom:6px;"><b>${escapeHtml(o.papar)}</b>${aksi}</div>
      ${petakHadirHtml(lang, masuk, keluar, true)}
    </div>`;
  }).join('');

  // Pautan dengan parameter semasa dikekalkan (tarikh, bulan, nama) supaya menukar satu tidak menetapkan semula yang lain.
  const pautan = (ganti: Record<string, string>): string => {
    const q = new URLSearchParams({ tarikh, bulan, ...(lihatSemua && namaTapis ? { nama: namaTapis } : {}), ...ganti });
    if (!q.get('nama')) q.delete('nama');
    return '/admin/kehadiran?' + q.toString();
  };
  const sembunyi = (...kunci: string[]) => kunci.map((k) => {
    const nilai = k === 'tarikh' ? tarikh : k === 'bulan' ? bulan : namaTapis;
    return k === 'nama' && !lihatSemua ? '' : (nilai ? `<input type="hidden" name="${k}" value="${escapeHtml(nilai)}" />` : '');
  }).join('');

  // ---- rekod bulanan
  const baris = rekodBulan as any[];
  const banyakNama = new Set(baris.map((r) => r.nama_staff)).size > 1;
  const jumlah = new Map<string, { hari: number; minit: number }>();
  for (const r of baris) {
    const j = jumlah.get(r.nama_staff) || { hari: 0, minit: 0 };
    j.hari += 1;
    j.minit += minitBertugas(r.masa_masuk, r.masa_keluar) || 0;
    jumlah.set(r.nama_staff, j);
  }
  const namaPapar = (n: string) => (n === NAMA_ADMIN_UTAMA ? t(lang, 'Admin Utama') : n);
  const jadual = baris.length
    ? `<table class="hadir-jadual">
        <thead><tr><th>${t(lang, 'Tarikh')}</th>${banyakNama ? `<th>${t(lang, 'Nama')}</th>` : ''}<th>${t(lang, 'Masuk')}</th><th>${t(lang, 'Keluar')}</th><th>${t(lang, 'Tempoh')}</th></tr></thead>
        <tbody>${baris.map((r) => {
          const masihBuka = r.masa_masuk && !r.masa_keluar;
          const lepas = r.tarikh < tarikhSemasa;
          return `<tr>
            <td>${tarikhPendek(r.tarikh, lang)}</td>
            ${banyakNama ? `<td>${escapeHtml(namaPapar(r.nama_staff))}</td>` : ''}
            <td><b>${jam12(r.masa_masuk) || '&ndash;'}</b></td>
            <td>${r.masa_keluar ? `<b>${jam12(r.masa_keluar)}</b>` : (masihBuka && lepas ? `<span class="hadir-lewat">${t(lang, 'Tiada rekod keluar')}</span>` : '&ndash;')}</td>
            <td>${r.masa_keluar ? tempohBertugas(r.masa_masuk, r.masa_keluar) : (masihBuka && !lepas ? tempohBertugas(r.masa_masuk, null) : '&ndash;')}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
      <h3 style="margin:16px 0 4px;font-size:.95rem;">${t(lang, 'Jumlah bulan ini')}</h3>
      ${[...jumlah.entries()].map(([nama, j]) => `<div class="row"><span>${escapeHtml(namaPapar(nama))}</span><span><b>${j.hari}</b> ${t(lang, 'hari')} &middot; <b>${formatMinit(j.minit)}</b></span></div>`).join('')}
      <p class="muted" style="margin:8px 0 0;font-size:.8rem;">${t(lang, 'Jumlah jam hanya dikira bagi hari yang ada waktu Masuk dan Keluar.')}</p>`
    : `<p class="muted">${t(lang, 'Tiada rekod kehadiran bagi bulan ini.')}</p>`;

  const mesejRalat: Record<string, string> = {
    tiada_gps: t(lang, 'Gagal dapatkan lokasi GPS peranti anda. Sila benarkan akses lokasi dan cuba lagi.'),
    jauh: t(lang, 'Lokasi anda terlalu jauh dari klinik. Sila berada berhampiran klinik untuk tanda kehadiran.'),
    lokasi_belum_ditetapkan: t(lang, 'Lokasi klinik belum ditetapkan oleh admin. Tidak boleh tanda kehadiran sehingga lokasi ditetapkan.'),
  };

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    ${ralat && mesejRalat[ralat] ? `<p style="color:var(--danger);">${mesejRalat[ralat]}</p>` : ''}
    <div class="card">
      <h2 style="margin-top:0;">${t(lang, 'Kehadiran Staff')}</h2>
      <p class="muted">${lokasiDitetapkan ? `${t(lang, 'Kehadiran disahkan guna GPS — staff mesti berada dalam ')}${tetapan.radius_meter}${t(lang, 'm dari klinik.')}` : `${t(lang, 'Lokasi klinik belum ditetapkan — staff TIDAK BOLEH tanda kehadiran sehingga admin tetapkan lokasi GPS klinik di')} <a href="/admin/tetapan">${t(lang, 'Tetapan Klinik')}</a>.`}</p>
      <div class="hadir-tarikh">
        <a class="btn btn-secondary" href="${pautan({ tarikh: tambahHari(tarikh, -1) })}" aria-label="${t(lang, 'Hari sebelum')}">&lsaquo;</a>
        <form method="get" action="/admin/kehadiran">
          ${sembunyi('bulan', 'nama')}
          <input name="tarikh" type="date" value="${tarikh}" onchange="this.form.submit()" />
        </form>
        <a class="btn btn-secondary" href="${pautan({ tarikh: tambahHari(tarikh, 1) })}" aria-label="${t(lang, 'Hari berikut')}">&rsaquo;</a>
      </div>
      <p style="margin:0 0 10px;"><b>${tarikhPendek(tarikh, lang)} ${tarikh.slice(0, 4)}</b>${isHariIni ? '' : ` &nbsp;<a href="${pautan({ tarikh: tarikhSemasa })}">${t(lang, 'Hari ini')}</a>`}</p>
      ${senarai}
    </div>
    <div class="card">
      <h2 style="margin-top:0;">${t(lang, 'Rekod Bulanan')}</h2>
      <p class="muted">${t(lang, 'Tarikh, waktu masuk, waktu keluar dan tempoh bertugas.')}${lihatSemua ? '' : ` ${t(lang, 'Hanya rekod anda.')}`}</p>
      <form method="get" action="/admin/kehadiran" class="hadir-penapis">
        ${sembunyi('tarikh')}
        <input name="bulan" type="month" value="${bulan}" onchange="this.form.submit()" />
        ${lihatSemua ? `<select name="nama" onchange="this.form.submit()">
          <option value="">${t(lang, 'Semua staf')}</option>
          ${senaraiOrang.map((o) => `<option value="${escapeHtml(o.nama)}"${o.nama === namaTapis ? ' selected' : ''}>${escapeHtml(o.papar)}</option>`).join('')}
        </select>` : ''}
      </form>
      ${jadual}
    </div>
    <script>
      function hantarKehadiran(btn) {
        var form = btn.closest('form');
        if (!navigator.geolocation) { alert(${JSON.stringify(t(lang, 'Peranti ini tidak menyokong GPS. Sila guna peranti lain.'))}); return; }
        btn.disabled = true;
        btn.textContent = ${JSON.stringify(t(lang, 'Mencari lokasi...'))};
        navigator.geolocation.getCurrentPosition(function (pos) {
          form.querySelector('.input-lat').value = pos.coords.latitude;
          form.querySelector('.input-lng').value = pos.coords.longitude;
          form.submit();
        }, function () {
          btn.disabled = false;
          btn.textContent = btn.getAttribute('data-label-asal');
          window.location.href = '/admin/kehadiran?tarikh=${tarikh}&ralat=tiada_gps';
        }, { enableHighAccuracy: true, timeout: 10000 });
      }
    </script>
  `;
  return c.html(page({ title: t(lang, 'Kehadiran'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/kehadiran/masuk', async (c) => {
  const tetapan = await getTetapan(c.env);
  const db = sql(c.env);
  const tarikh = (c.req.query('tarikh') || '').trim();
  const form = await c.req.formData();
  const namaStaff = String(form.get('nama_staff') || '').trim();
  const staffIdRaw = String(form.get('staff_id') || '').trim();
  const staffId = staffIdRaw ? parseInt(staffIdRaw, 10) : null;
  const lat = parseFloat(String(form.get('lat') || ''));
  const lng = parseFloat(String(form.get('lng') || ''));
  const balikTarikh = tarikh ? '?tarikh=' + tarikh : '';

  if (tetapan.lokasi_lat === null || tetapan.lokasi_lng === null) {
    return c.redirect(`/admin/kehadiran${balikTarikh}${balikTarikh ? '&' : '?'}ralat=lokasi_belum_ditetapkan`);
  }
  if (!namaStaff || isNaN(lat) || isNaN(lng)) {
    return c.redirect(`/admin/kehadiran${balikTarikh}${balikTarikh ? '&' : '?'}ralat=tiada_gps`);
  }
  const jarak = jarakMeter(lat, lng, tetapan.lokasi_lat, tetapan.lokasi_lng);
  if (jarak > tetapan.radius_meter) {
    return c.redirect(`/admin/kehadiran${balikTarikh}${balikTarikh ? '&' : '?'}ralat=jauh`);
  }
  const baruMasuk = await db`
    INSERT INTO kehadiran (staff_id, nama_staff, tarikh, masa_masuk, masuk_lat, masuk_lng)
    VALUES (${staffId}, ${namaStaff}, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, now(), ${lat}, ${lng})
    ON CONFLICT (nama_staff, tarikh) DO NOTHING
    RETURNING id
  `;
  // Mod bilik automatik: doktor yang ditandakan masuk dapat bilik (tiada kesan bagi staf biasa).
  if (baruMasuk.length && staffId !== null && Number.isInteger(staffId)) await bilikAutoSelepasMasuk(db, staffId);
  return c.redirect(`/admin/kehadiran${balikTarikh}`);
});

adminRoute.post('/admin/kehadiran/keluar', async (c) => {
  const tetapan = await getTetapan(c.env);
  const db = sql(c.env);
  const tarikh = (c.req.query('tarikh') || '').trim();
  const form = await c.req.formData();
  const namaStaff = String(form.get('nama_staff') || '').trim();
  const lat = parseFloat(String(form.get('lat') || ''));
  const lng = parseFloat(String(form.get('lng') || ''));
  const balikTarikh = tarikh ? '?tarikh=' + tarikh : '';

  if (tetapan.lokasi_lat === null || tetapan.lokasi_lng === null) {
    return c.redirect(`/admin/kehadiran${balikTarikh}${balikTarikh ? '&' : '?'}ralat=lokasi_belum_ditetapkan`);
  }
  if (!namaStaff || isNaN(lat) || isNaN(lng)) {
    return c.redirect(`/admin/kehadiran${balikTarikh}${balikTarikh ? '&' : '?'}ralat=tiada_gps`);
  }
  const jarak = jarakMeter(lat, lng, tetapan.lokasi_lat, tetapan.lokasi_lng);
  if (jarak > tetapan.radius_meter) {
    return c.redirect(`/admin/kehadiran${balikTarikh}${balikTarikh ? '&' : '?'}ralat=jauh`);
  }
  const baruKeluar = await db`
    UPDATE kehadiran SET masa_keluar = now(), keluar_lat = ${lat}, keluar_lng = ${lng}
    WHERE nama_staff = ${namaStaff} AND tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AND masa_keluar IS NULL
    RETURNING staff_id
  `;
  // Mod bilik automatik: doktor yang ditandakan keluar → bilik dikosongkan.
  if (baruKeluar.length) {
    const sid = (baruKeluar[0] as any).staff_id;
    if (sid !== null && sid !== undefined && Number.isInteger(Number(sid))) await bilikAutoSelepasKeluar(db, Number(sid));
  }
  return c.redirect(`/admin/kehadiran${balikTarikh}`);
});

// ===================== KEHADIRAN SAYA (satu butang) =====================
// Staf yang sedang log masuk tanda kehadiran dirinya sendiri tanpa memilih
// nama daripada senarai: lokasi dicari sebaik halaman dibuka, kemudian satu
// ketukan sahaja. Pelayan menentukan tindakan (masuk/keluar) dan menyemak jarak
// sekali lagi — semakan di pelayar hanyalah untuk maklum balas pantas.
type PenggunaSemasa = { staffId: number | null; nama: string };

async function kenaliPengguna(c: any, db: any): Promise<PenggunaSemasa | null> {
  const token = getCookie(c, 'admin_sesi');
  if (!token) return null;
  const r = await db`SELECT s.staff_id, st.nama FROM admin_sesi s LEFT JOIN admin_staff st ON st.id = s.staff_id WHERE s.token = ${token} AND s.dicipta_pada > now() - interval '30 days'`;
  if (!r.length) return null;
  const staffId = (r[0] as any).staff_id === null || (r[0] as any).staff_id === undefined ? null : Number((r[0] as any).staff_id);
  return { staffId, nama: staffId === null ? NAMA_ADMIN_UTAMA : String((r[0] as any).nama || '') };
}

// Bilik tertinggi yang doktor boleh pilih sendiri. Mod automatik: satu lebih tinggi daripada bilangan
// semasa (sekurang-kurangnya 2) supaya doktor kedua boleh buka bilik baharu; mod tangan: bilangan semasa.
function maksPilihanBilik(tetapan: any, auto: boolean): number {
  const n = bilikN(tetapan);
  return auto ? Math.min(BILIK_MAKS, Math.max(n + 1, 2)) : n;
}

type RekodSaya = { masa_masuk: any; masa_keluar: any; pemilik?: boolean } | null | undefined;
const tindakanSeterusnya = (r: RekodSaya): 'masuk' | 'keluar' | null => (!r || !r.masa_masuk ? 'masuk' : (!r.masa_keluar ? 'keluar' : null));

// Tiga petak: Masuk, Keluar, Tempoh bertugas. Waktu 12 jam dengan AM/PM (5:33 PM) supaya tidak keliru.
function petakHadirHtml(lang: Lang, masuk: any, keluar: any, kecil = false): string {
  const kosong = '<b class="hadir-masa hadir-kosong">&ndash;</b>';
  const tempoh = masuk ? tempohBertugas(masuk, keluar) : '';
  return `<div class="hadir-petak${kecil ? ' hadir-petak-kecil' : ''}">
      <div><span class="hadir-label">${t(lang, 'Masuk')}</span>${masuk ? `<b class="hadir-masa">${jam12Html(masuk)}</b>` : kosong}</div>
      <div><span class="hadir-label">${t(lang, 'Keluar')}</span>${keluar ? `<b class="hadir-masa">${jam12Html(keluar)}</b>` : kosong}</div>
      <div><span class="hadir-label">${t(lang, 'Tempoh')}</span>${tempoh ? `<b class="hadir-masa hadir-masa-kecil">${tempoh}</b>` : kosong}</div>
    </div>`;
}

// Kad di papan pemuka: tarikh, waktu Masuk, waktu Keluar, tempoh, dan satu butang menuju halaman "Kehadiran Saya".
function kadKehadiranSayaHtml(lang: Lang, r: RekodSaya, lokasiDitetapkan: boolean, pemilik: boolean): string {
  const tindakan = tindakanSeterusnya(r);
  const lencana = tindakan === 'masuk'
    ? `<span class="badge badge-menunggu">${t(lang, 'Belum masuk hari ini')}</span>`
    : tindakan === 'keluar'
      ? `<span class="badge badge-dipanggil">${t(lang, 'Sedang bertugas')}</span>`
      : `<span class="badge badge-selesai">&#10003; ${t(lang, 'Selesai hari ini')}</span>`;
  // Lokasi klinik belum ditetapkan: admin utama dapat butang terus ke halaman tetapkan lokasi;
  // staf diminta hubungi admin utama (hanya admin utama boleh tetapkan).
  const butang = !lokasiDitetapkan
    ? (pemilik
      ? `<a class="btn hadir-btn" href="/admin/kehadiran/lokasi">${t(lang, 'Tetapkan Lokasi Klinik')}</a>`
      : `<p class="muted" style="font-size:.8rem;margin:10px 0 0;">${t(lang, 'Lokasi klinik belum ditetapkan. Minta admin utama tetapkan.')}</p>`)
    : tindakan
      ? `<a class="btn hadir-btn" href="/admin/kehadiran/saya">${tindakan === 'masuk' ? t(lang, 'Tanda Masuk') : t(lang, 'Tanda Keluar')}</a>`
      : '';
  return `
    <div class="card" id="kehadiran-saya" style="border-left:4px solid var(--brand);">
      <div class="hadir-kepala"><b>${t(lang, 'Kehadiran Saya')}</b>${lencana}</div>
      <div class="muted" style="margin-bottom:8px;">${tarikhMalaysiaPenuh()}</div>
      ${petakHadirHtml(lang, r?.masa_masuk, r?.masa_keluar)}
      ${butang}
      ${!lokasiDitetapkan && pemilik ? `<p class="muted" style="font-size:.8rem;margin:10px 0 0;">${t(lang, 'Lokasi klinik belum ditetapkan — tetapkan sekali sahaja semasa berada di klinik.')}</p>` : ''}
    </div>`;
}

// Status doktor untuk pesakit (notis "doktor belum sampai" pada borang dan tiket). Berasingan daripada
// kehadiran staf supaya tidak keliru. pautan=false pada halaman tetapannya sendiri.
function kadStatusDoktorHtml(lang: Lang, tetapan: any, pautan = true): string {
  const hadir = tetapan.doktor_hadir === true;
  const sejak = !hadir && tetapan.doktor_tiada_sejak ? jam12(tetapan.doktor_tiada_sejak) : '';
  const jangka = !hadir && tetapan.doktor_dijangka_tiba ? jam12(tetapan.doktor_dijangka_tiba) : '';
  const lewat = !hadir && !!tetapan.doktor_dijangka_tiba && new Date(tetapan.doktor_dijangka_tiba).getTime() < Date.now();
  const masa = [sejak ? `<span class="muted">${t(lang, 'Sejak')}</span> <b>${sejak}</b>` : '', jangka ? `<span class="muted">${t(lang, 'Dijangka tiba')}</span> <b>${jangka}</b>` : ''].filter(Boolean).join(' &nbsp;&middot;&nbsp; ');
  return `
    <div class="card" style="border-left:4px solid ${hadir ? 'var(--teal)' : 'var(--gold)'};">
      <div class="hadir-kepala"><b>${t(lang, 'Status Doktor')}</b><span class="badge ${hadir ? 'badge-dipanggil' : 'badge-menunggu'}">${hadir ? t(lang, 'Doktor Sudah Sampai') : t(lang, 'Doktor Belum Sampai')}</span></div>
      ${masa ? `<p style="margin:0 0 4px;">${masa}</p>` : ''}
      ${lewat ? `<p class="hadir-lewat">${t(lang, 'Jangkaan tiba sudah lepas. Kemaskini jangkaan atau tandakan doktor sudah sampai.')}</p>` : ''}
      <p class="muted" style="margin:4px 0 0;">${t(lang, 'Pesakit nampak notis di tiket jika doktor belum sampai.')}</p>
      ${hadir ? '' : `<form method="post" action="/admin/doktor-hadir/hadir"><button type="submit" class="btn hadir-btn">${t(lang, 'Tandakan Doktor Sudah Sampai')}</button></form>`}
      ${pautan ? `<p style="margin:12px 0 0;"><a href="/admin/doktor-hadir">${hadir ? t(lang, 'Doktor lewat hari ini? Tandakan belum sampai') : t(lang, 'Tukar jangkaan masa tiba')} &rsaquo;</a></p>` : ''}
    </div>`;
}

const MESEJ_LOKASI_DISEKAT = (lang: Lang) => t(lang, 'Akses lokasi disekat untuk pelayar ini. Buka Tetapan telefon → Aplikasi → pelayar anda (Chrome) → Kebenaran → Lokasi → Benarkan, kemudian cuba lagi.');
const MESEJ_LOKASI_MATI = (lang: Lang) => t(lang, 'Telefon tidak dapat kesan lokasi. Hidupkan "Lokasi" di panel pantas (tarik skrin dari atas), kemudian cuba lagi.');

// Tetapkan lokasi klinik satu ketukan (admin utama sahaja): berdiri di klinik, tekan butang, GPS telefon disimpan.
adminRoute.use('/admin/kehadiran/lokasi', requireOwner);

adminRoute.get('/admin/kehadiran/lokasi', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const ada = tetapan.lokasi_lat !== null && tetapan.lokasi_lng !== null;
  const ralat = c.req.query('ralat') === 'tiada_gps' ? t(lang, 'Gagal dapatkan lokasi GPS peranti anda. Sila benarkan akses lokasi dan cuba lagi.') : '';
  const T = {
    cari: t(lang, 'Mencari lokasi anda...'),
    simpan: t(lang, 'Menyimpan...'),
    kurang1: t(lang, 'GPS kurang tepat (± '),
    kurang2: t(lang, ' m). Pergi ke tempat terbuka atau dekat tingkap, kemudian cuba lagi.'),
    semula: t(lang, 'Cuba lagi'),
    gagal: t(lang, 'Gagal dapatkan lokasi GPS peranti anda. Sila benarkan akses lokasi dan cuba lagi.'),
    disekat: MESEJ_LOKASI_DISEKAT(lang),
    takHidup: MESEJ_LOKASI_MATI(lang),
    tiadaGps: t(lang, 'Peranti ini tidak menyokong GPS. Sila guna peranti lain.'),
  };
  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin/kehadiran/saya">${t(lang, 'Kembali')}</a></p>
    ${ralat ? `<p style="color:var(--danger);font-weight:700;">${ralat}</p>` : ''}
    <div class="card" style="text-align:center;">
      <h2 style="margin-top:0;">${t(lang, 'Tetapkan Lokasi Klinik')}</h2>
      <p>${t(lang, 'Berdiri di dalam klinik, kemudian tekan butang di bawah. Telefon akan simpan lokasi ini sebagai lokasi klinik.')}</p>
      <p class="muted">${t(lang, 'Staf mesti berada dalam ')}${Number(tetapan.radius_meter)}${t(lang, ' m dari lokasi ini untuk tanda kehadiran.')}</p>
      ${ada ? `<p class="muted">${t(lang, 'Lokasi sedia ada akan diganti.')}</p>` : ''}
      <p id="gps-status" class="muted" style="min-height:2.6em;"></p>
      <form id="borang-lokasi" method="post" action="/admin/kehadiran/lokasi">
        <input type="hidden" name="lat" id="in-lat" />
        <input type="hidden" name="lng" id="in-lng" />
        <button id="btn-lokasi" type="button" style="width:100%;padding:26px 12px;font-size:1.3rem;">${t(lang, '📍 Saya di klinik sekarang — Tetapkan Lokasi')}</button>
      </form>
    </div>
    <script>
      (function () {
        var S = document.getElementById('gps-status'), B = document.getElementById('btn-lokasi');
        var T = ${JSON.stringify(T)};
        var menghantar = false;
        B.addEventListener('click', function () {
          if (menghantar) return;
          if (!navigator.geolocation) { S.textContent = T.tiadaGps; S.style.color = 'var(--danger)'; return; }
          B.disabled = true; S.style.color = ''; S.textContent = T.cari;
          navigator.geolocation.getCurrentPosition(function (p) {
            var a = Math.round(p.coords.accuracy || 0);
            if (a > 150) { S.textContent = T.kurang1 + a + T.kurang2; S.style.color = 'var(--danger)'; B.disabled = false; return; }
            menghantar = true; S.textContent = T.simpan; B.textContent = T.simpan;
            document.getElementById('in-lat').value = p.coords.latitude;
            document.getElementById('in-lng').value = p.coords.longitude;
            document.getElementById('borang-lokasi').submit();
          }, function (e) {
            var k = e && e.code;
            S.textContent = k === 1 ? T.disekat : (k === 2 ? T.takHidup : T.gagal);
            S.style.color = 'var(--danger)'; B.disabled = false;
          }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
        });
      })();
    </script>
  `;
  return c.html(page({ title: t(lang, 'Tetapkan Lokasi Klinik'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/kehadiran/lokasi', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const lat = parseFloat(String(form.get('lat') || ''));
  const lng = parseFloat(String(form.get('lng') || ''));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
    return c.redirect('/admin/kehadiran/lokasi?ralat=tiada_gps', 303);
  }
  const latBulat = Math.round(lat * 1e6) / 1e6;
  const lngBulat = Math.round(lng * 1e6) / 1e6;
  await db`UPDATE tetapan_klinik SET lokasi_lat = ${latBulat}, lokasi_lng = ${lngBulat} WHERE id = 1`;
  return c.redirect('/admin/kehadiran/saya?ok=lokasi', 303);
});

adminRoute.get('/admin/kehadiran/saya', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const pengguna = await kenaliPengguna(c, db);
  if (!pengguna) return c.redirect('/admin/login');
  const lokasiDitetapkan = tetapan.lokasi_lat !== null && tetapan.lokasi_lng !== null;
  const rekod = ((await db`SELECT masa_masuk, masa_keluar FROM kehadiran WHERE nama_staff = ${pengguna.nama} AND tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date`)[0]) as RekodSaya;
  const tindakan = tindakanSeterusnya(rekod);

  const ok = c.req.query('ok');
  const ralat = c.req.query('ralat') || '';
  const m = /^\d{1,7}$/.test(c.req.query('m') || '') ? c.req.query('m') : '';
  const bq = /^[1-9]$/.test(c.req.query('b') || '') ? parseInt(c.req.query('b') as string, 10) : 0;
  const mesejRalat: Record<string, string> = {
    tiada_gps: t(lang, 'Gagal dapatkan lokasi GPS peranti anda. Sila benarkan akses lokasi dan cuba lagi.'),
    jauh: m
      ? `${t(lang, 'Anda kira-kira ')}${m}${t(lang, ' m dari klinik (had ')}${tetapan.radius_meter}${t(lang, ' m). Sila berada berhampiran klinik untuk tanda kehadiran.')}`
      : t(lang, 'Lokasi anda terlalu jauh dari klinik. Sila berada berhampiran klinik untuk tanda kehadiran.'),
    lokasi_belum_ditetapkan: t(lang, 'Lokasi klinik belum ditetapkan oleh admin. Tidak boleh tanda kehadiran sehingga lokasi ditetapkan.'),
    bilik_diambil: bq ? `${labelBilik(lang, bq)} ${t(lang, 'sudah digunakan doktor lain. Pilih bilik lain.')}` : t(lang, 'Bilik itu sudah digunakan doktor lain. Pilih bilik lain.'),
    bilik_tidak_sah: t(lang, 'Bilik tidak sah. Sila pilih semula.'),
  };
  const notis = ok === 'masuk'
    ? `✅ ${t(lang, 'Masuk direkodkan.')}${bq ? ` ${t(lang, 'Anda di')} ${labelBilik(lang, bq)}.` : ''}`
    : ok === 'keluar' ? `✅ ${t(lang, 'Keluar direkodkan.')}`
    : ok === 'bilik' && bq ? `✅ ${t(lang, 'Bilik disimpan:')} ${labelBilik(lang, bq)}.`
    : ok === 'lokasi' ? `✅ ${t(lang, 'Lokasi klinik disimpan. Staf boleh tanda kehadiran sekarang.')}` : '';

  // Kad "Bilik Saya Hari Ini": hanya untuk doktor (akaun dipautkan) yang sedang bertugas (sudah masuk, belum keluar).
  let kadBilikDoktor = '';
  if (pengguna.staffId !== null && tindakan === 'keluar') {
    const infoDok = await infoDoktorStaf(db, pengguna.staffId);
    const maksBilik = maksPilihanBilik(tetapan, infoDok.auto);
    if (infoDok.doktorId && (infoDok.auto || maksBilik >= 2)) {
      const diambil = await db`SELECT b.bilik, b.doktor_id, d.nama FROM bilik_doktor b JOIN doktor d ON d.id = b.doktor_id WHERE b.tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date`;
      const biliknya = (diambil as any[]).find((r: any) => Number(r.doktor_id) === infoDok.doktorId);
      const bilikSaya = biliknya ? Number(biliknya.bilik) : null;
      const pilihan = Array.from({ length: maksBilik }, (_, i) => {
        const b = i + 1;
        const pemilik = (diambil as any[]).find((r: any) => Number(r.bilik) === b);
        if (pemilik && Number(pemilik.doktor_id) !== infoDok.doktorId) return `<option value="${b}" disabled>${labelBilik(lang, b)} — ${escapeHtml(String(pemilik.nama))}</option>`;
        return `<option value="${b}"${bilikSaya === b ? ' selected' : ''}>${labelBilik(lang, b)}${bilikSaya === b ? ` (${t(lang, 'bilik anda')})` : ''}</option>`;
      }).join('');
      kadBilikDoktor = `
    <div class="card" id="bilik-saya" style="text-align:center;border-left:4px solid var(--teal);">
      <h2 style="margin-top:0;">${t(lang, 'Bilik Saya Hari Ini')}</h2>
      <p style="font-size:1.4rem;font-weight:800;margin:4px 0 10px;">${bilikSaya ? labelBilik(lang, bilikSaya) : `<span class="muted" style="font-size:1rem;font-weight:600;">${t(lang, 'Belum ada bilik')}</span>`}</p>
      <form method="post" action="/admin/kehadiran/bilik-saya" style="display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;">
        <select name="bilik" style="margin:0;min-width:150px;">${pilihan}</select>
        <button type="submit" style="margin:0;">${t(lang, 'Tukar Bilik')}</button>
      </form>
      <p class="muted" style="font-size:.8rem;margin:10px 0 0;">${infoDok.auto ? t(lang, 'Bilik diberi automatik bila anda Tanda Masuk dan dikosongkan bila Tanda Keluar. Anda boleh tukar ke bilik lain yang kosong.') : t(lang, 'Pilih bilik anda hari ini. Bilik yang sudah diambil doktor lain tidak boleh dipilih.')}</p>
    </div>`;
    }
  }

  const status = tindakan === 'masuk'
    ? `<span class="badge badge-menunggu">${t(lang, 'Belum masuk hari ini')}</span>`
    : tindakan === 'keluar'
      ? `<span class="badge badge-dipanggil">${t(lang, 'Sedang bertugas')}</span>`
      : `<span class="badge badge-selesai">&#10003; ${t(lang, 'Selesai hari ini')}</span>`;

  const butangUtama = !lokasiDitetapkan
    ? `<p style="color:var(--danger);font-weight:700;">${pengguna.staffId === null ? t(lang, 'Lokasi klinik belum ditetapkan — tetapkan sekali sahaja semasa berada di klinik.') : mesejRalat.lokasi_belum_ditetapkan}</p>`
      + (pengguna.staffId === null ? `<a class="btn" href="/admin/kehadiran/lokasi" style="display:block;width:100%;box-sizing:border-box;padding:22px 12px;font-size:1.3rem;">${t(lang, 'Tetapkan Lokasi Klinik')}</a>` : '')
    : tindakan === null
      ? `<p style="color:var(--brand);font-weight:700;font-size:1.1rem;">&#10003; ${t(lang, 'Kehadiran hari ini lengkap. Terima kasih!')}</p>`
      : `<p id="gps-status" class="muted" style="min-height:2.6em;">${t(lang, 'Mencari lokasi anda...')}</p>
        <form id="borang-hadir" method="post" action="/admin/kehadiran/saya">
          <input type="hidden" name="tindakan" value="${tindakan}" />
          <input type="hidden" name="lat" id="in-lat" />
          <input type="hidden" name="lng" id="in-lng" />
          <button id="btn-hadir" type="button" disabled style="width:100%;padding:26px 12px;font-size:1.5rem;margin-top:4px;">${tindakan === 'masuk' ? t(lang, 'Tanda Masuk') : t(lang, 'Tanda Keluar')}</button>
        </form>
        <button id="btn-semula" type="button" class="btn-secondary" style="display:none;width:100%;">${t(lang, 'Cari lokasi semula')}</button>`;

  const skrip = lokasiDitetapkan && tindakan !== null ? `
    <script>
      (function () {
        var KLAT = ${Number(tetapan.lokasi_lat)}, KLNG = ${Number(tetapan.lokasi_lng)}, HAD = ${Number(tetapan.radius_meter)};
        var S = document.getElementById('gps-status'), B = document.getElementById('btn-hadir'), R = document.getElementById('btn-semula');
        var posisi = null, waktu = 0, menghantar = false;
        var T = ${JSON.stringify({
          cari: t(lang, 'Mencari lokasi anda...'),
          sedia: t(lang, 'Lokasi disahkan — tekan butang di bawah.'),
          dekat: t(lang, ' m dari klinik'),
          jauh1: t(lang, 'Anda kira-kira '),
          jauh2: t(lang, ' m dari klinik (had '),
          jauh3: t(lang, ' m). Sila dekati klinik kemudian tekan "Cari lokasi semula".'),
          gagal: t(lang, 'Gagal dapatkan lokasi GPS peranti anda. Sila benarkan akses lokasi dan cuba lagi.'),
          tiadaGps: t(lang, 'Peranti ini tidak menyokong GPS. Sila guna peranti lain.'),
          hantar: t(lang, 'Menghantar...'),
        })};
        function jarak(a, b, c, d) {
          var r = 6371000, k = Math.PI / 180, x = (c - a) * k, y = (d - b) * k;
          var h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * k) * Math.cos(c * k) * Math.sin(y / 2) * Math.sin(y / 2);
          return r * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
        }
        function hantar() {
          menghantar = true; B.disabled = true; B.textContent = T.hantar;
          document.getElementById('in-lat').value = posisi.latitude;
          document.getElementById('in-lng').value = posisi.longitude;
          document.getElementById('borang-hadir').submit();
        }
        function cari(terusHantar) {
          if (!navigator.geolocation) { S.textContent = T.tiadaGps; return; }
          B.disabled = true; R.style.display = 'none'; S.textContent = T.cari;
          navigator.geolocation.getCurrentPosition(function (p) {
            posisi = p.coords; waktu = Date.now();
            var m = Math.round(jarak(posisi.latitude, posisi.longitude, KLAT, KLNG));
            if (m > HAD) { S.textContent = T.jauh1 + m + T.jauh2 + HAD + T.jauh3; S.style.color = 'var(--danger)'; R.style.display = 'block'; return; }
            S.style.color = ''; S.textContent = '\\u2705 ' + T.sedia + ' (' + m + T.dekat + ')';
            B.disabled = false;
            if (terusHantar) hantar();
          }, function () { S.textContent = T.gagal; S.style.color = 'var(--danger)'; R.style.display = 'block'; },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 });
        }
        B.addEventListener('click', function () {
          if (menghantar) return;
          // Lokasi lama (halaman dibiar terbuka) — dapatkan semula sebelum hantar.
          if (!posisi || Date.now() - waktu > 90000) { cari(true); return; }
          hantar();
        });
        R.addEventListener('click', function () { cari(false); });
        cari(false);
      })();
    </script>` : '';

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    ${notis ? `<div class="info-strip" style="color:var(--brand);font-weight:700;">${notis}</div>` : ''}
    ${ralat && mesejRalat[ralat] ? `<p style="color:var(--danger);font-weight:700;">${mesejRalat[ralat]}</p>` : ''}
    <div class="card" style="text-align:center;">
      <h2 style="margin-top:0;">${t(lang, 'Kehadiran Saya')}</h2>
      <p style="font-size:1.15rem;margin:4px 0;"><b>${escapeHtml(pengguna.staffId === null ? t(lang, 'Admin Utama') : pengguna.nama)}</b></p>
      <p class="muted" style="margin:0 0 8px;">${tarikhMalaysiaPenuh()}</p>
      <p style="margin:0 0 10px;">${status}</p>
      ${petakHadirHtml(lang, rekod?.masa_masuk, rekod?.masa_keluar)}
      ${butangUtama}
    </div>
    ${kadBilikDoktor}
    <p class="muted" style="text-align:center;font-size:.85rem;">${t(lang, 'Tip: tambah halaman ini ke skrin utama telefon (menu pelayar → Tambah ke skrin utama) supaya satu ketukan terus ke sini.')}</p>
    <p class="top-link" style="text-align:center;"><a href="/admin/kehadiran">${t(lang, 'Tanda kehadiran rakan sekerja / lihat senarai')}</a></p>
    ${pengguna.staffId === null && lokasiDitetapkan ? `<p class="top-link" style="text-align:center;font-size:.85rem;"><a href="/admin/kehadiran/lokasi">${t(lang, 'Tetapkan semula lokasi klinik')}</a></p>` : ''}
    ${skrip}
  `;
  return c.html(page({ title: t(lang, 'Kehadiran Saya'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/kehadiran/saya', async (c) => {
  const tetapan = await getTetapan(c.env);
  const db = sql(c.env);
  const pengguna = await kenaliPengguna(c, db);
  if (!pengguna) return c.redirect('/admin/login');
  const form = await c.req.formData();
  const tindakan = String(form.get('tindakan') || '');
  const lat = parseFloat(String(form.get('lat') || ''));
  const lng = parseFloat(String(form.get('lng') || ''));
  const balik = (q: string) => c.redirect(`/admin/kehadiran/saya${q}`, 303);

  if (tetapan.lokasi_lat === null || tetapan.lokasi_lng === null) return balik('?ralat=lokasi_belum_ditetapkan');
  if ((tindakan !== 'masuk' && tindakan !== 'keluar') || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return balik('?ralat=tiada_gps');
  const jarak = jarakMeter(lat, lng, tetapan.lokasi_lat, tetapan.lokasi_lng);
  if (jarak > tetapan.radius_meter) return balik(`?ralat=jauh&m=${Math.round(jarak)}`);

  if (tindakan === 'masuk') {
    const baru = await db`
      INSERT INTO kehadiran (staff_id, nama_staff, tarikh, masa_masuk, masuk_lat, masuk_lng)
      VALUES (${pengguna.staffId}, ${pengguna.nama}, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, now(), ${lat}, ${lng})
      ON CONFLICT (nama_staff, tarikh) DO NOTHING RETURNING id`;
    if (!baru.length) return balik('');
    // Mod bilik automatik: doktor dapat bilik kosong terendah; skrin seterusnya memaklumkan biliknya.
    const bilikBaru = await bilikAutoSelepasMasuk(db, pengguna.staffId);
    return balik(`?ok=masuk${bilikBaru ? `&b=${bilikBaru}` : ''}`);
  }
  // Keluar: hanya jika sudah masuk, belum keluar, dan bukan ketukan berganda (< 1 minit selepas masuk).
  const kemas = await db`
    UPDATE kehadiran SET masa_keluar = now(), keluar_lat = ${lat}, keluar_lng = ${lng}
    WHERE nama_staff = ${pengguna.nama} AND tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
      AND masa_keluar IS NULL AND masa_masuk < now() - interval '1 minute'
    RETURNING id`;
  // Mod bilik automatik: bilik doktor dikosongkan dan bilangan bilik klinik dikira semula.
  if (kemas.length) await bilikAutoSelepasKeluar(db, pengguna.staffId);
  return balik(kemas.length ? '?ok=keluar' : '');
});

// Doktor (akaun staf yang dipautkan kepada doktor) pilih/tukar biliknya sendiri selepas Tanda Masuk.
// Bilik yang sudah diambil doktor lain ditolak (bilik lama kekal). Mod automatik: boleh pilih satu
// bilik lebih tinggi daripada bilangan semasa (bilangan bilik klinik naik mengikutnya).
adminRoute.post('/admin/kehadiran/bilik-saya', async (c) => {
  const db = sql(c.env);
  const pengguna = await kenaliPengguna(c, db);
  if (!pengguna) return c.redirect('/admin/login');
  const balik = (q: string) => c.redirect(`/admin/kehadiran/saya${q}`, 303);
  const info = await infoDoktorStaf(db, pengguna.staffId);
  if (!info.doktorId) return balik('');
  const hadir = await db`SELECT 1 FROM kehadiran WHERE nama_staff = ${pengguna.nama} AND tarikh = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date AND masa_masuk IS NOT NULL AND masa_keluar IS NULL`;
  if (!hadir.length) return balik('');
  const tetapan = await getTetapan(c.env);
  const form = await c.req.formData();
  const b = bacaBilik(form.get('bilik'), maksPilihanBilik(tetapan, info.auto));
  if (b === null) return balik('?ralat=bilik_tidak_sah');
  const berjaya = await pilihBilikSendiri(db, info.doktorId, b);
  if (info.auto) { try { await kiraBilikAuto(db); } catch { /* terbaik-usaha */ } }
  return balik(berjaya ? `?ok=bilik&b=${b}` : `?ralat=bilik_diambil&b=${b}`);
});

adminRoute.get('/admin/rekod', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const q = (c.req.query('q') || '').trim();
  const senaraiRekod = q
    ? await db`
        SELECT r.giliran_id, r.diagnosis, r.rawatan, r.dikemaskini_pada, g.no_giliran, g.nama, g.dicipta_pada
        FROM rekod_perubatan r
        JOIN pesakit_giliran g ON g.id = r.giliran_id
        WHERE g.nama ILIKE ${'%' + q + '%'}
        ORDER BY r.dikemaskini_pada DESC
        LIMIT 100
      `
    : await db`
        SELECT r.giliran_id, r.diagnosis, r.rawatan, r.dikemaskini_pada, g.no_giliran, g.nama, g.dicipta_pada
        FROM rekod_perubatan r
        JOIN pesakit_giliran g ON g.id = r.giliran_id
        ORDER BY r.dikemaskini_pada DESC
        LIMIT 100
      `;

  const senarai = senaraiRekod.map((r: any) => `
    <div class="row">
      <span>
        <a href="/admin/rekod/${r.giliran_id}" style="text-decoration:none;"><b>${escapeHtml(r.nama)}</b></a> — #${r.no_giliran} (${new Date(r.dicipta_pada).toLocaleDateString('ms-MY')})
        ${r.diagnosis ? `<br/><span class="muted">${t(lang, 'Diagnosis: ')}${escapeHtml(r.diagnosis)}</span>` : ''}
        ${r.rawatan ? `<br/><span class="muted">${t(lang, 'Rawatan: ')}${escapeHtml(r.rawatan)}</span>` : ''}
      </span>
    </div>
  `).join('') || `<p class="muted">${t(lang, 'Tiada rekod perubatan lagi.')}</p>`;

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Rekod Perubatan')}</h2>
      <p class="muted">${t(lang, 'Untuk menambah rekod bagi lawatan hari ini, gunakan butang "Rekod Perubatan" di kad "Sedang Dilayan" atau di Senarai Pelanggan.')}</p>
      <form method="get" action="/admin/rekod" style="margin-bottom:12px;">
        <input name="q" placeholder="${t(lang, 'Cari nama pesakit...')}" value="${escapeHtml(q)}" />
        <button type="submit">${t(lang, 'Cari')}</button>
      </form>
      ${senarai}
    </div>
  `;
  return c.html(page({ title: t(lang, 'Rekod Perubatan'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.get('/admin/rekod/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const id = c.req.param('id');
  const giliranRows = await db`SELECT id, no_giliran, nama, no_kp, dicipta_pada FROM pesakit_giliran WHERE id = ${id}`;
  if (giliranRows.length === 0) {
    return c.html(page({ title: t(lang, 'Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p>${t(lang, 'Rekod lawatan tidak dijumpai.')}</p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const g = giliranRows[0] as any;
  const rekodRows = await db`SELECT diagnosis, rawatan, catatan FROM rekod_perubatan WHERE giliran_id = ${id}`;
  const rekod = (rekodRows[0] as any) || { diagnosis: '', rawatan: '', catatan: '' };
  const tarikhSusulan = await muatTarikhSusulan(db, id);

  const body = `
    <h1>${escapeHtml(tetapan.nama_klinik)}</h1>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali ke Admin')}</a></p>
    <div class="card">
      <h2>${t(lang, 'Rekod Perubatan')}</h2>
      <p class="muted">${t(lang, 'Pesakit: ')}<b>${escapeHtml(g.nama)}</b>${g.no_kp ? ' &middot; ' + escapeHtml(g.no_kp) : ''}</p>
      <p class="muted">${t(lang, 'Lawatan: #')}${g.no_giliran} — ${new Date(g.dicipta_pada).toLocaleDateString('ms-MY')}</p>
      <form method="post" action="/admin/rekod/${id}">
        <label>${t(lang, 'Diagnosis')}</label>
        <textarea name="diagnosis" rows="2">${escapeHtml(rekod.diagnosis || '')}</textarea>
        <label>${t(lang, 'Rawatan')}</label>
        <textarea name="rawatan" rows="2">${escapeHtml(rekod.rawatan || '')}</textarea>
        <label>${t(lang, 'Catatan (pilihan)')}</label>
        <textarea name="catatan" rows="2">${escapeHtml(rekod.catatan || '')}</textarea>
        <label>${t(lang, 'Tarikh susulan (pilihan)')}</label>
        <input type="hidden" name="susulan_hadir" value="1" />
        <input type="date" name="tarikh_susulan" value="${escapeHtml(tarikhSusulan || '')}" />
        <p class="muted" style="margin:4px 0 0;">${t(lang, 'Pesakit akan muncul dalam senarai Susulan Pesakit supaya staf boleh hantar peringatan WhatsApp.')}</p>
        <button type="submit">${t(lang, 'Simpan Rekod')}</button>
      </form>
    </div>
  `;
  return c.html(page({ title: t(lang, 'Rekod Perubatan'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/rekod/:id', async (c) => {
  const db = sql(c.env);
  const id = c.req.param('id');
  const form = await c.req.formData();
  const diagnosis = String(form.get('diagnosis') || '').trim();
  const rawatan = String(form.get('rawatan') || '').trim();
  const catatan = String(form.get('catatan') || '').trim();
  await db`
    INSERT INTO rekod_perubatan (giliran_id, diagnosis, rawatan, catatan)
    VALUES (${id}, ${diagnosis}, ${rawatan}, ${catatan})
    ON CONFLICT (giliran_id) DO UPDATE SET diagnosis = EXCLUDED.diagnosis, rawatan = EXCLUDED.rawatan, catatan = EXCLUDED.catatan, dikemaskini_pada = now()
  `;
  // Tarikh susulan hanya diubah jika borang membawa medan itu; tarikh tidak sah = tidak diubah.
  if (form.get('susulan_hadir') === '1') {
    const tarikh = bacaTarikhSusulan(form.get('tarikh_susulan'), hariIniMy());
    if (tarikh !== undefined) await simpanTarikhSusulan(db, id, tarikh);
  }
  return c.redirect(`/admin/rekod/${id}`);
});

adminRoute.get('/admin/bayaran/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const id = c.req.param('id');
  const rows = await db`SELECT nama, no_kp, bilik, doktor_panggil FROM pesakit_giliran WHERE id = ${id}`;
  const nama = rows[0] ? (rows[0] as any).nama : '';
  const noKpSedia = rows[0] ? (rows[0] as any).no_kp || '' : '';
  const adaResit = await muatResitLawatan(db, id);
  const adaMc = await muatMcLawatan(db, id);
  const hariIni = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
  const pilihanDoktor = await pilihanDoktorHtml(db, lang, tetapan, { doktorPanggil: (rows[0] as any)?.doktor_panggil, bilik: (rows[0] as any)?.bilik });
  const panelAktif = await muatPanelAktif(db);
  const mesejRalat: Record<string, string> = {
    jumlah: t(lang, 'Sila isi jumlah bayaran yang sah.'),
    hari: t(lang, 'Bilangan hari cuti sakit tidak sah (1 hingga 365).'),
    tarikh: t(lang, 'Tarikh mula cuti tidak sah.'),
    kosong: t(lang, 'Tiada apa untuk dijana. Isi bayaran atau cuti sakit.'),
  };
  const ralat = mesejRalat[c.req.query('ralat') || ''];
  const labelJana = t(lang, 'Jana Resit');
  const labelJanaMc = t(lang, 'Jana Resit dan Sijil');
  const body = `
    <h1>${t(lang, 'Bayaran, Resit dan Cuti Sakit')}</h1>
    ${adaResit || adaMc ? `<div class="card">
      <h2 style="font-size:1.05rem;margin:0 0 6px;">${t(lang, 'Dokumen lawatan ini (boleh dibuka bila-bila masa)')}</h2>
      <div class="actions">
        ${adaResit ? `<a class="btn btn-secondary" href="/admin/resit/${encodeURIComponent(adaResit.noResit)}">${t(lang, 'Buka Resit ')}${escapeHtml(adaResit.noResit)}</a>` : ''}
        ${adaMc ? `<a class="btn btn-secondary" href="/admin/mc-berjaya/${adaMc.token}">${t(lang, 'Buka Sijil Cuti Sakit')} (${adaMc.bilanganHari} ${t(lang, 'hari')})</a>` : ''}
      </div>
    </div>` : ''}
    <div class="card">
      <p><b>${escapeHtml(nama)}</b></p>
      ${ralat ? `<p style="color:var(--danger);font-weight:600;">${ralat}</p>` : ''}
      <form method="post" action="/admin/bayaran/${escapeHtml(id)}">
        <h2 style="font-size:1.05rem;margin:4px 0 0;">${t(lang, 'Bayaran / Resit')}</h2>
        ${adaResit ? `<p class="muted">${t(lang, 'Resit sudah direkod untuk lawatan ini: ')}${escapeHtml(adaResit.noResit)} (RM ${adaResit.jumlahRm.toFixed(2)}). ${t(lang, 'Kosongkan jumlah jika tidak mahu resit baharu.')}</p>` : ''}
        <label>${t(lang, 'Jumlah (RM)')}</label>
        <input name="jumlah_rm" type="number" step="0.01" min="0" inputmode="decimal" ${adaResit ? '' : 'required'} />
        <label>${t(lang, 'Kaedah Bayaran')}</label>
        <select name="kaedah">
          <option value="tunai">${t(lang, 'Tunai')}</option>
          <option value="online banking">${t(lang, 'Online Banking')}</option>
          <option value="kad">${t(lang, 'Kad')}</option>
          <option value="e-wallet">${t(lang, 'E-Wallet')}</option>
        </select>
        ${panelAktif.length ? `<label>${t(lang, 'Panel / Syarikat (jika pesakit panel)')}</label>
        <select name="panel_id">
          <option value="">${t(lang, '— Bukan pesakit panel —')}</option>
          ${panelAktif.map((p) => `<option value="${p.id}">${escapeHtml(p.nama)}</option>`).join('')}
        </select>
        <input name="no_jaminan" maxlength="60" placeholder="${t(lang, 'No. surat jaminan (pilihan)')}" autocomplete="off" style="margin-top:6px;" />
        <p class="muted" style="margin:4px 0 0;">${t(lang, 'Jika panel dipilih, kaedah bayaran dicatat sebagai Panel dan bil masuk penyata panel.')}</p>` : ''}

        <h2 style="font-size:1.05rem;margin:18px 0 0;">${t(lang, 'Cuti Sakit')}</h2>
        <p class="muted" style="margin:2px 0 0;">${t(lang, 'Biarkan kosong jika tiada cuti sakit.')}</p>
        <label>${t(lang, 'Bilangan Hari Cuti Sakit')}</label>
        <input id="mc_hari" name="bilangan_hari" type="number" min="1" max="365" step="1" inputmode="numeric" placeholder="${t(lang, 'cth. 2')}" />
        <div id="mc_lain">
          <label>${t(lang, 'Tarikh Mula Cuti')}</label>
          <input name="tarikh_mula" type="date" value="${hariIni}" />
          <label>${t(lang, 'Nama Pesakit')}</label>
          <input name="nama_pesakit" value="${escapeHtml(nama)}" />
          <label>${t(lang, 'No. Kad Pengenalan (pilihan)')}</label>
          <input name="no_kp" value="${escapeHtml(noKpSedia)}" />
          ${pilihanDoktor}
          <label>${t(lang, 'Catatan (pilihan)')}</label>
          <textarea name="catatan" rows="2"></textarea>
        </div>
        <button id="btn_jana" type="submit">${labelJana}</button>
      </form>
    </div>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a>${(c as any).get('akses')?.penuh ? ` &middot; <a href="/admin/doktor">${t(lang, 'Urus Senarai Doktor')}</a>` : ''}</p>
    <script>
    (function () {
      var hari = document.getElementById('mc_hari');
      var lain = document.getElementById('mc_lain');
      var btn = document.getElementById('btn_jana');
      var teksBiasa = ${JSON.stringify(labelJana)}, teksMc = ${JSON.stringify(labelJanaMc)};
      function kemaskini() {
        var ada = hari.value.trim() !== '';
        lain.style.display = ada ? '' : 'none';
        btn.textContent = ada ? teksMc : teksBiasa;
      }
      hari.addEventListener('input', kemaskini);
      kemaskini();
    })();
    </script>
  `;
  return c.html(page({ title: t(lang, 'Bayaran, Resit dan Cuti Sakit'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

// No. resit bersiri "KA001", "KA002", ... (dulu guna RST+timestamp; resit
// lama kekal macam sedia ada, sambung bersiri selepas no. KA terbesar sedia ada).
async function janaNoResitSeterusnya(db: ReturnType<typeof sql>): Promise<string> {
  const rows = await db`
    SELECT no_resit FROM bayaran
    WHERE no_resit ~ '^KA[0-9]+$'
    ORDER BY (substring(no_resit from 3))::int DESC
    LIMIT 1
  `;
  let seterusnya = 1;
  if (rows[0]) {
    const match = String((rows[0] as any).no_resit).match(/^KA(\d+)$/);
    if (match) seterusnya = parseInt(match[1], 10) + 1;
  }
  return 'KA' + String(seterusnya).padStart(3, '0');
}

adminRoute.post('/admin/bayaran/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const db = sql(c.env);
  const id = c.req.param('id');
  const form = await c.req.formData();
  const balik = (kod: string) => c.redirect(`/admin/bayaran/${encodeURIComponent(id)}?ralat=${kod}`);
  const jumlahTeks = String(form.get('jumlah_rm') || '').trim();
  const kaedah = String(form.get('kaedah') || 'tunai');
  const hariTeks = String(form.get('bilangan_hari') || '').trim();
  const rows = await db`SELECT nama, no_kp FROM pesakit_giliran WHERE id = ${id}`;
  if (rows.length === 0) return c.redirect('/admin');

  // Bahagian kosong = tidak dijana. Semua semakan DAHULU, baru simpan apa-apa.
  const adaResit = await muatResitLawatan(db, id);
  const mahuBayar = jumlahTeks !== '';
  const mahuMc = hariTeks !== '';
  if (!mahuBayar && !mahuMc) return balik(adaResit ? 'kosong' : 'jumlah');
  if (!mahuBayar && !adaResit) return balik('jumlah');
  let jumlahRm = 0;
  if (mahuBayar) {
    jumlahRm = parseFloat(jumlahTeks);
    if (!Number.isFinite(jumlahRm) || jumlahRm < 0) return balik('jumlah');
  }
  const bilanganHari = mahuMc ? parseInt(hariTeks, 10) : 0;
  const tarikhMula = String(form.get('tarikh_mula') || '');
  if (mahuMc) {
    if (!(bilanganHari >= 1 && bilanganHari <= 365)) return balik('hari');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarikhMula) || Number.isNaN(new Date(tarikhMula + 'T00:00:00Z').getTime())) return balik('tarikh');
  }

  let noResit = '';
  if (mahuBayar) {
    noResit = await janaNoResitSeterusnya(db);
    const panelId = await sahkanPanel(db, form.get('panel_id'));
    if (panelId) {
      const noJaminan = String(form.get('no_jaminan') || '').trim().slice(0, 60);
      await db`INSERT INTO bayaran (giliran_id, jumlah_rm, kaedah, no_resit, panel_id, no_jaminan) VALUES (${id}, ${jumlahRm}, 'panel', ${noResit}, ${panelId}, ${noJaminan || null})`;
    } else {
      await db`INSERT INTO bayaran (giliran_id, jumlah_rm, kaedah, no_resit) VALUES (${id}, ${jumlahRm}, ${kaedah}, ${noResit})`;
    }
  }
  let tokenMc = '';
  if (mahuMc) {
    tokenMc = await simpanSijilMc(db, tetapan, {
      giliranId: id,
      namaPesakit: String(form.get('nama_pesakit') || '').trim() || String((rows[0] as any).nama || ''),
      noKp: String(form.get('no_kp') || ''),
      tarikhMula,
      bilanganHari,
      catatan: String(form.get('catatan') || ''),
      doktorIdRaw: String(form.get('doktor_id') || '').trim(),
    });
  }
  // Satu skrin pengesahan dengan satu butang WhatsApp: resit sahaja (tiada cuti
  // sakit), atau resit + sijil bila cuti sakit diisi. Hanya sijil (bayaran
  // sudah direkod sebelum ini) -> skrin sijil.
  return c.redirect(noResit ? `/admin/resit/${noResit}` : `/admin/mc-berjaya/${tokenMc}`);
});

// Skrin pengesahan lepas resit dijana — paparkan ringkasan + butang buka
// WhatsApp pelanggan (mesej sedia diisi dengan pautan resit awam), dan
// pautan lihat/muat turun PDF resit terus.
adminRoute.get('/admin/resit/:noResit', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const noResit = c.req.param('noResit');
  const rows = await db`
    SELECT b.giliran_id, b.jumlah_rm, b.kaedah, b.dicipta_pada, g.nama, g.no_telefon
    FROM bayaran b
    JOIN pesakit_giliran g ON g.id = b.giliran_id
    WHERE b.no_resit = ${noResit}
  `;
  if (rows.length === 0) {
    return c.html(page({ title: t(lang, 'Resit Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Resit tidak dijumpai.')}</p><p class="top-link" style="text-align:center;"><a href="/admin">${t(lang, 'Kembali')}</a></p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
  }
  const r = rows[0] as any;
  const url = new URL(c.req.url);
  // Sijil cuti sakit untuk lawatan yang sama (jika sudah dijana) dihantar
  // SEKALI dalam mesej yang sama dengan resit ini.
  const mc = await muatMcLawatan(db, r.giliran_id);
  const dok = binaPautanWaDokumen({
    lang, origin: `${url.protocol}//${url.host}`, nama: r.nama, namaKlinik: tetapan.nama_klinik,
    noWa: noTelefonWa(r.no_telefon),
    resit: { noResit, jumlahRm: Number(r.jumlah_rm) }, mc,
  });
  const waSudah = await muatWaDihantar(db);
  const kunciSemua = [dok.kunciUtama, ...dok.kunciLain];
  const labelWa = mc ? t(lang, '📲 Hantar Resit + Sijil Cuti Sakit ke WhatsApp') : t(lang, '📲 Hantar Resit ke WhatsApp Pelanggan');
  const body = `
    <h1>${t(lang, 'Resit Berjaya Dijana')}</h1>
    <div class="card" style="text-align:center;">
      <p><b>${escapeHtml(r.nama)}</b></p>
      <p class="muted">${t(lang, 'No. Resit: ')}${escapeHtml(noResit)}</p>
      <p style="font-size:1.3rem;font-weight:700;color:var(--brand);">RM ${Number(r.jumlah_rm).toFixed(2)}</p>
      ${mc ? `<p class="muted">${t(lang, 'Sijil cuti sakit lawatan ini turut dihantar bersama:')} ${mc.bilanganHari} ${t(lang, 'hari')}</p>` : ''}
      <div class="actions">
        <a class="btn${kelasWaSemua(waSudah, kunciSemua)}" ${atrWa(dok.kunciUtama, dok.kunciLain)} href="${dok.pautanWa}" target="_blank" rel="noopener" style="background:#25D366;border-color:#1ebe57;color:#fff;">${labelWa}</a>
        <a class="btn btn-secondary" href="/resit/${noResit}" target="_blank" rel="noopener">${t(lang, 'Lihat / Muat Turun Resit (PDF)')}</a>
        ${mc ? `<a class="btn btn-secondary" href="/sijil/${mc.token}" target="_blank" rel="noopener">${t(lang, 'Lihat Sijil Cuti Sakit (PDF)')}</a>` : ''}
      </div>
    </div>
    <p class="top-link" style="text-align:center;"><a href="/admin">${t(lang, 'Kembali ke Dashboard')}</a></p>
    ${waTandaSnippet()}
  `;
  return c.html(page({ title: t(lang, 'Resit Berjaya Dijana'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

// Dropdown doktor untuk borang sijil cuti sakit. Susunan cadangan (yang pertama
// sah menang): 1) doktor yang menekan Panggil dengan akaun dipautkan, 2) doktor
// bilik hari ini bagi bilik pesakit (bila bilik ≥ 2), 3) doktor yang syifnya
// meliputi waktu sekarang (tidak digunakan untuk pesakit yang ada bilik dalam klinik
// berbilik banyak), 4) doktor lalai klinik. Dipakai oleh borang gabungan
// bayaran + cuti sakit dan borang sijil asal.
type KonteksDoktor = { doktorPanggil?: unknown; bilik?: unknown };
async function pilihanDoktorHtml(db: any, lang: Lang, tetapan: any, konteks: KonteksDoktor = {}): Promise<string> {
  const doktorPanggilId = Number(konteks.doktorPanggil);
  const bilikPesakit = bilikN(tetapan) >= 2 ? bilikSah(konteks.bilik) : null;
  const bilikPesakitSah = bilikPesakit !== null && bilikPesakit <= bilikN(tetapan) ? bilikPesakit : null;
  const [senaraiDoktor, doktorBilikRows, doktorBertugasRows] = await Promise.all([
    db`SELECT id, nama, syif_mula, syif_akhir FROM doktor WHERE aktif = true ORDER BY nama ASC`,
    bilikPesakitSah !== null
      ? db`SELECT doktor_id FROM bilik_doktor WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date AND bilik = ${bilikPesakitSah}`
      : Promise.resolve([] as any[]),
    // Bilik automatik, pesakit tiada konteks bilik (klinik 1 bilik): doktor yang sedang bertugas hari ini.
    tetapan.bilik_auto === true && bilikPesakitSah === null
      ? db`SELECT doktor_id FROM bilik_doktor WHERE tarikh = ((now() AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '7 hours')::date`
      : Promise.resolve([] as any[]),
  ]);
  const doktorMengikutId = (id: unknown) => (senaraiDoktor as any[]).find((d: any) => Number(d.id) === Number(id));

  // Cadangkan doktor secara automatik ikut waktu semasa (syif), jika ada ditetapkan.
  const masaKiniBahagian = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const jamKini = parseInt(masaKiniBahagian.find((p) => p.type === 'hour')?.value || '0', 10);
  const minitKini = parseInt(masaKiniBahagian.find((p) => p.type === 'minute')?.value || '0', 10);
  const minitSekarang = jamKini * 60 + minitKini;
  const keMinit = (t: string) => {
    const [h, m] = t.split(':').map((x) => parseInt(x, 10));
    return h * 60 + m;
  };
  const dalamSyif = (mula: string, akhir: string) => {
    const a = keMinit(mula);
    const b = keMinit(akhir);
    if (a <= b) return minitSekarang >= a && minitSekarang < b;
    return minitSekarang >= a || minitSekarang < b; // syif merentasi tengah malam
  };
  let doktorDicadang: any = null;
  let sebabCadangan = '';
  const doktorPemanggil = Number.isInteger(doktorPanggilId) && doktorPanggilId > 0 ? doktorMengikutId(doktorPanggilId) : undefined;
  const doktorBilik = (doktorBilikRows as any[]).length ? doktorMengikutId((doktorBilikRows as any[])[0].doktor_id) : undefined;
  if (doktorPemanggil) { doktorDicadang = doktorPemanggil; sebabCadangan = t(lang, '(doktor yang memanggil pesakit ini)'); }
  else if (doktorBilik) { doktorDicadang = doktorBilik; sebabCadangan = t(lang, '(doktor bilik ini hari ini)'); }
  else if (bilikPesakitSah === null && (doktorBertugasRows as any[]).length === 1 && doktorMengikutId((doktorBertugasRows as any[])[0].doktor_id)) {
    // Bilik automatik & hanya seorang doktor Tanda Masuk hari ini → dialah yang merawat (lebih tepat daripada syif).
    doktorDicadang = doktorMengikutId((doktorBertugasRows as any[])[0].doktor_id);
    sebabCadangan = t(lang, '(doktor yang sedang bertugas hari ini)');
  }
  else if (bilikPesakitSah === null) {
    // Cadangan syif hanya bila tiada konteks bilik. Klinik berbilik banyak: syif tak tahu
    // pesakit ini di bilik doktor yang mana, jadi bilik yang tiada doktor ditetapkan
    // jatuh ke doktor lalai klinik (elak nama doktor sambilan tercetak untuk pesakit doktor lain).
    doktorDicadang = (senaraiDoktor as any[]).find((d: any) => d.syif_mula && d.syif_akhir && dalamSyif(String(d.syif_mula).slice(0, 5), String(d.syif_akhir).slice(0, 5))) || null;
    if (doktorDicadang) sebabCadangan = t(lang, '(dicadangkan ikut waktu semasa)');
  }

  const pilihanDoktor = senaraiDoktor.length
    ? `<label>${t(lang, 'Doktor')}${doktorDicadang ? ` <span class="muted">${sebabCadangan}</span>` : ''}</label>
       <select name="doktor_id">
         ${senaraiDoktor.map((d: any) => `<option value="${d.id}" ${doktorDicadang && (d as any).id === (doktorDicadang as any).id ? 'selected' : ''}>${escapeHtml(d.nama)}</option>`).join('')}
         <option value="" ${doktorDicadang ? '' : 'selected'}>${escapeHtml(tetapan.nama_doktor)} ${t(lang, '(lalai — tetapan klinik)')}</option>
       </select>`
    : '';
  return pilihanDoktor;
}

// Simpan sijil cuti sakit untuk satu lawatan; pulangkan token awamnya.
async function simpanSijilMc(db: any, tetapan: any, p: {
  giliranId: string; namaPesakit: string; noKp: string; tarikhMula: string;
  bilanganHari: number; catatan: string; doktorIdRaw: string;
}): Promise<string> {
  let namaDoktor = tetapan.nama_doktor;
  let doktorId: number | null = null;
  if (p.doktorIdRaw) {
    const dRows = await db`SELECT id, nama FROM doktor WHERE id = ${p.doktorIdRaw} AND aktif = true`;
    if (dRows.length > 0) {
      namaDoktor = (dRows[0] as any).nama;
      doktorId = (dRows[0] as any).id;
    }
  }
  const mulaDate = new Date(p.tarikhMula + 'T00:00:00Z');
  const akhirDate = new Date(mulaDate);
  akhirDate.setUTCDate(akhirDate.getUTCDate() + p.bilanganHari - 1);
  // No. siri bersiri "MC001", "MC002", ... (sama gaya no. resit KA…). Dijana dalam
  // INSERT yang sama; indeks unik menahan pertindihan, kalau berlaga kita cuba lagi.
  const tarikhAkhir = akhirDate.toISOString().slice(0, 10);
  for (let cuba = 0; ; cuba++) {
    try {
      const masuk = await db`INSERT INTO sijil_mc (giliran_id, nama_pesakit, no_kp, tarikh_mula, tarikh_akhir, bilangan_hari, catatan, nama_doktor, doktor_id, no_sijil)
        VALUES (${p.giliranId}, ${p.namaPesakit}, ${p.noKp}, ${p.tarikhMula}, ${tarikhAkhir}, ${p.bilanganHari}, ${p.catatan}, ${namaDoktor}, ${doktorId},
          (SELECT 'MC' || lpad((coalesce(max(substring(no_sijil from 3)::int), 0) + 1)::text, 3, '0') FROM sijil_mc WHERE no_sijil ~ '^MC[0-9]+$'))
        RETURNING token::text AS token`;
      return (masuk[0] as any).token;
    } catch (e: any) {
      if (e?.code === '23505' && cuba < 4) continue;
      throw e;
    }
  }
}

adminRoute.get('/admin/mc/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const id = c.req.param('id');
  const rows = await db`SELECT nama, no_kp, bilik, doktor_panggil FROM pesakit_giliran WHERE id = ${id}`;
  const nama = rows[0] ? (rows[0] as any).nama : '';
  const noKpSedia = rows[0] ? (rows[0] as any).no_kp || '' : '';
  const hariIni = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
  const pilihanDoktor = await pilihanDoktorHtml(db, lang, tetapan, { doktorPanggil: (rows[0] as any)?.doktor_panggil, bilik: (rows[0] as any)?.bilik });
  const body = `
    <h1>${t(lang, 'Jana Sijil Cuti Sakit')}</h1>
    <div class="card">
      <form method="post" action="/admin/mc/${id}">
        <label>${t(lang, 'Nama Pesakit')}</label>
        <input name="nama_pesakit" value="${escapeHtml(nama)}" required />
        <label>${t(lang, 'No. Kad Pengenalan (pilihan)')}</label>
        <input name="no_kp" value="${escapeHtml(noKpSedia)}" />
        <label>${t(lang, 'Tarikh Mula Cuti')}</label>
        <input name="tarikh_mula" type="date" value="${hariIni}" required />
        <label>${t(lang, 'Bilangan Hari')}</label>
        <input name="bilangan_hari" type="number" min="1" value="1" required />
        ${pilihanDoktor}
        <label>${t(lang, 'Catatan (pilihan)')}</label>
        <textarea name="catatan" rows="2"></textarea>
        <button type="submit">${t(lang, 'Jana Sijil (PDF)')}</button>
      </form>
    </div>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a>${(c as any).get('akses')?.penuh ? ` &middot; <a href="/admin/doktor">${t(lang, 'Urus Senarai Doktor')}</a>` : ''}</p>
  `;
  return c.html(page({ title: t(lang, 'Sijil Cuti Sakit'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/mc/:id', async (c) => {
  const tetapan = await getTetapan(c.env);
  const db = sql(c.env);
  const id = c.req.param('id');
  const form = await c.req.formData();
  const bilanganHari = parseInt(String(form.get('bilangan_hari') || '1'), 10);
  const tarikhMula = String(form.get('tarikh_mula') || '');
  if (!(bilanganHari >= 1 && bilanganHari <= 365) || !/^\d{4}-\d{2}-\d{2}$/.test(tarikhMula)) return c.redirect(`/admin/mc/${id}`);
  const token = await simpanSijilMc(db, tetapan, {
    giliranId: id,
    namaPesakit: String(form.get('nama_pesakit') || ''),
    noKp: String(form.get('no_kp') || ''),
    tarikhMula,
    bilanganHari,
    catatan: String(form.get('catatan') || ''),
    doktorIdRaw: String(form.get('doktor_id') || '').trim(),
  });
  // Bawa admin ke skrin pengesahan (bukan terus buka PDF) supaya sijil boleh
  // terus dihantar ke WhatsApp pesakit, bersama resit jika sudah ada bayaran.
  return c.redirect(`/admin/mc-berjaya/${token}`);
});

// Skrin pengesahan lepas sijil cuti sakit dijana: satu butang WhatsApp yang
// bawa sijil + resit bayaran lawatan yang sama (jika ada).
adminRoute.get('/admin/mc-berjaya/:token', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const db = sql(c.env);
  const token = c.req.param('token');
  const tidakJumpa = () => c.html(page({ title: t(lang, 'Sijil Tidak Dijumpai'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body: `<p style="text-align:center;">${t(lang, 'Sijil tidak dijumpai.')}</p><p class="top-link" style="text-align:center;"><a href="/admin">${t(lang, 'Kembali')}</a></p>`, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }), 404);
  if (!TOKEN_MC_SAH.test(token)) return tidakJumpa();
  const rows = await db`
    SELECT m.id, m.giliran_id, m.nama_pesakit, m.bilangan_hari, m.tarikh_mula::text AS mula, m.tarikh_akhir::text AS akhir, g.no_telefon
    FROM sijil_mc m LEFT JOIN pesakit_giliran g ON g.id = m.giliran_id
    WHERE m.token = ${token}::uuid`;
  if (rows.length === 0) return tidakJumpa();
  const r = rows[0] as any;
  const url = new URL(c.req.url);
  const resit = r.giliran_id ? await muatResitLawatan(db, r.giliran_id) : null;
  const dok = binaPautanWaDokumen({
    lang, origin: `${url.protocol}//${url.host}`, nama: r.nama_pesakit, namaKlinik: tetapan.nama_klinik,
    noWa: noTelefonWa(r.no_telefon || ''),
    resit, mc: { id: Number(r.id), token, bilanganHari: Number(r.bilangan_hari), mula: r.mula, akhir: r.akhir },
  });
  const waSudah = await muatWaDihantar(db);
  const kunciSemua = [dok.kunciUtama, ...dok.kunciLain];
  const fmt = (d: string) => new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ms-MY', { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(d + 'T00:00:00Z'));
  const bolehWa = !!(r.no_telefon && String(r.no_telefon).replace(/\D/g, '').length >= 9);
  const body = `
    <h1>${t(lang, 'Sijil Cuti Sakit Berjaya Dijana')}</h1>
    <div class="card" style="text-align:center;">
      <p><b>${escapeHtml(r.nama_pesakit)}</b></p>
      <p class="muted">${Number(r.bilangan_hari)} ${t(lang, 'hari')}: ${escapeHtml(fmt(r.mula))} – ${escapeHtml(fmt(r.akhir))}</p>
      ${resit
        ? `<p class="muted">${t(lang, 'Resit bayaran turut dihantar bersama: ')}${escapeHtml(resit.noResit)} (RM ${resit.jumlahRm.toFixed(2)})</p>`
        : `<p class="muted">${t(lang, 'Belum ada bayaran direkod untuk lawatan ini. Mesej hanya membawa sijil — rekod bayaran dahulu jika mahu resit dihantar sekali.')}</p>`}
      <div class="actions">
        ${bolehWa
          ? `<a class="btn${kelasWaSemua(waSudah, kunciSemua)}" ${atrWa(dok.kunciUtama, dok.kunciLain)} href="${dok.pautanWa}" target="_blank" rel="noopener" style="background:#25D366;border-color:#1ebe57;color:#fff;">${resit ? t(lang, '📲 Hantar Sijil + Resit ke WhatsApp') : t(lang, '📲 Hantar Sijil ke WhatsApp')}</a>`
          : `<p class="muted">${t(lang, 'Tiada no. telefon pesakit untuk WhatsApp.')}</p>`}
        <a class="btn btn-secondary" href="/sijil/${token}" target="_blank" rel="noopener">${t(lang, 'Lihat Sijil Cuti Sakit (PDF)')}</a>
        ${resit ? `<a class="btn btn-secondary" href="/resit/${resit.noResit}" target="_blank" rel="noopener">${t(lang, 'Lihat / Muat Turun Resit (PDF)')}</a>` : (r.giliran_id ? `<a class="btn btn-secondary" href="/admin/bayaran/${r.giliran_id}">${t(lang, 'Rekod Bayaran / Resit')}</a>` : '')}
      </div>
    </div>
    <p class="top-link" style="text-align:center;"><a href="/admin">${t(lang, 'Kembali ke Dashboard')}</a></p>
    ${waTandaSnippet()}
  `;
  return c.html(page({ title: t(lang, 'Sijil Cuti Sakit Berjaya Dijana'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

// ---------- Log aktiviti & sandaran data (pemilik sahaja) ----------
adminRoute.use('/admin/log', requireOwner);
adminRoute.use('/admin/sandaran', requireOwner);
adminRoute.use('/admin/sandaran/*', requireOwner);

adminRoute.get('/admin/log', async (c) => {
  const lang = getLang(c);
  const db = sql(c.env);
  const tetapan = await getTetapan(c.env);
  const n = [100, 300, 1000].includes(Number(c.req.query('n'))) ? Number(c.req.query('n')) : 100;
  const baris = (await db`SELECT to_char(masa AT TIME ZONE 'Asia/Kuala_Lumpur', 'DD/MM/YYYY HH24:MI') AS masa_t, pelaku, tindakan, butiran FROM log_aktiviti ORDER BY masa DESC, id DESC LIMIT ${n}`) as any[];
  const senarai = baris.length
    ? baris.map((b) => `<div class="row" style="align-items:flex-start;">
        <div><b>${escapeHtml(String(b.tindakan))}</b><br/><span class="muted">${escapeHtml(String(b.pelaku))}${b.butiran ? ' · ' + escapeHtml(String(b.butiran)) : ''}</span></div>
        <span class="muted" style="white-space:nowrap;">${escapeHtml(String(b.masa_t))}</span>
      </div>`).join('')
    : `<p class="muted">${t(lang, 'Belum ada aktiviti direkodkan.')}</p>`;
  const pilih = [100, 300, 1000].map((x) => (x === n ? `<b>${x}</b>` : `<a href="/admin/log?n=${x}">${x}</a>`)).join(' &nbsp;|&nbsp; ');
  const body = `
    <h1>${t(lang, 'Log Aktiviti')}</h1>
    <div class="card">
      <p class="muted" style="margin-top:0;">${t(lang, 'Rekod siapa melakukan apa dan bila. Hanya akaun utama boleh melihatnya. Kata laluan dan maklumat pesakit tidak disimpan di sini.')}</p>
      <p class="muted">${t(lang, 'Tunjuk terkini: ')}${pilih}</p>
      ${senarai}
    </div>
    <p class="top-link" style="text-align:center;"><a href="/admin/sandaran">${t(lang, 'Sandaran Data')}</a> &nbsp;·&nbsp; <a href="/admin">${t(lang, 'Kembali ke Admin')}</a></p>
  `;
  return c.html(page({ title: t(lang, 'Log Aktiviti'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

async function muatSkemaSandaran(db: any) {
  const baris = await db`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') ORDER BY table_name, ordinal_position`;
  return binaSkema(baris as any);
}

adminRoute.get('/admin/sandaran', async (c) => {
  const lang = getLang(c);
  const db = sql(c.env);
  const [tetapan, skema] = await Promise.all([getTetapan(c.env), muatSkemaSandaran(db)]);
  const jadual = [...skema.keys()].sort((a, b) => namaMesra(a).localeCompare(namaMesra(b)));
  const pautanCsv = jadual.map((j) => `<a class="btn btn-secondary" style="margin:4px 4px 0 0;" href="/admin/sandaran/csv/${encodeURIComponent(j)}">${escapeHtml(namaMesra(j))}</a>`).join('');
  const body = `
    <h1>${t(lang, 'Sandaran Data')}</h1>
    <div class="card">
      <p style="margin-top:0;">${t(lang, 'Muat turun salinan semua data klinik ke telefon ini. Fail mengandungi maklumat pesakit — simpan di tempat selamat dan jangan kongsi.')}</p>
      <a class="btn" href="/admin/sandaran/penuh" style="display:block;">${t(lang, 'Muat Turun Sandaran Penuh (.json)')}</a>
      <p class="muted">${t(lang, 'Kata laluan, token log masuk dan kunci bot tidak dimasukkan.')}</p>
    </div>
    <div class="card">
      <h2 style="margin-top:0;">${t(lang, 'Jadual satu per satu (.csv)')}</h2>
      <p class="muted" style="margin-top:0;">${t(lang, 'Boleh dibuka dalam Google Sheets atau Excel.')}</p>
      ${pautanCsv}
    </div>
    <p class="top-link" style="text-align:center;"><a href="/admin/log">${t(lang, 'Log Aktiviti')}</a> &nbsp;·&nbsp; <a href="/admin">${t(lang, 'Kembali ke Admin')}</a></p>
  `;
  return c.html(page({ title: t(lang, 'Sandaran Data'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.get('/admin/sandaran/penuh', async (c) => {
  const db = sql(c.env);
  const skema = await muatSkemaSandaran(db);
  const nama = [...skema.keys()];
  // Satu transaksi baca-sahaja = gambar data yang konsisten pada satu masa.
  const hasil = nama.length ? ((await db.transaction(nama.map((j) => db(pertanyaanJadual(j, skema.get(j)!))))) as any[][]) : [];
  const jadual: Record<string, unknown[]> = {};
  const dipotong: string[] = [];
  nama.forEach((j, i) => {
    let b = hasil[i] || [];
    if (b.length > HAD_BARIS_JADUAL) { b = b.slice(0, HAD_BARIS_JADUAL); dipotong.push(j); }
    jadual[j] = b;
  });
  const isi = JSON.stringify({
    aplikasi: 'MyKlinik', jenis: 'sandaran-data', versi: 1, dihasilkan: new Date().toISOString(),
    nota: 'Mengandungi maklumat pesakit. Kata laluan, token sesi dan kunci bot tidak dimasukkan.',
    dipotong, jadual,
  });
  const pengguna = await kenaliPengguna(c, db);
  await catatBelakang(c, pengguna?.nama || '?', 'Sandaran data dimuat turun (JSON)');
  return new Response(isi, { headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="sandaran-myklinik-${tarikhFail()}.json"`,
    'Cache-Control': 'no-store',
  } });
});

adminRoute.get('/admin/sandaran/csv/:jadual', async (c) => {
  const db = sql(c.env);
  const j = c.req.param('jadual');
  const skema = await muatSkemaSandaran(db);
  const lajur = skema.get(j);
  if (!lajur) return c.text('Jadual tidak dijumpai', 404);
  const baris = (await db(pertanyaanJadual(j, lajur))) as any[];
  const isi = binaCsv(lajur, baris.slice(0, HAD_BARIS_JADUAL));
  const pengguna = await kenaliPengguna(c, db);
  await catatBelakang(c, pengguna?.nama || '?', 'Sandaran data dimuat turun (CSV)', j);
  return new Response(isi, { headers: {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${j}-${tarikhFail()}.csv"`,
    'Cache-Control': 'no-store',
  } });
});

pasangRoutePanel(adminRoute, requireOwner);
pasangRouteSusulan(adminRoute);

// Tetapan Klinik (nama, logo, tandatangan/cop, GPS, bot, anggaran masa dll) hanya
// untuk akaun utama — akaun staff/doktor tidak boleh membukanya atau mengubahnya.
adminRoute.use('/admin/tetapan', requireOwner);
adminRoute.use('/admin/tetapan/*', requireOwner);

adminRoute.get('/admin/tetapan', async (c) => {
  const tetapan = await getTetapan(c.env);
  const lang = getLang(c);
  const tg = ((await sql(c.env)`SELECT (telegram_bot_token IS NOT NULL) AS ada, telegram_bot_username FROM tetapan_klinik WHERE id = 1`)[0] || {}) as any;
  const tgMesej: Record<string, [string, string]> = {
    ok: ['ok', t(lang, '✅ Bot Telegram berjaya disambung.')],
    putus: ['ok', t(lang, 'Bot Telegram diputuskan.')],
    format: ['ralat', t(lang, 'Token tidak sah. Salin penuh token daripada @BotFather (bentuk 123456789:AA...).')],
    token: ['ralat', t(lang, 'Telegram menolak token ini. Semak semula token daripada @BotFather.')],
    webhook: ['ralat', t(lang, 'Gagal pasang sambungan dengan Telegram. Cuba lagi sebentar lagi.')],
  };
  const noWaKlinik = await muatNoWaKlinik(sql(c.env));
  const waMesej: Record<string, [string, string]> = {
    ok: ['ok', t(lang, '✅ No. WhatsApp klinik disimpan.')],
    tidaksah: ['ralat', t(lang, 'Ada nombor tidak sah. Guna nombor telefon bimbit, contoh 012-345 6789.')],
  };
  const waPilih = waMesej[c.req.query('wa') || ''];
  const waFlash = waPilih ? `<div style="margin-bottom:10px;padding:10px 12px;border-radius:10px;font-weight:600;${waPilih[0] === 'ok' ? 'background:var(--brand-pale);color:var(--brand-dark);' : 'background:#fdecea;color:var(--danger);'}">${waPilih[1]}</div>` : '';
  const tgPilih = tgMesej[c.req.query('tg') || ''];
  const tgFlash = tgPilih ? `<div style="margin-bottom:10px;padding:10px 12px;border-radius:10px;font-weight:600;${tgPilih[0] === 'ok' ? 'background:var(--brand-pale);color:var(--brand-dark);' : 'background:#fdecea;color:var(--danger);'}">${tgPilih[1]}</div>` : '';
  const body = `
    <h1>${t(lang, 'Tetapan Klinik')}</h1>
    <div class="card">
      <h2 style="margin-top:0;">${t(lang, 'Akses Staf dan Doktor')}</h2>
      <p class="muted" style="margin:0 0 8px;">${t(lang, 'Admin utama dan doktor boleh melihat semua bahagian. Staf hanya dibenarkan bahagian yang anda pilih. Anda menetapkan kata laluan setiap staf.')}</p>
      <a class="btn btn-secondary" href="/admin/staff">${t(lang, 'Urus Staf dan Akses')}</a>
    </div>
    <div class="card">
      <form method="post" action="/admin/tetapan" enctype="multipart/form-data">
        <label>${t(lang, 'Nama Klinik')}</label>
        <input name="nama_klinik" value="${escapeHtml(tetapan.nama_klinik)}" required />
        <label>${t(lang, 'Alamat')}</label>
        <textarea name="alamat" rows="3" required>${escapeHtml(tetapan.alamat)}</textarea>
        <label>${t(lang, 'No. Telefon')}</label>
        <input name="no_telefon" value="${escapeHtml(tetapan.no_telefon)}" />
        <label>${t(lang, 'Nama Doktor')}</label>
        <input name="nama_doktor" value="${escapeHtml(tetapan.nama_doktor)}" />
        <label>${t(lang, 'No. Pendaftaran Klinik')}</label>
        <input name="no_pendaftaran_klinik" value="${escapeHtml(tetapan.no_pendaftaran_klinik)}" />
        <label>${t(lang, 'Bilangan Bilik Rawatan')}</label>
        <select name="bilangan_bilik"${tetapan.bilik_auto ? ' disabled' : ''}>${Array.from({ length: BILIK_MAKS }, (_, i) => `<option value="${i + 1}"${bilikN(tetapan) === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>
        <p class="muted" style="margin-top:4px;">${t(lang, 'Pilih 1 jika klinik hanya ada satu bilik — semuanya berjalan seperti biasa. Jika 2 atau lebih, butang Panggil akan minta pilih bilik, dan skrin TV, tiket pesakit, notifikasi serta suara akan menyebut "Bilik" yang dipilih.')}</p>
        <input type="hidden" name="bilik_auto_hadir" value="1" />
        <label style="display:flex;align-items:center;gap:8px;margin-top:6px;"><input type="checkbox" name="bilik_auto" value="1" style="width:auto;"${tetapan.bilik_auto ? ' checked' : ''} /> ${t(lang, 'Bilik automatik (ikut Tanda Masuk doktor)')}</label>
        <p class="muted" style="margin-top:4px;">${t(lang, 'Bila dihidupkan, bilangan bilik ditentukan sendiri: doktor (akaun staf yang dipautkan kepada doktor) yang tekan Tanda Masuk dapat bilik kosong terendah dan klinik menjadi lebih banyak bilik; bila Tanda Keluar, bilik itu kosong dan bilangan bilik berkurang. Doktor boleh tukar biliknya sendiri di halaman Kehadiran Saya. Bilangan di atas tidak digunakan semasa mod ini hidup.')}</p>
        <label>${t(lang, 'Masa purata seorang pesakit (minit)')}</label>
        <input type="hidden" name="minit_seorang_hadir" value="1" />
        <input name="minit_seorang" type="number" inputmode="numeric" min="1" max="60" step="1" value="${bacaMinitSeorang(tetapan.minit_seorang) ?? ''}" placeholder="${t(lang, 'Automatik')}" />
        <p class="muted" style="margin-top:4px;">${t(lang, 'Kosongkan = automatik: sistem kira sendiri daripada kelajuan klinik sebenar (perlu beberapa pesakit beratur dahulu; sebelum cukup data, anggaran tidak dipaparkan). Isi nombor (cth. 8) untuk anggaran serta-merta: masa purata doktor untuk seorang pesakit dalam SATU bilik. Anggaran dipaparkan di tiket pesakit dan skrin TV.')}</p>
        <input type="hidden" name="logo_url" value="${escapeHtml(tetapan.logo_url)}" />
        <p class="muted" style="margin-top:0;">${t(lang, 'Logo klinik — dipaparkan pada tiket giliran pelanggan (ganti bulatan huruf) dan resit PDF.')}</p>
        ${tetapan.logo_url ? `<img src="${escapeHtml(tetapan.logo_url)}" alt="Logo" style="max-width:160px;display:block;margin-bottom:8px;border:1px solid var(--line);border-radius:8px;" />` : ''}
        <label>${tetapan.logo_url ? t(lang, 'Tukar Logo') : t(lang, 'Muat Naik Logo')} (${t(lang, 'pilihan')})</label>
        <input name="logo_fail" type="file" accept="image/*" />
        ${tetapan.logo_url ? `<label style="display:flex;align-items:center;gap:6px;margin-top:8px;"><input type="checkbox" name="padam_logo" value="1" style="width:auto;" /> ${t(lang, 'Padam logo sedia ada')}</label>` : ''}
        <hr style="border:none;border-top:1px solid var(--line);margin:16px 0;" />
        <p class="muted" style="margin-top:0;">${t(lang, 'QR Bayaran Bank/DuitNow klinik — ini akan dipaparkan kepada pelanggan di skrin mereka bila lawatan ditandakan "Selesai", supaya mereka boleh scan terus guna aplikasi bank untuk bayar.')}</p>
        ${tetapan.qr_bayaran_url ? `<img src="${escapeHtml(tetapan.qr_bayaran_url)}" alt="QR Bayaran" style="max-width:160px;display:block;margin-bottom:8px;border:1px solid var(--line);border-radius:8px;" />` : ''}
        <label>${tetapan.qr_bayaran_url ? t(lang, 'Tukar Gambar QR') : t(lang, 'Muat Naik Gambar QR')} (${t(lang, 'pilihan')})</label>
        <input name="qr_bayaran" type="file" accept="image/*" />
        ${tetapan.qr_bayaran_url ? `<label style="display:flex;align-items:center;gap:6px;margin-top:8px;"><input type="checkbox" name="padam_qr" value="1" style="width:auto;" /> ${t(lang, 'Padam QR sedia ada')}</label>` : ''}
        <hr style="border:none;border-top:1px solid var(--line);margin:16px 0;" />
        <p class="muted" style="margin-top:0;">${t(lang, 'Tandatangan doktor — dibenamkan pada Sijil Cuti Sakit (gambar tandatangan pada latar putih/lutsinar, format PNG digalakkan).')}</p>
        ${tetapan.tandatangan_doktor_url ? `<img src="${escapeHtml(tetapan.tandatangan_doktor_url)}" alt="Tandatangan Doktor" style="max-width:160px;display:block;margin-bottom:8px;border:1px solid var(--line);border-radius:8px;background:#fff;" />` : ''}
        <label>${tetapan.tandatangan_doktor_url ? t(lang, 'Tukar Gambar Tandatangan') : t(lang, 'Muat Naik Gambar Tandatangan')} (${t(lang, 'pilihan')})</label>
        <input name="tandatangan_fail" type="file" accept="image/*" />
        ${tetapan.tandatangan_doktor_url ? `<label style="display:flex;align-items:center;gap:6px;margin-top:8px;"><input type="checkbox" name="padam_tandatangan" value="1" style="width:auto;" /> ${t(lang, 'Padam tandatangan sedia ada')}</label>` : ''}
        <hr style="border:none;border-top:1px solid var(--line);margin:16px 0;" />
        <p class="muted" style="margin-top:0;">${t(lang, 'Cop klinik — dibenamkan pada Sijil Cuti Sakit, di sebelah tandatangan doktor.')}</p>
        ${tetapan.cop_klinik_url ? `<img src="${escapeHtml(tetapan.cop_klinik_url)}" alt="Cop Klinik" style="max-width:160px;display:block;margin-bottom:8px;border:1px solid var(--line);border-radius:8px;background:#fff;" />` : ''}
        <label>${tetapan.cop_klinik_url ? t(lang, 'Tukar Gambar Cop') : t(lang, 'Muat Naik Gambar Cop')} (${t(lang, 'pilihan')})</label>
        <input name="cop_fail" type="file" accept="image/*" />
        ${tetapan.cop_klinik_url ? `<label style="display:flex;align-items:center;gap:6px;margin-top:8px;"><input type="checkbox" name="padam_cop" value="1" style="width:auto;" /> ${t(lang, 'Padam cop sedia ada')}</label>` : ''}
        <hr style="border:none;border-top:1px solid var(--line);margin:16px 0;" />
        <p class="muted" style="margin-top:0;">${t(lang, 'Lokasi GPS klinik (untuk semak kehadiran staff — staff kena berada berdekatan klinik untuk tanda Masuk/Keluar).')}</p>
        <label>${t(lang, 'Latitud')}</label>
        <input name="lokasi_lat" id="lokasi_lat" type="text" inputmode="decimal" value="${tetapan.lokasi_lat ?? ''}" placeholder="cth. 3.1390" />
        <label>${t(lang, 'Longitud')}</label>
        <input name="lokasi_lng" id="lokasi_lng" type="text" inputmode="decimal" value="${tetapan.lokasi_lng ?? ''}" placeholder="cth. 101.6869" />
        <button type="button" class="btn btn-secondary" onclick="gunaLokasiSemasa(this)">${t(lang, '📍 Guna Lokasi GPS Semasa (berdiri di klinik)')}</button>
        <label>${t(lang, 'Radius Dibenarkan (meter)')}</label>
        <input name="radius_meter" type="number" min="20" step="10" value="${tetapan.radius_meter}" />
        <button type="submit">${t(lang, 'Simpan')}</button>
      </form>
    </div>
    <div class="card">
      <h2 style="margin-top:0;">${t(lang, '📱 No. WhatsApp Klinik')}</h2>
      <p class="muted">${t(lang, 'Daftar sehingga 3 nombor — satu untuk setiap telefon staf. Di Senarai Pelanggan, setiap telefon pilih sekali nombornya sendiri, dan mesej "Terima Kasih" akan sebut nombor telefon yang menghantar. Mesej keluar daripada WhatsApp telefon yang menekan butang.')}</p>
      ${waFlash}
      <form method="post" action="/admin/tetapan/wa">
        ${[0, 1, 2].map((i) => `<label>${t(lang, 'No. WhatsApp')} ${i + 1}${i === 0 ? '' : ' (' + t(lang, 'pilihan') + ')'}</label>
        <input name="no_wa_${i + 1}" type="tel" inputmode="tel" autocomplete="off" value="${escapeHtml(noWaKlinik[i] ? formatNoPapar(noWaKlinik[i]) : '')}" placeholder="${t(lang, 'cth. 012-345 6789')}" />`).join('')}
        <button type="submit">${t(lang, 'Simpan No. WhatsApp')}</button>
      </form>
    </div>
    <div class="card">
      <h2 style="margin-top:0;">${t(lang, '🔔 Notifikasi Telegram')}</h2>
      <p class="muted">${t(lang, 'Sambungkan bot Telegram klinik supaya pesakit dapat mesej bila giliran hampir tiba dan bila dipanggil, walaupun skrin tiket ditutup. Notifikasi telefon (tanpa Telegram) sudah aktif secara automatik.')}</p>
      ${tgFlash}
      ${tg.ada
        ? `<p><b>${t(lang, '✅ Bot disambung: ')}@${escapeHtml(tg.telegram_bot_username || '')}</b></p>
           <form method="post" action="/admin/tetapan/telegram/putus"><button type="submit" class="btn-secondary">${t(lang, 'Putuskan Bot Telegram')}</button></form>`
        : `<p class="muted">${t(lang, 'Cara cipta bot: buka Telegram → cari @BotFather → hantar /newbot → ikut arahan → salin "token" yang diberi, tampal di bawah.')}</p>
           <form method="post" action="/admin/tetapan/telegram">
             <label>${t(lang, 'Token Bot Telegram')}</label>
             <input name="telegram_bot_token" type="password" autocomplete="off" placeholder="123456789:AA..." required />
             <button type="submit">${t(lang, 'Sambungkan Bot')}</button>
           </form>`}
    </div>
    <p class="top-link"><a href="/admin">${t(lang, 'Kembali')}</a></p>
    <script>
      function gunaLokasiSemasa(btn) {
        if (!navigator.geolocation) { alert(${JSON.stringify(t(lang, 'Peranti ini tidak menyokong GPS.'))}); return; }
        var teksAsal = btn.textContent;
        btn.disabled = true;
        btn.textContent = ${JSON.stringify(t(lang, 'Mencari lokasi...'))};
        navigator.geolocation.getCurrentPosition(function (pos) {
          document.getElementById('lokasi_lat').value = pos.coords.latitude.toFixed(6);
          document.getElementById('lokasi_lng').value = pos.coords.longitude.toFixed(6);
          btn.disabled = false;
          btn.textContent = teksAsal;
        }, function (e) {
          alert(e && e.code === 1 ? ${JSON.stringify(MESEJ_LOKASI_DISEKAT(lang))} : e && e.code === 2 ? ${JSON.stringify(MESEJ_LOKASI_MATI(lang))} : ${JSON.stringify(t(lang, 'Gagal dapatkan lokasi GPS. Sila benarkan akses lokasi di telefon/pelayar anda.'))});
          btn.disabled = false;
          btn.textContent = teksAsal;
        }, { enableHighAccuracy: true, timeout: 10000 });
      }
    </script>
  `;
  return c.html(page({ title: t(lang, 'Tetapan Klinik'), appName: tetapan.nama_klinik, logoUrl: tetapan.logo_url, body, lang, langToggleHtml: butangTukarBahasa(lang, c.req.path) }));
});

adminRoute.post('/admin/wa-penghantar', async (c) => {
  const form = await c.req.formData();
  const balik = balikAdminSelamat(form.get('balik'));
  const no = String(form.get('no') ?? '');
  const berdaftar = await muatNoWaKlinik(sql(c.env));
  if (berdaftar.includes(no)) c.header('Set-Cookie', setCookie('wa_penghantar', no, 365));
  return c.redirect(balik);
});

adminRoute.post('/admin/tetapan/wa', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const semak = semakNoWaKlinik([1, 2, 3].map((i) => form.get('no_wa_' + i)));
  if (semak.ralat !== undefined) return c.redirect('/admin/tetapan?wa=tidaksah');
  await db`UPDATE tetapan_klinik SET no_wa_klinik = ${semak.nombor.join(',')} WHERE id = 1`;
  return c.redirect('/admin/tetapan?wa=ok');
});

adminRoute.post('/admin/tetapan/telegram', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const token = String(form.get('telegram_bot_token') || '').trim();
  if (!/^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(token)) return c.redirect('/admin/tetapan?tg=format');
  const me = await telegramApi(token, 'getMe', {});
  if (!me?.ok || !me.result?.username) return c.redirect('/admin/tetapan?tg=token');
  const rahsia = crypto.randomUUID().replace(/-/g, '');
  const u = new URL(c.req.url);
  const set = await telegramApi(token, 'setWebhook', { url: `${u.protocol}//${u.host}/telegram/webhook`, secret_token: rahsia, allowed_updates: ['message'] });
  if (!set?.ok) return c.redirect('/admin/tetapan?tg=webhook');
  await db`UPDATE tetapan_klinik SET telegram_bot_token = ${token}, telegram_bot_username = ${me.result.username}, telegram_rahsia = ${rahsia} WHERE id = 1`;
  return c.redirect('/admin/tetapan?tg=ok');
});

adminRoute.post('/admin/tetapan/telegram/putus', async (c) => {
  const db = sql(c.env);
  const baris = ((await db`SELECT telegram_bot_token FROM tetapan_klinik WHERE id = 1`)[0] || {}) as any;
  if (baris.telegram_bot_token) await telegramApi(baris.telegram_bot_token, 'deleteWebhook', {}).catch(() => {});
  await db`UPDATE tetapan_klinik SET telegram_bot_token = NULL, telegram_bot_username = NULL, telegram_rahsia = NULL WHERE id = 1`;
  // Langganan Telegram sedia ada tak lagi boleh dihantar tanpa bot — buang.
  await db`DELETE FROM notif_langganan WHERE jenis = 'telegram'`;
  await db`UPDATE pesakit_profil SET telegram_chat_id = NULL`;
  return c.redirect('/admin/tetapan?tg=putus');
});

adminRoute.post('/admin/tetapan', async (c) => {
  const db = sql(c.env);
  const form = await c.req.formData();
  const nama_klinik = String(form.get('nama_klinik') || '');
  const alamat = String(form.get('alamat') || '');
  const no_telefon = String(form.get('no_telefon') || '');
  const nama_doktor = String(form.get('nama_doktor') || '');
  const no_pendaftaran_klinik = String(form.get('no_pendaftaran_klinik') || '');
  const bilikRaw = form.get('bilangan_bilik');
  const lokasiLatRaw = String(form.get('lokasi_lat') || '').trim();
  const lokasiLngRaw = String(form.get('lokasi_lng') || '').trim();
  const lokasiLat = lokasiLatRaw ? parseFloat(lokasiLatRaw) : null;
  const lokasiLng = lokasiLngRaw ? parseFloat(lokasiLngRaw) : null;
  const radiusMeter = parseInt(String(form.get('radius_meter') || '200'), 10) || 200;

  // Gambar (logo & QR bayaran) disimpan terus sebagai data URL (base64)
  // dalam DB — tiada storan fail (R2) disediakan untuk app ni, dan gambar
  // kecil (biasanya <100KB) jadi ini cukup ringkas untuk pengguna
  // bukan-teknikal muat naik terus dari telefon tanpa perlu host di tempat lain.
  async function failKeDataUrl(fail: File): Promise<string> {
    const buf = await fail.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binari = '';
    const saizCebisan = 8192;
    for (let i = 0; i < bytes.length; i += saizCebisan) {
      binari += String.fromCharCode(...bytes.subarray(i, i + saizCebisan));
    }
    return `data:${fail.type || 'image/png'};base64,${btoa(binari)}`;
  }

  const padamQr = form.get('padam_qr') === '1';
  const failQr = form.get('qr_bayaran') as unknown as File | null;
  let qrBayaranUrl: string | null | undefined; // undefined = tak diubah
  if (padamQr) {
    qrBayaranUrl = null;
  } else if (failQr && failQr.size > 0) {
    qrBayaranUrl = await failKeDataUrl(failQr);
  }

  const padamLogo = form.get('padam_logo') === '1';
  const failLogo = form.get('logo_fail') as unknown as File | null;
  let logo_url = String(form.get('logo_url') || ''); // kekal nilai sedia ada (hidden field) kalau tiada perubahan
  if (padamLogo) {
    logo_url = '';
  } else if (failLogo && failLogo.size > 0) {
    logo_url = await failKeDataUrl(failLogo);
  }

  const padamTandatangan = form.get('padam_tandatangan') === '1';
  const failTandatangan = form.get('tandatangan_fail') as unknown as File | null;
  let tandatanganUrl: string | null | undefined; // undefined = tak diubah
  if (padamTandatangan) {
    tandatanganUrl = null;
  } else if (failTandatangan && failTandatangan.size > 0) {
    tandatanganUrl = await failKeDataUrl(failTandatangan);
  }

  const padamCop = form.get('padam_cop') === '1';
  const failCop = form.get('cop_fail') as unknown as File | null;
  let copUrl: string | null | undefined; // undefined = tak diubah
  if (padamCop) {
    copUrl = null;
  } else if (failCop && failCop.size > 0) {
    copUrl = await failKeDataUrl(failCop);
  }

  const kemaskini: Record<string, unknown> = {
    nama_klinik,
    alamat,
    no_telefon,
    nama_doktor,
    no_pendaftaran_klinik,
    logo_url,
    lokasi_lat: lokasiLat,
    lokasi_lng: lokasiLng,
    radius_meter: radiusMeter,
  };
  // Logo laman diubah/dipadam → buang versi bersih PDF yang lama supaya PDF tidak
  // terus memakai logo lama. (Versi bersih baharu perlu disediakan semula.)
  if (padamLogo || (failLogo && failLogo.size > 0)) kemaskini.logo_pdf_url = null;
  if (qrBayaranUrl !== undefined) kemaskini.qr_bayaran_url = qrBayaranUrl;
  if (tandatanganUrl !== undefined) kemaskini.tandatangan_doktor_url = tandatanganUrl;
  if (copUrl !== undefined) kemaskini.cop_klinik_url = copUrl;
  if (bilikRaw !== null) {
    const nb = /^[1-9]$/.test(String(bilikRaw).trim()) ? parseInt(String(bilikRaw).trim(), 10) : 0;
    if (nb >= 1 && nb <= BILIK_MAKS) kemaskini.bilangan_bilik = nb;
  }
  // Masa purata seorang pesakit (anggaran masa menunggu): hanya diubah bila borang menyertakan penanda.
  // Kosong = automatik (NULL); 1–60 = nilai; selain itu dibiarkan tak berubah.
  if (form.get('minit_seorang_hadir') === '1') {
    const mm = String(form.get('minit_seorang') ?? '').trim();
    if (mm === '') kemaskini.minit_seorang = null;
    else if (/^\d{1,2}$/.test(mm) && bacaMinitSeorang(mm) !== null) kemaskini.minit_seorang = parseInt(mm, 10);
  }
  // Suis "Bilik automatik": hanya diubah bila borang menyertakan penanda (borang lama/skrip lain tidak
  // menyentuhnya). Kotak tidak ditanda = mati.
  const autoDiminta = form.get('bilik_auto_hadir') === '1' ? form.get('bilik_auto') === '1' : null;
  if (autoDiminta !== null) kemaskini.bilik_auto = autoDiminta;
  // Perlu tahu sama ada suis baru dihidupkan sekarang (mati → hidup) sebelum simpan.
  let baruDihidupkan = false;
  if (autoDiminta === true) {
    try { baruDihidupkan = ((await db`SELECT bilik_auto FROM tetapan_klinik WHERE id = 1`)[0] as any)?.bilik_auto !== true; } catch { /* terbaik-usaha */ }
  }

  const lajur = Object.keys(kemaskini);
  const set = lajur.map((k, i) => `${k} = $${i + 1}`).join(', ');
  await db(`UPDATE tetapan_klinik SET ${set} WHERE id = 1`, lajur.map((k) => kemaskini[k]));
  kosongkanSimpananAnggaran();
  // Mod automatik: baru dihidupkan → beri bilik kepada doktor yang SUDAH Tanda Masuk hari ini; selain itu
  // hanya kira semula bilangan bilik (supaya doktor yang admin buang daripada bilik tidak diberi semula).
  if (autoDiminta === true) {
    try { if (baruDihidupkan) await segerakDoktorHadir(db); else await kiraBilikAuto(db); } catch { /* terbaik-usaha */ }
  }
  return c.redirect('/admin/tetapan');
});
