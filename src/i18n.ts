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
  'Pautan ni khas untuk ': 'This link is just for ',
  ' sahaja — buka terus kenal dia, TAK minta isi borang lagi, terus boleh tekan butang dapatkan no. giliran. Hantar sekali pada pelanggan (WhatsApp/SMS), dia simpan & guna semula untuk setiap lawatan akan datang.': ' — open it and it recognizes them directly, does NOT ask to fill the form again, they can go straight to getting a queue number. Send it to the patient once (WhatsApp/SMS); they save it & reuse it for every future visit.',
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

  // ===== Admin: log masuk =====
  'Log Masuk Admin': 'Admin Login',
  'Nama Staff (kosongkan jika admin utama)': 'Staff Name (leave blank if main admin)',
  'Kata Laluan': 'Password',
  'Log Masuk': 'Log In',
  'Nama / kata laluan salah. Sila cuba lagi.': 'Incorrect name / password. Please try again.',
  'Tiada Akses': 'No Access',
  'Hanya admin utama boleh akses panel ini.': 'Only the main admin can access this panel.',

  // ===== Admin: dashboard utama =====
  'Tunda ': 'Postpone ',
  '? Dia akan dimasukkan semula ke hujung senarai menunggu.': '? They will be put back to the end of the waiting list.',
  '& Menu Penuh': '& Full Menu',
  'ditunda': 'postponed',
  ' minit lagi)': ' minutes away)',
  'Senarai Menunggu Penuh (': 'Full Waiting List (',
  'Admin': 'Admin',
  'Rekod Rawatan': 'Treatment Records',

  // ===== Admin: senarai & butiran pelanggan =====

  // ===== Admin: staff =====
  'Admin — Staff': 'Admin — Staff',
  'Tambah Akaun Staff': 'Add Staff Account',
  'Akaun staff berjaya ditambah.': 'Staff account added successfully.',
  'Nama staff tu dah wujud. Guna nama lain.': 'That staff name already exists. Use a different name.',
  'Nama Staff': 'Staff Name',
  'Tambah Staff': 'Add Staff',
  'Senarai Akaun Staff': 'Staff Account List',
  'Tiada akaun staff lagi.': 'No staff accounts yet.',
  '(nyahaktif)': '(inactive)',
  'Nyahaktifkan': 'Deactivate',
  'Aktifkan': 'Activate',
  'Set Semula Kata Laluan': 'Reset Password',
  'Kata laluan baru': 'New password',
  'Padam akaun ': 'Delete account ',
  'Padam ': 'Delete ',

  // ===== Admin: akaun klinik =====
  'Akaun Klinik — Untung Rugi': 'Clinic Account — Profit & Loss',
  'Pilih Bulan': 'Select Month',
  'Jumlah Pendapatan': 'Total Income',
  'Jumlah Perbelanjaan': 'Total Expenses',
  'Untung Bersih': 'Net Profit',
  'Rugi Bersih': 'Net Loss',
  'Tambah Perbelanjaan': 'Add Expense',
  'Tarikh': 'Date',
  'Kategori': 'Category',
  'Sewa': 'Rent',
  'Utiliti': 'Utilities',
  'Gaji': 'Salary',
  'Ubat / Bekalan': 'Medicine / Supplies',
  'Lain-lain': 'Others',
  'Keterangan': 'Description',
  'Jumlah (RM)': 'Amount (RM)',
  'Pendapatan Bulan Ini': "This Month's Income",
  'Perbelanjaan Bulan Ini': "This Month's Expenses",
  'Resit': 'Receipt',
  'Tiada pendapatan direkodkan bulan ini.': 'No income recorded this month.',
  'Tiada perbelanjaan direkodkan bulan ini.': 'No expenses recorded this month.',
  'Padam perbelanjaan ini?': 'Delete this expense?',

  // ===== Admin: doktor =====
  'Tambah Doktor': 'Add Doctor',
  'Nama Doktor': 'Doctor Name',
  'No. Pendaftaran (pilihan)': 'Registration No. (optional)',
  'Waktu Mula Syif (pilihan)': 'Shift Start Time (optional)',
  'Waktu Akhir Syif (pilihan)': 'Shift End Time (optional)',
  'Isi waktu syif supaya sistem boleh cadangkan doktor ini secara automatik bila jana sijil cuti sakit ikut waktu. Kosongkan jika tak perlu.': "Fill in shift hours so the system can automatically suggest this doctor when generating a sick leave certificate based on time. Leave blank if not needed.",
  'Senarai Doktor': 'Doctor List',
  'Tiada doktor didaftarkan lagi.': 'No doctors registered yet.',
  'Syif: ': 'Shift: ',

  // ===== Admin: stok ubat =====
  'Tambah Ubat': 'Add Medicine',
  'Nama Ubat': 'Medicine Name',
  'Kuantiti': 'Quantity',
  'Unit (cth: biji, botol, tiub)': 'Unit (e.g: pcs, bottle, tube)',
  'Nota (pilihan)': 'Note (optional)',
  'Senarai Stok Ubat': 'Medicine Stock List',
  'Cari nama ubat...': 'Search medicine name...',
  'Tiada ubat didaftarkan lagi.': 'No medicine registered yet.',
  'Kemaskini': 'Update',
  'Jual/guna': 'Sell/use',
  'Jual/Guna': 'Sell/Use',
  'Rekod jualan/penggunaan ': 'Record sale/use of ',
  '? Stok akan dikurangkan.': '? Stock will be reduced.',

  // ===== Admin: pembekal =====
  'Tambah Pembekal': 'Add Supplier',
  'Nama Syarikat': 'Company Name',
  'Nama Kenalan (pilihan)': 'Contact Name (optional)',
  'No. Telefon (pilihan)': 'Phone No. (optional)',
  'Alamat (pilihan)': 'Address (optional)',
  'Barang Dibekalkan (pilihan)': 'Items Supplied (optional)',
  'Senarai Pembekal': 'Supplier List',
  'Cari nama syarikat...': 'Search company name...',
  'Tiada pembekal didaftarkan lagi.': 'No suppliers registered yet.',
  'Bekalan: ': 'Supply: ',
  'Pautan Scan: ': 'Scan Link: ',
  '📲 Kongsi Pautan ke WhatsApp': '📲 Share Link via WhatsApp',

  // ===== Admin: bekalan ubat (resit pembekal) =====
  'Bekalan Ubat': 'Medicine Supply',
  'Kongsi pautan khas pembekal (lihat di halaman ': "Share the supplier's special link (see the ",
  ') supaya mereka boleh imbas & hantar resit terus dari sini.': ' page) so they can scan & send receipts directly from here.',
  'Tiada resit pembekal dihantar lagi.': 'No supplier receipts submitted yet.',
  'Lihat': 'View',
  'Menunggu Pengesahan': 'Awaiting Confirmation',
  'Disahkan': 'Confirmed',
  'Ditolak': 'Rejected',
  'Semak Bekalan Ubat': 'Review Medicine Supply',
  'Semak Item (betulkan jika perlu sebelum sahkan)': 'Check Items (correct if needed before confirming)',
  'Nama Barang': 'Item Name',
  'Unit': 'Unit',
  'Jumlah: ': 'Total: ',
  'Harga Baris Ini (RM, pilihan)': 'This Line Price (RM, optional)',
  'Jumlah Keseluruhan Dibayar (RM)': 'Total Amount Paid (RM)',
  'Lepas sahkan: stok ubat akan ditambah ikut kuantiti di atas, dan jumlah ini direkod secara auto dalam Akaun Klinik (perbelanjaan — Ubat/Bekalan).': 'After confirming: medicine stock will be added according to the quantity above, and this amount will be automatically recorded in Clinic Account (expenses — Medicine/Supplies).',
  '✅ Sahkan & Rekod Stok': '✅ Confirm & Record Stock',
  'Tolak Resit Ini': 'Reject This Receipt',
  'Tolak resit ini? Stok TIDAK akan dikemaskini.': 'Reject this receipt? Stock will NOT be updated.',
  'Nota pembekal: ': "Supplier's note: ",

  // ===== Admin: kehadiran =====
  'Kehadiran Staff': 'Staff Attendance',
  'Kehadiran disahkan guna GPS — staff mesti berada dalam ': 'Attendance verified using GPS — staff must be within ',
  'm dari klinik.': 'm of the clinic.',
  'Lokasi klinik belum ditetapkan — pergi Tetapan Klinik untuk aktifkan semakan GPS. Buat masa ini, lokasi GPS tetap direkod tapi tidak disekat.': "Clinic location not yet set — go to Clinic Settings to enable GPS verification. For now, GPS location is still recorded but not restricted.",
  'Admin Utama': 'Main Admin',
  'Tiada rekod': 'No record',
  'Masuk': 'In',
  'Keluar': 'Out',
  'Mencari lokasi...': 'Finding location...',
  'Peranti ini tidak menyokong GPS. Sila guna peranti lain.': 'This device does not support GPS. Please use another device.',
  'Gagal dapatkan lokasi GPS peranti anda. Sila benarkan akses lokasi dan cuba lagi.': 'Failed to get your device GPS location. Please allow location access and try again.',
  'Lokasi anda terlalu jauh dari klinik. Sila berada berhampiran klinik untuk tanda kehadiran.': 'Your location is too far from the clinic. Please be near the clinic to record attendance.',

  // ===== Admin: rekod perubatan =====
  'Untuk menambah rekod bagi lawatan hari ini, gunakan butang "Rekod Perubatan" di kad "Sedang Dilayan" atau di Senarai Pelanggan.': 'To add a record for today\'s visit, use the "Medical Record" button on the "Being Served" card or in the Patient List.',
  'Cari nama pesakit...': 'Search patient name...',
  'Tiada rekod perubatan lagi.': 'No medical records yet.',
  'Rawatan: ': 'Treatment: ',
  'Rekod lawatan tidak dijumpai.': 'Visit record not found.',
  'Kembali ke Admin': 'Back to Admin',
  'Pesakit: ': 'Patient: ',
  'Lawatan: #': 'Visit: #',
  'Diagnosis': 'Diagnosis',
  'Rawatan': 'Treatment',
  'Catatan (pilihan)': 'Notes (optional)',
  'Simpan Rekod': 'Save Record',

  // ===== Admin: bayaran & resit =====
  'Rekod Bayaran': 'Record Payment',
  'Kaedah Bayaran': 'Payment Method',
  'Tunai': 'Cash',
  'Online Banking': 'Online Banking',
  'Kad': 'Card',
  'E-Wallet': 'E-Wallet',
  'Jana Resit': 'Generate Receipt',
  'Resit Berjaya Dijana': 'Receipt Generated Successfully',
  'No. Resit: ': 'Receipt No.: ',
  '📲 Hantar Resit ke WhatsApp Pelanggan': "📲 Send Receipt to Patient's WhatsApp",
  'Lihat / Muat Turun Resit (PDF)': 'View / Download Receipt (PDF)',
  'Kembali ke Dashboard': 'Back to Dashboard',
  'Resit tidak dijumpai.': 'Receipt not found.',

  // ===== Admin: sijil cuti sakit (MC) =====
  'Nama Pesakit': 'Patient Name',
  'No. Kad Pengenalan (pilihan)': 'IC Number (optional)',
  'Tarikh Mula Cuti': 'Leave Start Date',
  'Bilangan Hari': 'Number of Days',
  '(dicadangkan ikut waktu semasa)': '(suggested based on current time)',
  '(lalai — tetapan klinik)': '(default — clinic setting)',
  'Jana Sijil (PDF)': 'Generate Certificate (PDF)',
  'Urus Senarai Doktor': 'Manage Doctor List',
  'Sijil Cuti Sakit': 'Sick Leave Certificate',

  // ===== Admin: tetapan klinik =====
  'No. Pendaftaran Klinik': 'Clinic Registration No.',
  'URL Logo (pilihan)': 'Logo URL (optional)',
  'QR Bayaran Bank/DuitNow klinik — ini akan dipaparkan kepada pelanggan di skrin mereka bila lawatan ditandakan "Selesai", supaya mereka boleh scan terus guna aplikasi bank untuk bayar.': 'Clinic Bank/DuitNow Payment QR — this will be shown to patients on their screen when a visit is marked "Done", so they can scan directly using their banking app to pay.',
  'Tukar Gambar QR': 'Change QR Image',
  'Muat Naik Gambar QR': 'Upload QR Image',
  'Padam QR sedia ada': 'Delete existing QR',
  'Lokasi GPS klinik (untuk semak kehadiran staff — staff kena berada berdekatan klinik untuk tanda Masuk/Keluar).': "Clinic GPS location (for verifying staff attendance — staff must be near the clinic to record In/Out).",
  'Latitud': 'Latitude',
  'Longitud': 'Longitude',
  '📍 Guna Lokasi GPS Semasa (berdiri di klinik)': '📍 Use Current GPS Location (standing at the clinic)',
  'Radius Dibenarkan (meter)': 'Allowed Radius (meters)',
  'Peranti ini tidak menyokong GPS.': 'This device does not support GPS.',
  'Gagal dapatkan lokasi GPS. Sila benarkan akses lokasi di telefon/pelayar anda.': 'Failed to get GPS location. Please allow location access on your phone/browser.',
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
