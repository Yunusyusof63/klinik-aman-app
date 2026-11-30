import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { TetapanKlinik } from './db';

export async function buatResitPdf(opts: {
  tetapan: TetapanKlinik;
  noResit: string;
  nama: string;
  jumlahRm: number;
  kaedah: string;
  tarikh: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 520]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 480;
  const draw = (text: string, opts2: { size?: number; f?: typeof font; x?: number; color?: ReturnType<typeof rgb> } = {}) => {
    page.drawText(text, {
      x: opts2.x ?? 40,
      y,
      size: opts2.size ?? 11,
      font: opts2.f ?? font,
      color: opts2.color ?? rgb(0.05, 0.05, 0.05),
    });
    y -= (opts2.size ?? 11) + 8;
  };

  draw(opts.tetapan.nama_klinik, { size: 16, f: bold, color: rgb(0.06, 0.32, 0.2) });
  draw(opts.tetapan.alamat, { size: 9, color: rgb(0.35, 0.35, 0.35) });
  if (opts.tetapan.no_telefon) draw(`Tel: ${opts.tetapan.no_telefon}`, { size: 9, color: rgb(0.35, 0.35, 0.35) });
  y -= 10;
  draw('RESIT RASMI', { size: 13, f: bold });
  y -= 4;
  draw(`No. Resit: ${opts.noResit}`);
  draw(`Tarikh: ${opts.tarikh}`);
  draw(`Nama Pesakit: ${opts.nama}`);
  draw(`Kaedah Bayaran: ${opts.kaedah}`);
  y -= 6;
  draw(`Jumlah Dibayar: RM ${opts.jumlahRm.toFixed(2)}`, { size: 13, f: bold, color: rgb(0.06, 0.32, 0.2) });
  y -= 20;
  draw('Terima kasih atas kunjungan anda.', { size: 9, color: rgb(0.4, 0.4, 0.4) });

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
  const page = doc.addPage([595, 420]); // A5 landscape-ish
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 380;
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
  y -= 30;
  draw('.....................................', { x: 350 });
  draw(opts.namaDoktor || 'Doktor', { x: 350, f: bold });
  draw('Doktor Bertugas', { x: 350, size: 9, color: rgb(0.4, 0.4, 0.4) });

  return doc.save();
}
