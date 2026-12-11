# Panduan: Pasang MyKlinik untuk klinik BAHARU

Prinsip: **satu klinik = satu set sendiri** (Worker + pangkalan data + domain). Data pesakit
setiap klinik terasing sepenuhnya. Klinik yang sedang beroperasi (MyKlinik) **tidak disentuh**.

Skema dalam `skema.sql` disahkan sama dengan pangkalan data produksi pada 2026-12-10
(lajur, kekangan, indeks). Ia **struktur sahaja — tiada data pesakit**. Jika ciri baharu menambah
lajur/jadual pada masa depan, kemas kini `skema.sql` serentak.

## Yang diperlukan untuk setiap klinik
- 1 projek Neon (pangkalan data) — projek baharu, bukan projek klinik lain
- 1 Worker Cloudflare (nama unik, cth. `klinik-bayu-app`)
- 1 domain/subdomain sendiri (cth. `klinikbayu.namadomain.com`) — elak `*.workers.dev` supaya nama akaun tidak terdedah
- 1 salinan repo GitHub (cth. `klinik-bayu-app`)

## Langkah (anggaran 30–45 minit)
1. **Neon** — buat projek baharu (kawasan sama dengan klinik lain, cth. Singapore).
   Buka *SQL Editor* → tampal seluruh `skema.sql` → Run. Mesti berjaya tanpa ralat.
2. **Kata laluan admin utama** — pada komputer yang ada Node.js:
   `node klinik-baharu/buat-kata-laluan.mjs "KataLaluanKuat123"` → salin baris `INSERT INTO admin_klinik …`
   yang dicetak → jalankan di SQL Editor Neon klinik baharu. (Kata laluan tidak disimpan di mana-mana;
   hanya hash masuk ke pangkalan data.) Guna kata laluan lain daripada klinik lain.
3. **GitHub** — salin repo ini ke repo baharu (Use this template / fork / salin fail).
   Dalam repo baharu: ubah `name = "..."` dan `APP_NAME = "..."` dalam `wrangler.toml`
   kepada nama Worker klinik baharu dan nama klinik.
4. **Cloudflare** — *Workers & Pages → Create → Import a repository* → pilih repo baharu
   (branch `main`). Selepas Worker wujud: *Settings → Variables and Secrets* → tambah **secret**
   `DATABASE_URL` = *connection string* projek Neon klinik baharu (pilih yang "pooled"/biasa dari Neon;
   jangan guna connection string klinik lain). Pengikatan AI (`[ai]`) sudah ada dalam `wrangler.toml`.
5. **Domain** — *Settings → Domains & Routes → Add → Custom domain* → masukkan subdomain klinik.
   Matikan `workers.dev` jika dipaparkan. Tunggu sijil SSL aktif (beberapa minit).
6. **Log masuk pertama** — buka `https://<domain>/admin` → masukkan kata laluan langkah 2.
   Pergi **Tetapan Klinik**: isi nama klinik, alamat, telefon, logo, lokasi (untuk kehadiran staf),
   nombor WhatsApp klinik. Kunci notifikasi (VAPID) dijana sendiri oleh aplikasi pada kali pertama diperlukan.
7. **Doktor & staf** — tambah doktor (panel Doktor), kemudian akaun staf. Panel/Syarikat: tambah
   syarikat panel jika ada (mula kosong).
8. **Uji sebelum dibuka kepada pesakit** — ambil satu nombor giliran ujian sendiri, panggil, selesaikan,
   keluarkan resit, buka Log Aktiviti dan Sandaran Data. Padam data ujian dengan pasti **sebelum** klinik
   mula guna sebenar (atau buat projek Neon baharu semula jika mahu bersih sepenuhnya).

## Perlu diingat
- **Jangan** guna semula `DATABASE_URL`, kata laluan atau token Telegram klinik lain.
- Setiap klinik ialah pengawal data peribadi sendiri (PDPA): semak teks **Notis Privasi** (`/privasi`)
  dengan penasihat klinik tersebut. Teks itu umum, bukan nasihat undang-undang.
- Kemas kini kod: ubahan pada repo MyKlinik (nama repo kekal `klinik-aman-app`) perlu disalin ke repo setiap klinik. Untuk 2–3 klinik
  ini boleh diurus; jika lebih ramai, versi satu-sistem-banyak-klinik (multi-tenant) lebih sesuai
  tetapi memerlukan penulisan semula besar — jangan dibuat sebelum perlu.
- Neon hanya menyimpan sejarah pemulihan 24 jam: minta pemilik klinik memuat turun **Sandaran Data**
  (menu pemilik) secara berkala.
- WhatsApp automatik dan bayaran dalam talian belum ada (perlukan akaun masing-masing klinik).
