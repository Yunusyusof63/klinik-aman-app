// Sandaran data (muat turun) untuk pemilik klinik.
// Jadual dan lajur dikesan daripada pangkalan data supaya jadual baharu turut masuk
// sandaran. Rahsia (kata laluan, token sesi, kunci bot, kunci push) TIDAK dimasukkan.

// Jadual yang tidak dimasukkan: akaun admin, sesi log masuk, cache suara, diagnostik
// dan langganan notifikasi peranti (semuanya boleh dijana semula atau bersifat rahsia).
export const JADUAL_DIKECUALI = new Set([
  'admin_klinik', 'admin_sesi', 'staf_hadir_peranti', 'suara_cache', 'suara_log', 'diag_tiket', 'diag_paparan', 'notif_langganan',
]);

// Lajur rahsia yang dibuang walaupun jadualnya dimasukkan.
export const LAJUR_RAHSIA_TEPAT = new Set(['pesakit_giliran.notif_token', 'pesakit_profil.token', 'supplier.token', 'admin_staff.no_telefon', 'staf_hadir.no_telefon']);
const LAJUR_RAHSIA_POLA = /hash|rahsia|bot_token|private|^auth$|^p256dh$|^endpoint$/i;

export function lajurRahsia(jadual: string, lajur: string): boolean {
  return LAJUR_RAHSIA_TEPAT.has(`${jadual}.${lajur}`) || LAJUR_RAHSIA_POLA.test(lajur);
}

export type SkemaSandaran = Map<string, string[]>;

// Bina skema (jadual → lajur dibenarkan) daripada hasil information_schema.columns.
export function binaSkema(baris: Array<{ table_name: string; column_name: string }>): SkemaSandaran {
  const skema: SkemaSandaran = new Map();
  for (const b of baris) {
    const j = String(b.table_name);
    const l = String(b.column_name);
    if (JADUAL_DIKECUALI.has(j) || lajurRahsia(j, l)) continue;
    if (!skema.has(j)) skema.set(j, []);
    skema.get(j)!.push(l);
  }
  // Jadual yang semua lajurnya rahsia tiada gunanya dalam sandaran.
  for (const [j, lajur] of [...skema]) if (lajur.length === 0) skema.delete(j);
  return skema;
}

const petikIdent = (s: string) => '"' + s.replace(/"/g, '""') + '"';
export const HAD_BARIS_JADUAL = 100000;

// Pertanyaan SELECT bagi satu jadual (nama datang dari information_schema, bukan input pengguna).
export function pertanyaanJadual(jadual: string, lajur: string[]): string {
  return `SELECT ${lajur.map(petikIdent).join(', ')} FROM ${petikIdent(jadual)} LIMIT ${HAD_BARIS_JADUAL + 1}`;
}

// Nama mesra pengguna untuk jadual yang dikenali (selebihnya guna nama jadual).
export const NAMA_MESRA: Record<string, string> = {
  pesakit_profil: 'Pesakit',
  pesakit_giliran: 'Giliran pesakit',
  rekod_perubatan: 'Rekod perubatan',
  sijil_mc: 'Sijil cuti sakit',
  bayaran: 'Bayaran dan resit',
  perbelanjaan: 'Perbelanjaan',
  stok_ubat: 'Stok ubat',
  supplier: 'Pembekal',
  pembekalan: 'Bekalan ubat',
  temujanji: 'Temujanji',
  doktor: 'Doktor',
  admin_staff: 'Akaun staf (tanpa kata laluan)',
  kehadiran: 'Kehadiran staf',
  staf_hadir: 'Senarai staf kehadiran (tanpa no. telefon)',
  tetapan_klinik: 'Tetapan klinik',
  log_aktiviti: 'Log aktiviti',
  panel_syarikat: 'Panel / syarikat',
};
export const namaMesra = (j: string) => NAMA_MESRA[j] || j;

// Nilai → teks CSV. Sel yang bermula dengan = @ tab atau +/- diikuti bukan digit diawali
// tanda ' supaya tidak dijalankan sebagai formula bila dibuka dalam Excel/Sheets
// (nama pesakit datang daripada borang awam).
export function selCsv(nilai: unknown): string {
  if (nilai === null || nilai === undefined) return '';
  let s = nilai instanceof Date ? nilai.toISOString() : typeof nilai === 'object' ? JSON.stringify(nilai) : String(nilai);
  if (/^[=@\t\r]/.test(s) || /^[+-](?!\d)/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function binaCsv(lajur: string[], baris: Array<Record<string, unknown>>): string {
  const kepala = lajur.map(selCsv).join(',');
  const isi = baris.map((r) => lajur.map((l) => selCsv(r[l])).join(','));
  return '﻿' + [kepala, ...isi].join('\r\n') + '\r\n';
}

export const tarikhFail = (d = new Date()) => new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 10);
