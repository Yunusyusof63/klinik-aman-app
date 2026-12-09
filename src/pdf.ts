import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage } from 'pdf-lib';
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
  const page = doc.addPage([lebarMuka, 560]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 520;
  const draw = (text: string, opts2: { size?: number; f?: typeof font; x?: number; color?: ReturnType<typeof rgb>; center?: boolean } = {}) => {
    const size = opts2.size ?? 11;
    const f = opts2.f ?? font;
    let x = opts2.x ?? 40;
    if (opts2.center) {
      const w = f.widthOfTextAtSize(text, size);
      x = (lebarMuka - w) / 2;
    }
    page.drawText(text, { x, y, size, font: f, color: opts2.color ?? rgb(0.05, 0.05, 0.05) });
    y -= size + 8;
  };

  const logo = await embedLogoKlinik(doc, opts.tetapan);
  if (logo) y = lukisLogoKlinik(page, logo, lebarMuka, y);

  draw(opts.tetapan.nama_klinik, { size: 16, f: bold, color: rgb(0.06, 0.32, 0.2), center: true });
  draw(opts.tetapan.alamat, { size: 9, color: rgb(0.35, 0.35, 0.35), center: true });
  if (opts.tetapan.no_telefon) draw(`Tel: ${opts.tetapan.no_telefon}`, { size: 9, color: rgb(0.35, 0.35, 0.35), center: true });
  y -= 10;
  draw('RESIT RASMI', { size: 13, f: bold, center: true });
  y -= 4;
  draw(`No. Resit: ${opts.noResit}`);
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
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  // Logo klinik di bahagian atas (sama seperti resit). Muka surat dipanjangkan
  // seukuran logo supaya ruang cop/tandatangan di bawah tidak terpotong.
  const logo = await embedLogoKlinik(doc, opts.tetapan);
  const tambahan = logo ? LOGO_TINGGI + 6 : 0;
  const page = doc.addPage([595, 420 + tambahan]); // A5 landscape-ish
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 380 + tambahan;
  const draw = (text: string, opts2: { size?: number; f?: typeof font; x?: number; color?: ReturnType<typeof rgb>; center?: boolean } = {}) => {
    const size = opts2.size ?? 11;
    const f = opts2.f ?? font;
    let x = opts2.x ?? 50;
    if (opts2.center) {
      const w = f.widthOfTextAtSize(text, size);
      x = (595 - w) / 2;
    }
    page.drawText(text, { x, y, size, font: f, color: opts2.color ?? rgb(0.05, 0.05, 0.05) });
    y -= size + 10;
  };

  if (logo) y = lukisLogoKlinik(page, logo, 595, y);

  draw(opts.tetapan.nama_klinik, { size: 16, f: bold, color: rgb(0.06, 0.32, 0.2), center: true });
  draw(opts.tetapan.alamat, { size: 9, color: rgb(0.35, 0.35, 0.35), center: true });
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
