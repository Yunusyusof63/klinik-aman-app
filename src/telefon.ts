// Pengesahan & format no. telefon untuk pendaftaran pesakit dan butang
// WhatsApp "terima kasih" di senarai admin.
//
// Nombor pengirim WhatsApp (nombor klinik) — mesej terima kasih menyebut
// nombor ini supaya pesakit tahu daripada siapa mesej itu dan boleh balas.
export const NO_WA_KLINIK = '60146334300';
export const NO_WA_KLINIK_PAPAR = '014-633 4300';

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
