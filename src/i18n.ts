import type { Context } from 'hono';
import { getCookie } from './auth';

export type Lang = 'bm' | 'en';

// Baca pilihan bahasa pelawat (cookie "bahasa"). Default Bahasa Malaysia
// kalau belum pernah tukar — ini SELARAS dengan keputusan Yunus: simpan
// pilihan (bukan reset setiap kali), supaya sekali tukar ke English, ia
// kekal untuk pelawat tu (sehingga dia tukar balik).
export function getLang(c: Context): Lang {
  const kod = getCookie(c, 'bahasa');
  return kod === 'en' ? 'en' : 'bm';
}

// Kamus terjemahan: Bahasa Malaysia (teks asal dalam kod) -> English.
// Pendekatan "teks-asal-sebagai-kunci" sengaja dipilih supaya setiap baris
// kod cuma perlu dibalut dengan t(lang, "...") tanpa perlu cipta & jejak
// nama kunci berasingan untuk beratus-ratus string. Kalau satu frasa tiada
// dalam kamus (cth. terlepas pandang), ia akan jatuh balik papar BM —
// selamat, tak pernah pecah/kosong.
const KAMUS: Record<string, string> = {
  // ===== Umum / Navigasi =====
  'Kembali': 'Back',
  'Kembali ke Senarai Pelanggan': 'Back to Patient List',
  'Log keluar': 'Log out',
  'Tetapan Klinik': 'Clinic Settings',
  'Paparan': 'Display',
  'Akaun Klinik': 'Clinic Account',
  'Staff': 'Staff',
  'Kehadiran': 'Attendance',
  'Senarai Pelanggan': 'Patient List',
  'Doktor': 'Doctor',
  'Stok Ubat': 'Medicine Stock',
  'Bekalan Ubat (Resit Pembekal)': 'Medicine Supply (Supplier Receipts)',
  'Pembekal': 'Supplier',
  'Rekod Perubatan': 'Medical Records',
  'Menu': 'Menu',
  'Menu Penuh': 'Full Menu',
  'Lihat Semua': 'View All',
  'Lihat Semua ›': 'View All ›',
  'Simpan': 'Save',
  'Batal': 'Cancel',
  'Hantar': 'Submit',
  'Tambah': 'Add',
  'Padam': 'Delete',
  'Edit': 'Edit',
  'Cari': 'Search',
  'Tiada': 'None',
  'Pilihan': 'Optional',

  // ===== Dashboard admin =====
  'Selamat Datang, Admin': 'Welcome, Admin',
  'Sistem Pengurusan Klinik': 'Clinic Management System',
  'Ringkasan klinik hari ini': "Today's clinic summary",
  'Pesakit Hari Ini': "Today's Patients",
  'Menunggu': 'Waiting',
  'Sedang Dilayan': 'Being Served',
  'Sedang Dirawat': 'Being Treated',
  'Selesai': 'Done',
  'Pengurusan Giliran': 'Queue Management',
  'Tiada Pesakit Menunggu': 'No Patients Waiting',
  'Panggil Seterusnya': 'Call Next',
  'Tiada pesakit dalam giliran hari ini.': 'No patients in queue today.',
  'Tandakan di bawah ↓': 'Mark below ↓',
  'Panggil': 'Call',
  'Menu Pengurusan': 'Management Menu',
  'Pesakit': 'Patients',
  'Pendaftaran': 'Registration',
  'Giliran': 'Queue',
  'Doktor & Staf': 'Doctor & Staff',
  'Temujanji': 'Appointments',
  'Akan datang': 'Coming soon',
  'Farmasi': 'Pharmacy',
  'Laporan': 'Reports',
  'Utama': 'Home',
  'Profil': 'Profile',
  'Senarai Menunggu Penuh': 'Full Waiting List',
  'Sedang Dilayan — Tindakan Lanjut': 'Being Served — More Actions',
  'Tiada pesakit menunggu.': 'No patients waiting.',
  'Tiada pesakit sedang dilayan.': 'No patient currently being served.',
  'Tandakan Selesai': 'Mark as Done',
  'Tunda (Belum Sampai)': 'Postpone (Not Arrived Yet)',
  'Rekod Bayaran / Resit': 'Record Payment / Receipt',
  'Jana Sijil Cuti Sakit': 'Generate Sick Leave Certificate',
  'Pecahan Status Hari Ini': "Today's Status Breakdown",
  'Sedang Dilayan (': 'Being Served (',
  'Senarai Menunggu (': 'Waiting List (',

  // ===== Senarai / Butiran Pelanggan =====
  'Cari nama / no. telefon / no. K/P': 'Search name / phone no. / IC no.',
  'Tiada pelanggan dijumpai.': 'No patients found.',
  'lawatan': 'visit(s)',
  'No. K/P: ': 'IC No.: ',
  'No. Telefon: ': 'Phone No.: ',
  'Alamat: ': 'Address: ',
  'Daftar sejak: ': 'Registered since: ',
  'Pautan Peribadi Pelanggan': "Patient's Personal Link",
  'Hantar via WhatsApp': 'Send via WhatsApp',
  'Sejarah Lawatan (': 'Visit History (',
  'Tiada rekod lawatan lagi.': 'No visit records yet.',
  'Lihat/Edit Rekod': 'View/Edit Record',
  'Tambah Rekod': 'Add Record',
  'Diagnosis: ': 'Diagnosis: ',
  'Pelanggan tidak dijumpai.': 'Patient not found.',

  // ===== Borang giliran (pelanggan) =====
  'Ambil Nombor Giliran': 'Get Queue Number',
  'Dah pernah daftar? Guna ': 'Already registered? Use your ',
  'pautan peribadi': 'personal link',
  ' yang diberi masa daftar dulu — tak payah isi borang ini lagi.': ' given when you first registered — no need to fill this form again.',
  'Pendaftaran Pantas — Scan IC': 'Quick Registration — Scan IC',
  'Snap gambar MyKad (depan) untuk auto isi nama, no. K/P & alamat. Boleh skip dan isi manual.': "Snap a photo of your MyKad (front) to auto-fill name, IC no. & address. You can skip and fill in manually.",
  'Gambar MyKad (Depan — nama, no. K/P & alamat)': 'MyKad Photo (Front — name, IC no. & address)',
  'Nama Penuh': 'Full Name',
  'No. Kad Pengenalan': 'IC Number',
  'Alamat': 'Address',
  'No. Telefon': 'Phone Number',
  'Jangkaan sampai klinik (pilihan)': 'Expected arrival at clinic (optional)',
  'Sudah berada di klinik / tidak pasti': 'Already at clinic / not sure',
  '≈15 minit lagi': '≈15 minutes away',
  '≈30 minit lagi': '≈30 minutes away',
  '≈45 minit lagi': '≈45 minutes away',
  '≈1 jam lagi': '≈1 hour away',
  'Dapatkan Nombor Giliran': 'Get Queue Number',
  'Lihat giliran semasa': 'View current queue',
  'Sedang mengimbas IC...': 'Scanning IC...',
  'Imbasan selesai (': 'Scan complete (',
  '). Sila semak & betulkan jika perlu.': '). Please check & correct if needed.',
  'Hanya ': 'Only ',
  ' dikesan. ': ' detected. ',
  ' TIDAK dikesan — sila isi manual & semak semua field dengan teliti.': ' NOT detected — please fill manually & check all fields carefully.',
  'Tiada maklumat dikesan. Sila isi manual. [': 'No information detected. Please fill manually. [',
  'Imbasan gagal, sila isi secara manual.': 'Scan failed, please fill in manually.',
  'nama': 'name',
  'no. K/P': 'IC no.',
  'alamat': 'address',

  // ===== Kad giliran / status =====
  'Giliran Digital': 'Digital Queue',
  'Nombor Giliran Anda': 'Your Queue Number',
  'Sila tekan butang ini:': 'Please press this button:',
  '✅ Sahkan No Giliran ': '✅ Confirm Queue No. ',
  'Baki Sebelum Anda': 'Remaining Before You',
  'Status': 'Status',
  'Bayaran': 'Payment',
  'Jumlah perlu dibayar: ': 'Amount to pay: ',
  '🏦 Bayar Guna Bank (Papar QR)': '🏦 Pay via Bank (Show QR)',
  'Buka aplikasi bank anda → Scan QR → Masukkan jumlah bayaran.': 'Open your banking app → Scan QR → Enter the payment amount.',
  '⚠️ AMARAN: JANGAN TUTUP SKRIN INI ⚠️': '⚠️ WARNING: DO NOT CLOSE THIS SCREEN ⚠️',
  'Nombor giliran anda disahkan ✅ — biarkan skrin ini terbuka sehingga dipanggil.': 'Your queue number is confirmed ✅ — leave this screen open until called.',
  '🔔 Giliran anda hampir tiba — sila bergerak ke klinik sekarang!': '🔔 Your turn is almost here — please head to the clinic now!',
  'Anda masih ada giliran aktif hari ini — tekan untuk lihat nombor & status semasa.': 'You still have an active queue today — tap to view your current number & status.',
  '📋 Lihat No Giliran Saya': '📋 View My Queue Number',
  'Hai, ': 'Hi, ',
  ' 👋': ' 👋',
  'Tiada giliran aktif sekarang.': 'No active queue right now.',
  '📋 Dapatkan No Giliran': '📋 Get Queue Number',
  'Terima kasih, ': 'Thank you, ',
  ' — biarkan skrin ini terbuka sehingga giliran anda tiba.': ' — leave this screen open until your turn arrives.',
  '⭐ Penting — Simpan Pautan Peribadi Anda': '⭐ Important — Save Your Personal Link',
  'Pautan ini khas untuk anda sahaja. Lawatan akan datang, terus buka pautan ini — ': 'This link is just for you. For future visits, simply open this link — ',
  'tak payah isi borang lagi': 'no need to fill the form again',
  ', terus boleh tekan dapatkan no. giliran.': ', you can go straight to getting your queue number.',
  '💬 Simpan ke WhatsApp Saya': '💬 Save to My WhatsApp',
  'Pautan tidak sah. Sila daftar semula di ': 'Invalid link. Please register again at ',
  'sini': 'here',
  'Giliran Saya': 'My Queue',
  'Nombor Giliran': 'Queue Number',
  'Status Giliran': 'Queue Status',
  'Tidak Dijumpai': 'Not Found',
  'Rekod tidak dijumpai.': 'Record not found.',
  'Resit Tidak Dijumpai': 'Receipt Not Found',
  'Resit tidak dijumpai atau pautan tidak sah.': 'Receipt not found or invalid link.',

  // ===== Papan paparan awam (TV/skrin giliran) =====
  'SEDANG DIPANGGIL': 'NOW CALLING',
  'SENARAI MENUNGGU': 'WAITING LIST',
  'Tiada giliran menunggu': 'No queue waiting',
};

export function t(lang: Lang, teksBm: string): string {
  if (lang !== 'en') return teksBm;
  return KAMUS[teksBm] ?? teksBm;
}

// Butang/pautan tukar bahasa (dipaparkan di ribbon header setiap muka surat).
// balikKe: path semasa (supaya lepas tukar, redirect balik ke page yang sama).
export function butangTukarBahasa(lang: Lang, balikKe: string): string {
  const b = escapeAttr(balikKe);
  return `<div class="lang-toggle">
    <a href="/bahasa/bm?balik=${b}" class="${lang === 'bm' ? 'aktif' : ''}">BM</a>
    <span>/</span>
    <a href="/bahasa/en?balik=${b}" class="${lang === 'en' ? 'aktif' : ''}">EN</a>
  </div>`;
}

function escapeAttr(value: string): string {
  return encodeURIComponent(value);
}
