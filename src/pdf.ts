import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import type { TetapanKlinik } from './db';

// Cuba benamkan logo klinik ke dalam PDF — terima URL data: (base64) atau
// URL luaran biasa. Jika gagal (tiada logo, URL rosak, format tak disokong),
// pulangkan null senyap sahaja supaya resit/sijil tetap dijana tanpa logo.
async function embedLogo(doc: PDFDocument, logoUrl: string | undefined | null): Promise<PDFImage | null> {
  if (!logoUrl) return null;
  try {
    let bytes: Uint8Array;
    let mime = '';
    if (logoUrl.startsWith('data:')) {
      const padanan = logoUrl.match(/^data:([^;]+);base64,(.*)$/);
      if (!padanan) return null;
      mime = padanan[1];
      const binari = atob(padanan[2]);
      bytes = new Uint8Array(binari.length);
      for (let i = 0; i < binari.length; i++) bytes[i] = binari.charCodeAt(i);
    } else {
      const res = await fetch(logoUrl);
      if (!res.ok) return null;
      mime = res.headers.get('content-type') || '';
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    if (mime.includes('png') || (bytes[0] === 0x89 && bytes[1] === 0x50)) {
      return await doc.embedPng(bytes);
    }
    if (mime.includes('jpeg') || mime.includes('jpg') || (bytes[0] === 0xff && bytes[1] === 0xd8)) {
      return await doc.embedJpg(bytes);
    }
    return null;
  } catch (e) {
    return null;
  }
}

// Logo klinik untuk dokumen PDF (resit dan sijil cuti sakit): satu tempat sahaja
// supaya kedua-dua dokumen SENTIASA sama rupa dan saiz.
// Utamakan logo_pdf_url (versi bersih: tanpa bingkai/kotak, latar telus). Jika
// tiada atau tak boleh dibenamkan, guna logo_url asal. Tiada penyahkodan imej
// dibuat di sini — hanya benam terus — supaya CPU Worker kekal ringan.
const LOGO_TINGGI = 54;
// Logo sudah memuatkan nama klinik, jadi bila ada logo nama klinik dalam bentuk
// teks TIDAK dilukis lagi (elak dua nama bertindih). Halaman dipendekkan seukuran
// baris nama (saiz 16 + jarak baris) supaya ruang bawah kekal sama.
const BARIS_NAMA_RESIT = 16 + 8;
const BARIS_NAMA_SIJIL = 16 + 10;

async function embedLogoKlinik(doc: PDFDocument, tetapan: TetapanKlinik): Promise<PDFImage | null> {
  const bersih = await embedLogo(doc, tetapan.logo_pdf_url);
  if (bersih) return bersih;
  return embedLogo(doc, tetapan.logo_url);
}

// Lukis logo di tengah-atas; pulangkan nilai y baharu untuk teks seterusnya.
function lukisLogoKlinik(page: PDFPage, logo: PDFImage, lebarMuka: number, y: number): number {
  const logoW = (logo.width / logo.height) * LOGO_TINGGI;
  page.drawImage(logo, { x: (lebarMuka - logoW) / 2, y: y - LOGO_TINGGI + 14, width: logoW, height: LOGO_TINGGI });
  return y - LOGO_TINGGI - 6;
}

// No. siri di penjuru ATAS KANAN (label kecil kelabu + nombor tebal). Gaya sama
// untuk resit ("No. Resit") dan sijil cuti sakit ("No. Sijil").
function lukisNoSiri(page: PDFPage, label: string, nombor: string, font: PDFFont, bold: PDFFont, jidarKanan: number): void {
  if (!nombor) return;
  const kanan = page.getWidth() - jidarKanan;
  const atas = page.getHeight();
  const wLabel = font.widthOfTextAtSize(label, 8);
  page.drawText(label, { x: kanan - wLabel, y: atas - 30, size: 8, font, color: rgb(0.45, 0.45, 0.45) });
  const wNo = bold.widthOfTextAtSize(nombor, 13);
  page.drawText(nombor, { x: kanan - wNo, y: atas - 45, size: 13, font: bold, color: rgb(0.06, 0.32, 0.2) });
}

// Alamat klinik: ikut baris yang ditaip di kotak Tetapan (Enter = baris baharu) dan
// bungkus baris yang terlalu panjang supaya tak melimpah keluar kertas.
const LEBAR_ALAMAT_RESIT = 300;
const LEBAR_ALAMAT_SIJIL = 420;
const SAIZ_ALAMAT = 9;
const JARAK_ALAMAT = 4; // jarak antara baris alamat (lebih rapat daripada baris biasa)

function pecahAlamat(alamat: string | null | undefined, font: PDFFont, lebarMaks: number): string[] {
  const hasil: string[] = [];
  for (const mentah of String(alamat || '').split(/\r?\n/)) {
    const baris = mentah.trim();
    if (!baris) continue;
    let semasa = '';
    for (const perkataan of baris.split(/\s+/)) {
      const calon = semasa ? semasa + ' ' + perkataan : perkataan;
      if (semasa && font.widthOfTextAtSize(calon, SAIZ_ALAMAT) > lebarMaks) {
        hasil.push(semasa);
        semasa = perkataan;
      } else {
        semasa = calon;
      }
    }
    if (semasa) hasil.push(semasa);
  }
  return hasil;
}

// Ruang tambahan (pt) yang diperlukan oleh baris alamat kedua dan seterusnya.
function ruangAlamatTambahan(bil: number): number {
  return Math.max(0, bil - 1) * (SAIZ_ALAMAT + JARAK_ALAMAT);
}

export async function buatResitPdf(opts: {
  tetapan: TetapanKlinik;
  noResit: string;
  nama: string;
  jumlahRm: number;
  kaedah: string;
  tarikh: string;
}): Promise<Uint8Array> {
  const lebarMuka = 420;
  const doc = await PDFDocument.create();
  const logo = await embedLogoKlinik(doc, opts.tetapan);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const barisAlamat = pecahAlamat(opts.tetapan.alamat, font, LEBAR_ALAMAT_RESIT);
  const tinggiHalaman = (logo ? 560 - BARIS_NAMA_RESIT : 560) + ruangAlamatTambahan(barisAlamat.length);
  const page = doc.addPage([lebarMuka, tinggiHalaman]);
  let y = tinggiHalaman - 40;
  const draw = (text: string, opts2: { size?: number; f?: typeof font; x?: number; color?: ReturnType<typeof rgb>; center?: boolean; gap?: number } = {}) => {
    const size = opts2.size ?? 11;
    const f = opts2.f ?? font;
    let x = opts2.x ?? 40;
    if (opts2.center) {
      const w = f.widthOfTextAtSize(text, size);
      x = (lebarMuka - w) / 2;
    }
    page.drawText(text, { x, y, size, font: f, color: opts2.color ?? rgb(0.05, 0.05, 0.05) });
    y -= size + (opts2.gap ?? 8);
  };

  lukisNoSiri(page, 'No. Resit', opts.noResit, font, bold, 40);
  if (logo) y = lukisLogoKlinik(page, logo, lebarMuka, y);
  else {
    y -= 22; // tanpa logo: turunkan sedikit supaya nama klinik tak bertembung dengan no. siri
    draw(opts.tetapan.nama_klinik, { size: 16, f: bold, color: rgb(0.06, 0.32, 0.2), center: true });
  }
  barisAlamat.forEach((b, i) => draw(b, { size: SAIZ_ALAMAT, color: rgb(0.35, 0.35, 0.35), center: true, gap: i < barisAlamat.length - 1 ? JARAK_ALAMAT : undefined }));
  if (opts.tetapan.no_telefon) draw(`Tel: ${opts.tetapan.no_telefon}`, { size: 9, color: rgb(0.35, 0.35, 0.35), center: true });
  y -= 10;
  draw('RESIT RASMI', { size: 13, f: bold, center: true });
  y -= 4;
  draw(`Tarikh: ${opts.tarikh}`);
  draw(`Nama Pesakit: ${opts.nama}`);
  draw(`Kaedah Bayaran: ${opts.kaedah}`);
  y -= 6;
  draw(`Jumlah Dibayar: RM ${opts.jumlahRm.toFixed(2)}`, { size: 13, f: bold, color: rgb(0.06, 0.32, 0.2) });
  y -= 20;
  draw('Terima kasih atas kunjungan anda.', { size: 9, color: rgb(0.4, 0.4, 0.4), center: true });
  y -= 4;
  draw('Resit ini dijana secara komputer.', { size: 8, color: rgb(0.55, 0.55, 0.55), center: true });

  return doc.save();
}

export async function buatSijilMcPdf(opts: {
  tetapan: TetapanKlinik;
  namaPesakit: string;
  noKp: string;
  tarikhMula: string;
  tarikhAkhir: string;
  bilanganHari: number;
  catatan: string;
  namaDoktor: string;
  tarikhCetak: string;
  noSijil?: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  // Logo klinik di bahagian atas (sama seperti resit). Muka surat dipanjangkan
  // seukuran logo supaya ruang cop/tandatangan di bawah tidak terpotong.
  const logo = await embedLogoKlinik(doc, opts.tetapan);
  // Dengan logo: ruang logo tolak baris nama (tak dilukis). Tanpa logo: ruang kecil supaya nama klinik tak bertembung dengan no. siri.
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const barisAlamat = pecahAlamat(opts.tetapan.alamat, font, LEBAR_ALAMAT_SIJIL);
  const tambahan = (logo ? LOGO_TINGGI + 6 - BARIS_NAMA_SIJIL : 22) + ruangAlamatTambahan(barisAlamat.length);
  const page = doc.addPage([595, 420 + tambahan]); // A5 landscape-ish
  let y = 380 + tambahan;
  const draw = (text: string, opts2: { size?: number; f?: typeof font; x?: number; color?: ReturnType<typeof rgb>; center?: boolean; gap?: number } = {}) => {
    const size = opts2.size ?? 11;
    const f = opts2.f ?? font;
    let x = opts2.x ?? 50;
    if (opts2.center) {
      const w = f.widthOfTextAtSize(text, size);
      x = (595 - w) / 2;
    }
    page.drawText(text, { x, y, size, font: f, color: opts2.color ?? rgb(0.05, 0.05, 0.05) });
    y -= size + (opts2.gap ?? 10);
  };

  lukisNoSiri(page, 'No. Sijil', opts.noSijil || '', font, bold, 50);
  if (logo) y = lukisLogoKlinik(page, logo, 595, y);
  else {
    y -= 22;
    draw(opts.tetapan.nama_klinik, { size: 16, f: bold, color: rgb(0.06, 0.32, 0.2), center: true });
  }
  barisAlamat.forEach((b, i) => draw(b, { size: SAIZ_ALAMAT, color: rgb(0.35, 0.35, 0.35), center: true, gap: i < barisAlamat.length - 1 ? JARAK_ALAMAT : undefined }));
  if (opts.tetapan.no_pendaftaran_klinik) draw(`No. Pendaftaran: ${opts.tetapan.no_pendaftaran_klinik}`, { size: 9, color: rgb(0.35, 0.35, 0.35), center: true });
  y -= 10;
  draw('SIJIL CUTI SAKIT', { size: 15, f: bold, center: true });
  y -= 14;
  draw(`Nama Pesakit: ${opts.namaPesakit}`);
  if (opts.noKp) draw(`No. K/P: ${opts.noKp}`);
  draw(`Tempoh Cuti: ${opts.tarikhMula}  hingga  ${opts.tarikhAkhir}  (${opts.bilanganHari} hari)`);
  if (opts.catatan) draw(`Catatan: ${opts.catatan}`);
  y -= 20;
  draw(`Tarikh Dikeluarkan: ${opts.tarikhCetak}`);

  // Ruang untuk cop klinik & tandatangan doktor sebelum garisan tandatangan
  const tandatangan = await embedLogo(doc, opts.tetapan.tandatangan_doktor_url);
  const cop = await embedLogo(doc, opts.tetapan.cop_klinik_url);
  const yGarisan = y - 55;

  if (tandatangan) {
    const tH = 34;
    const tW = (tandatangan.width / tandatangan.height) * tH;
    page.drawImage(tandatangan, { x: 350 + (140 - tW) / 2, y: yGarisan + 6, width: tW, height: tH });
  }
  if (cop) {
    const cH = 65;
    const cW = (cop.width / cop.height) * cH;
    page.drawImage(cop, { x: 350 - cW - 15, y: yGarisan - 12, width: cW, height: cH, opacity: 0.88 });
  }

  y = yGarisan;
  draw('.....................................', { x: 350 });
  draw(opts.namaDoktor || 'Doktor', { x: 350, f: bold });
  draw('Doktor Bertugas', { x: 350, size: 9, color: rgb(0.4, 0.4, 0.4) });

  return doc.save();
}
