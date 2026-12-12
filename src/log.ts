import { sql } from './db';
import type { Env } from './db';

// Log aktiviti: siapa melakukan apa dan bila (pemilik sahaja boleh melihatnya).
// Tidak menyimpan kata laluan, data borang atau maklumat pesakit — hanya jenis tindakan
// dan rujukan ringkas (cth. nombor rekod). Kegagalan menulis log TIDAK boleh
// menggagalkan tindakan sebenar, jadi semua ralat ditelan.
const HAD_PELAKU = 80;
const HAD_TINDAKAN = 120;
const HAD_BUTIRAN = 300;
// Had cubaan log masuk gagal yang dicatat sejam, supaya serangan meneka kata laluan
// tidak memenuhi jadual.
const HAD_GAGAL_SEJAM = 200;

export const TINDAKAN_LOG_GAGAL = 'Cubaan log masuk gagal';

export async function catatLog(env: Env, pelaku: string, tindakan: string, butiran = ''): Promise<void> {
  try {
    const db = sql(env);
    const p = String(pelaku || '?').slice(0, HAD_PELAKU);
    const t = String(tindakan).slice(0, HAD_TINDAKAN);
    const b = String(butiran || '').slice(0, HAD_BUTIRAN);
    if (t === TINDAKAN_LOG_GAGAL) {
      await db`INSERT INTO log_aktiviti (pelaku, tindakan, butiran)
               SELECT ${p}, ${t}, ${b}
               WHERE (SELECT COUNT(*) FROM log_aktiviti WHERE tindakan = ${TINDAKAN_LOG_GAGAL} AND masa > now() - interval '1 hour') < ${HAD_GAGAL_SEJAM}`;
    } else {
      await db`INSERT INTO log_aktiviti (pelaku, tindakan, butiran) VALUES (${p}, ${t}, ${b})`;
    }
  } catch {
    /* log tak boleh gagalkan tindakan sebenar */
  }
}

// Tindakan POST di bawah /admin yang dicatat secara automatik (padanan laluan → label).
// Tindakan berkala bervolum tinggi (panggil/selesai/tunda pesakit, tanda masuk/keluar
// doktor dan staf, butang WhatsApp, ujian suara) sengaja TIDAK dicatat.
export const LABEL_TINDAKAN: Array<[RegExp, string]> = [
  [/^\/admin\/tetapan$/, 'Tetapan klinik disimpan'],
  [/^\/admin\/tetapan\/wa$/, 'Nombor WhatsApp klinik dikemas kini'],
  [/^\/admin\/tetapan\/telegram$/, 'Bot Telegram disambung'],
  [/^\/admin\/tetapan\/telegram\/putus$/, 'Bot Telegram diputuskan'],
  [/^\/admin\/kehadiran\/lokasi$/, 'Lokasi GPS klinik ditetapkan'],
  [/^\/admin\/tetapan\/staf-hadir\/tambah$/, 'Staf kehadiran ditambah'],
  [/^\/admin\/tetapan\/staf-hadir\/(\d+)\/aktif$/, 'Staf kehadiran diaktif/nyahaktifkan'],
  [/^\/admin\/tetapan\/staf-hadir\/(\d+)\/peranti$/, 'Telefon staf kehadiran diset semula'],
  [/^\/admin\/tetapan\/staf-hadir\/(\d+)\/padam$/, 'Staf kehadiran dipadam'],
  [/^\/admin\/staff$/, 'Akaun staf ditambah'],
  [/^\/admin\/staff\/(\d+)\/nyahaktif$/, 'Akaun staf dinyahaktifkan'],
  [/^\/admin\/staff\/(\d+)\/aktifkan$/, 'Akaun staf diaktifkan'],
  [/^\/admin\/staff\/(\d+)\/doktor$/, 'Pautan akaun doktor staf diubah'],
  [/^\/admin\/staff\/(\d+)\/padam$/, 'Akaun staf dipadam'],
  [/^\/admin\/staff\/(\d+)\/reset$/, 'Kata laluan staf ditukar'],
  [/^\/admin\/staff\/(\d+)\/akses$/, 'Akses bahagian staf diubah'],
  [/^\/admin\/doktor$/, 'Doktor ditambah'],
  [/^\/admin\/doktor\/(\d+)\/nyahaktif$/, 'Doktor dinyahaktifkan'],
  [/^\/admin\/doktor\/(\d+)\/aktifkan$/, 'Doktor diaktifkan'],
  [/^\/admin\/doktor\/(\d+)\/padam$/, 'Doktor dipadam'],
  [/^\/admin\/akaun$/, 'Perbelanjaan ditambah'],
  [/^\/admin\/akaun\/(\d+)\/padam$/, 'Perbelanjaan dipadam'],
  [/^\/admin\/temujanji$/, 'Temujanji dibuat'],
  [/^\/admin\/temujanji\/(\d+)$/, 'Temujanji dikemas kini'],
  [/^\/admin\/temujanji\/(\d+)\/batal$/, 'Temujanji dibatalkan'],
  [/^\/admin\/temujanji\/(\d+)\/hadir$/, 'Temujanji ditandakan hadir'],
  [/^\/admin\/ubat$/, 'Ubat ditambah'],
  [/^\/admin\/ubat\/(\d+)\/kemaskini$/, 'Stok ubat dikemas kini'],
  [/^\/admin\/ubat\/(\d+)\/jual$/, 'Ubat dijual (stok ditolak)'],
  [/^\/admin\/ubat\/(\d+)\/padam$/, 'Ubat dipadam'],
  [/^\/admin\/supplier$/, 'Pembekal ditambah'],
  [/^\/admin\/supplier\/(\d+)\/padam$/, 'Pembekal dipadam'],
  [/^\/admin\/pembekalan\/(\d+)\/sahkan$/, 'Bekalan ubat disahkan'],
  [/^\/admin\/pembekalan\/(\d+)\/tolak$/, 'Bekalan ubat ditolak'],
  [/^\/admin\/rekod\/(\d+)$/, 'Rekod perubatan dikemas kini'],
  [/^\/admin\/bayaran\/(\d+)$/, 'Bayaran direkodkan'],
  [/^\/admin\/panel$/, 'Panel/syarikat ditambah'],
  [/^\/admin\/panel\/(\d+)\/nyahaktif$/, 'Panel/syarikat dinyahaktifkan'],
  [/^\/admin\/panel\/(\d+)\/aktifkan$/, 'Panel/syarikat diaktifkan'],
  [/^\/admin\/panel\/(\d+)\/padam$/, 'Panel/syarikat dipadam'],
  [/^\/admin\/panel\/bil\/(\d+)\/bayar$/, 'Bil panel ditandakan dibayar'],
  [/^\/admin\/panel\/bil\/(\d+)\/belum$/, 'Bil panel dibatalkan sebagai dibayar'],
  [/^\/admin\/panel\/(\d+)\/bayar-semua$/, 'Semua bil panel bulan dipilih ditandakan dibayar'],
  [/^\/admin\/mc\/(\d+)$/, 'Sijil cuti sakit dikeluarkan'],
];

// Cari label bagi satu laluan POST; kembalikan null jika tidak perlu dicatat.
export function labelTindakan(path: string): { tindakan: string; butiran: string } | null {
  for (const [re, tindakan] of LABEL_TINDAKAN) {
    const m = path.match(re);
    if (m) return { tindakan, butiran: m[1] ? `rujukan #${m[1]}` : '' };
  }
  return null;
}
