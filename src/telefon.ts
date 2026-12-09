// Pengesahan & format no. telefon untuk pendaftaran pesakit dan butang
// WhatsApp "terima kasih" di senarai admin.
//
// Nombor pengirim WhatsApp (nombor klinik) — mesej terima kasih menyebut
// nombor ini supaya pesakit tahu daripada siapa mesej itu dan boleh balas.
// Nilai lalai — digunakan selagi admin belum simpan senarai sendiri di
// Tetapan Klinik (lajur tetapan_klinik.no_wa_klinik masih kosong/NULL).
export const NO_WA_KLINIK = '60146334300';
export const NO_WA_KLINIK_PAPAR = '014-633 4300';
export const MAKS_NO_WA_KLINIK = 3;

// Format paparan untuk pesakit: 60146334300 -> 014-633 4300,
// 601123456789 -> 011-2345 6789, nombor luar negara -> +65....
export function formatNoPapar(wa: string): string {
  const d = String(wa || '').replace(/\D/g, '');
  if (!d.startsWith('60')) return '+' + d;
  const tempatan = '0' + d.slice(2);
  const awalan = tempatan.slice(0, 3);
  const baki = tempatan.slice(3);
  if (baki.length === 7) return `${awalan}-${baki.slice(0, 3)} ${baki.slice(3)}`;
  if (baki.length === 8) return `${awalan}-${baki.slice(0, 4)} ${baki.slice(4)}`;
  return `${awalan}-${baki}`;
}

// Baca senarai no. WhatsApp klinik daripada tetapan (digit sahaja, format wa.me).
// NULL (belum pernah disimpan) atau lajur belum wujud -> guna nombor lalai.
// Teks kosong (admin sengaja kosongkan) -> senarai kosong, mesej tak sebut nombor.
export async function muatNoWaKlinik(db: any): Promise<string[]> {
  try {
    const rows = await db`SELECT no_wa_klinik FROM tetapan_klinik WHERE id = 1`;
    const nilai = rows[0]?.no_wa_klinik;
    if (nilai === null || nilai === undefined) return [NO_WA_KLINIK];
    return String(nilai).split(',').map((x) => x.trim()).filter(Boolean).slice(0, MAKS_NO_WA_KLINIK);
  } catch (e) {
    return [NO_WA_KLINIK];
  }
}

// Semak kotak-kotak no. WhatsApp dalam borang Tetapan. Kotak kosong dilangkau;
// nombor sama disatukan. Pulang { nombor } jika semua sah, atau { ralat }.
export function semakNoWaKlinik(mentah: unknown[]): { nombor: string[]; ralat?: undefined } | { ralat: string; nombor?: undefined } {
  const nombor: string[] = [];
  for (const m of mentah.slice(0, MAKS_NO_WA_KLINIK)) {
    const teks = String(m ?? '').trim();
    if (!teks) continue;
    const wa = nomborWaSah(teks);
    if (!wa) return { ralat: teks.slice(0, 30) };
    if (!nombor.includes(wa)) nombor.push(wa);
  }
  return { nombor };
}

// Pulangkan nombor dalam format wa.me (digit sahaja, cth. 60123456789) jika
// nombor itu ialah telefon bimbit Malaysia yang sah (01x-xxxxxxx[x]) atau
// nombor antarabangsa dengan kod negara (+65...). Selain itu pulang null.
export function nomborWaSah(tel: unknown): string | null {
  const d = String(tel ?? '').trim().replace(/[\s\-().]/g, '');
  if (/^(?:\+?60|0)1\d{8,9}$/.test(d)) {
    const digit = d.replace(/\D/g, '');
    return digit.startsWith('60') ? digit : '60' + digit.slice(1);
  }
  if (/^\+(?!60)[1-9]\d{7,14}$/.test(d)) return d.slice(1);
  return null;
}

// Pulang mesej ralat (BM) jika nama atau no. telefon tak sah, selain itu null.
export function semakNamaTelefon(nama: unknown, tel: unknown): string | null {
  const n = String(nama ?? '').trim();
  if (n.length < 2 || !/\p{L}/u.test(n)) return 'Sila isi nama penuh anda.';
  if (!nomborWaSah(tel)) return 'Sila isi no. telefon bimbit yang sah, contoh 012-3456789.';
  return null;
}

// Nombor penghantar: telefon staf memilih sekali (disimpan dalam kuki di telefon
// itu) yang mana satu daripada nombor berdaftar ialah nombornya. Pilihan yang
// tak lagi berdaftar (cth. nombor sudah ditukar di Tetapan) jatuh balik ke
// nombor pertama. Senarai kosong -> null (mesej tak sebut nombor).
export function pilihPenghantar(senarai: string[], kuki?: string): string | null {
  if (kuki && senarai.includes(kuki)) return kuki;
  return senarai[0] ?? null;
}

// Hanya benarkan balik ke halaman admin sendiri (elak pautan lencongan luar).
export function balikAdminSelamat(balik: unknown): string {
  const b = String(balik ?? '');
  return /^\/admin(?:\/[A-Za-z0-9_\-\/?=&%.]*)?$/.test(b) && !b.includes('//') ? b : '/admin/pelanggan';
}
