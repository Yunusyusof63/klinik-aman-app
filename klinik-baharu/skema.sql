-- Skema pangkalan data MyKlinik (Neon Postgres) — untuk klinik BAHARU yang kosong.
-- Dijana daripada pangkalan data produksi pada 2026-12-10 (struktur sahaja, TIADA data pesakit).
-- Cara guna: lihat PANDUAN-KLINIK-BAHARU.md. Jalankan SEKALI pada pangkalan data klinik baharu
-- (BUKAN pada pangkalan data klinik yang sedang beroperasi).

BEGIN;

-- ---------- Doktor & akaun ----------
CREATE TABLE doktor (
  id serial PRIMARY KEY,
  nama text NOT NULL,
  no_pendaftaran text DEFAULT '',
  aktif boolean NOT NULL DEFAULT true,
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  syif_mula time,
  syif_akhir time
);

CREATE TABLE admin_klinik (            -- akaun admin utama (pemilik); satu baris
  id serial PRIMARY KEY,
  kata_laluan_hash text NOT NULL
);

CREATE TABLE admin_staff (             -- akaun staf / doktor
  id serial PRIMARY KEY,
  nama text NOT NULL UNIQUE,
  kata_laluan_hash text NOT NULL,
  aktif boolean NOT NULL DEFAULT true,
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  doktor_id integer REFERENCES doktor(id) ON DELETE SET NULL,
  no_telefon text,   -- tidak digunakan lagi (kata laluan staf ditetapkan admin); dikekalkan supaya sama dengan produksi
  izin text          -- bahagian yang dibenarkan untuk staf (senarai dipisah koma); NULL = lalai
);

CREATE TABLE admin_sesi (
  token text PRIMARY KEY,
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  staff_id integer REFERENCES admin_staff(id)
);

-- ---------- Tetapan klinik (satu baris, id = 1) ----------
CREATE TABLE tetapan_klinik (
  id integer PRIMARY KEY DEFAULT 1 CONSTRAINT single_row CHECK (id = 1),
  nama_klinik text NOT NULL DEFAULT 'MyKlinik',
  alamat text NOT NULL DEFAULT '',
  no_telefon text DEFAULT '',
  logo_url text DEFAULT '',
  nama_doktor text DEFAULT 'Dr.',
  no_pendaftaran_klinik text DEFAULT '',
  lokasi_lat double precision,
  lokasi_lng double precision,
  radius_meter integer NOT NULL DEFAULT 200,
  qr_bayaran_url text,
  doktor_hadir boolean NOT NULL DEFAULT true,
  doktor_tiada_sejak timestamptz,
  doktor_dijangka_tiba timestamptz,
  tandatangan_doktor_url text,
  cop_klinik_url text,
  vapid_public text,
  vapid_private text,
  telegram_bot_token text,
  telegram_bot_username text,
  telegram_rahsia text,
  no_wa_klinik text,
  logo_pdf_url text,
  bilangan_bilik smallint NOT NULL DEFAULT 1 CONSTRAINT tetapan_klinik_bilangan_bilik_check CHECK (bilangan_bilik >= 1 AND bilangan_bilik <= 9),
  bilik_auto boolean NOT NULL DEFAULT false,
  minit_seorang smallint CONSTRAINT tetapan_klinik_minit_seorang_check CHECK (minit_seorang IS NULL OR (minit_seorang >= 1 AND minit_seorang <= 60))
);
INSERT INTO tetapan_klinik (id) VALUES (1);   -- baris kosong; nama klinik dll. diisi melalui Tetapan Klinik

-- ---------- Pesakit & giliran ----------
CREATE TABLE pesakit_profil (
  id serial PRIMARY KEY,
  token text NOT NULL UNIQUE,
  nama text NOT NULL,
  no_kp text DEFAULT '',
  alamat text DEFAULT '',
  no_telefon text NOT NULL UNIQUE,
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  telegram_chat_id text
);
CREATE INDEX idx_profil_token ON pesakit_profil (token);

CREATE TABLE pesakit_giliran (
  id serial PRIMARY KEY,
  no_giliran integer NOT NULL,
  nama text NOT NULL,
  no_telefon text NOT NULL,
  status text NOT NULL DEFAULT 'menunggu',
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  dipanggil_pada timestamptz,
  selesai_pada timestamptz,
  no_kp text DEFAULT '',
  alamat text DEFAULT '',
  profil_id integer REFERENCES pesakit_profil(id),
  ditunda_pada timestamptz,
  jangkaan_tiba_minit integer,
  notif_token text,
  bilik smallint CONSTRAINT pesakit_giliran_bilik_check CHECK (bilik >= 1 AND bilik <= 9),
  doktor_panggil integer REFERENCES doktor(id) ON DELETE SET NULL
);
CREATE INDEX idx_giliran_dicipta ON pesakit_giliran (dicipta_pada);
CREATE INDEX idx_giliran_status ON pesakit_giliran (status);
CREATE UNIQUE INDEX pesakit_giliran_notif_token ON pesakit_giliran (notif_token) WHERE notif_token IS NOT NULL;
CREATE UNIQUE INDEX pesakit_giliran_bilik_unik ON pesakit_giliran (bilik, ((((dicipta_pada AT TIME ZONE 'Asia/Kuala_Lumpur') - interval '07:00:00'))::date)) WHERE status = 'dipanggil' AND bilik IS NOT NULL;

CREATE TABLE giliran_kaunter (
  tarikh date PRIMARY KEY,
  seterusnya integer NOT NULL DEFAULT 0
);

CREATE TABLE bilik_doktor (
  tarikh date NOT NULL,
  bilik smallint NOT NULL CONSTRAINT bilik_doktor_bilik_check CHECK (bilik >= 1 AND bilik <= 9),
  doktor_id integer NOT NULL REFERENCES doktor(id) ON DELETE CASCADE,
  dikemaskini_pada timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tarikh, bilik)
);

CREATE TABLE temujanji (
  id serial PRIMARY KEY,
  nama text NOT NULL,
  no_telefon text NOT NULL,
  tarikh date NOT NULL,
  masa time NOT NULL,
  doktor_id integer REFERENCES doktor(id) ON DELETE SET NULL,
  catatan text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'dijadual',
  giliran_id integer,
  dicipta_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX temujanji_tarikh_idx ON temujanji (tarikh, masa);

-- ---------- Notifikasi pesakit ----------
CREATE TABLE notif_langganan (
  id serial PRIMARY KEY,
  giliran_id integer NOT NULL,
  jenis text NOT NULL,
  endpoint text,
  p256dh text,
  auth text,
  chat_id text,
  bahasa text NOT NULL DEFAULT 'bm',
  dicipta_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notif_langganan_giliran ON notif_langganan (giliran_id);
CREATE UNIQUE INDEX notif_langganan_push_uniq ON notif_langganan (giliran_id, endpoint) WHERE jenis = 'push';
CREATE UNIQUE INDEX notif_langganan_tg_uniq ON notif_langganan (giliran_id, chat_id) WHERE jenis = 'telegram';

CREATE TABLE wa_dihantar (               -- butang WhatsApp yang sudah ditekan (jadi merah)
  kunci text PRIMARY KEY,
  dihantar_pada timestamptz NOT NULL DEFAULT now()
);

-- ---------- Rekod, MC, bayaran ----------
CREATE TABLE rekod_perubatan (
  id serial PRIMARY KEY,
  giliran_id integer NOT NULL UNIQUE REFERENCES pesakit_giliran(id),
  diagnosis text DEFAULT '',
  rawatan text DEFAULT '',
  catatan text DEFAULT '',
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  dikemaskini_pada timestamptz NOT NULL DEFAULT now(),
  tarikh_susulan date
);

CREATE TABLE sijil_mc (
  id serial PRIMARY KEY,
  giliran_id integer REFERENCES pesakit_giliran(id),
  nama_pesakit text NOT NULL,
  no_kp text DEFAULT '',
  tarikh_mula date NOT NULL,
  tarikh_akhir date NOT NULL,
  bilangan_hari integer NOT NULL,
  catatan text DEFAULT '',
  nama_doktor text DEFAULT '',
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  doktor_id integer REFERENCES doktor(id),
  token uuid NOT NULL DEFAULT gen_random_uuid(),
  no_sijil text
);
CREATE UNIQUE INDEX sijil_mc_token_key ON sijil_mc (token);
CREATE UNIQUE INDEX sijil_mc_no_sijil_uniq ON sijil_mc (no_sijil) WHERE no_sijil IS NOT NULL;

CREATE TABLE panel_syarikat (
  id serial PRIMARY KEY,
  nama text NOT NULL,
  nota text NOT NULL DEFAULT '',
  aktif boolean NOT NULL DEFAULT true,
  dicipta_pada timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX panel_syarikat_nama_uniq ON panel_syarikat (lower(nama));

CREATE TABLE bayaran (
  id serial PRIMARY KEY,
  giliran_id integer REFERENCES pesakit_giliran(id),
  jumlah_rm numeric(10,2) NOT NULL,
  kaedah text DEFAULT 'tunai',
  no_resit text NOT NULL UNIQUE,
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  panel_id integer REFERENCES panel_syarikat(id),
  no_jaminan text,
  panel_dibayar_pada timestamptz
);
CREATE INDEX bayaran_panel_idx ON bayaran (panel_id) WHERE panel_id IS NOT NULL;

-- ---------- Stok, supplier, perbelanjaan ----------
CREATE TABLE stok_ubat (
  id serial PRIMARY KEY,
  nama_ubat text NOT NULL,
  kuantiti integer NOT NULL DEFAULT 0,
  unit text NOT NULL DEFAULT 'biji',
  nota text DEFAULT '',
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  dikemaskini_pada timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE supplier (
  id serial PRIMARY KEY,
  nama_syarikat text NOT NULL,
  nama_kenalan text DEFAULT '',
  no_telefon text DEFAULT '',
  alamat text DEFAULT '',
  barang_dibekalkan text DEFAULT '',
  nota text DEFAULT '',
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  token text UNIQUE
);

CREATE TABLE pembekalan (
  id serial PRIMARY KEY,
  supplier_id integer NOT NULL REFERENCES supplier(id),
  items_json text NOT NULL,
  jumlah_rm numeric,
  gambar_resit text,
  status text NOT NULL DEFAULT 'menunggu',
  nota text DEFAULT '',
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  disahkan_pada timestamptz
);

CREATE TABLE perbelanjaan (
  id serial PRIMARY KEY,
  tarikh date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur'))::date,
  kategori text NOT NULL DEFAULT 'lain-lain',
  keterangan text NOT NULL,
  jumlah_rm numeric(10,2) NOT NULL,
  dicipta_pada timestamptz NOT NULL DEFAULT now()
);

-- ---------- Kehadiran staf ----------
CREATE TABLE kehadiran (
  id serial PRIMARY KEY,
  staff_id integer REFERENCES admin_staff(id),
  nama_staff text NOT NULL,
  tarikh date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur'))::date,
  masa_masuk timestamptz,
  masa_keluar timestamptz,
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  masuk_lat double precision,
  masuk_lng double precision,
  keluar_lat double precision,
  keluar_lng double precision,
  UNIQUE (nama_staff, tarikh)
);

-- ---------- Log aktiviti ----------
CREATE TABLE log_aktiviti (
  id bigserial PRIMARY KEY,
  masa timestamptz NOT NULL DEFAULT now(),
  pelaku text NOT NULL,
  tindakan text NOT NULL,
  butiran text NOT NULL DEFAULT ''
);
CREATE INDEX log_aktiviti_masa_idx ON log_aktiviti (masa DESC);

-- ---------- Suara panggilan & diagnostik ----------
CREATE TABLE suara_cache (
  kunci text PRIMARY KEY,
  mp3_b64 text NOT NULL,
  dicipta timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE suara_log (
  id serial PRIMARY KEY,
  masa timestamptz NOT NULL DEFAULT now(),
  pilihan text NOT NULL,
  ok boolean NOT NULL,
  mesej text
);

CREATE TABLE diag_tiket (
  id bigserial PRIMARY KEY,
  giliran_id integer NOT NULL,
  acara text NOT NULL,
  butiran text NOT NULL DEFAULT '',
  ua text NOT NULL DEFAULT '',
  dicipta_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX diag_tiket_giliran ON diag_tiket (giliran_id, id);

CREATE TABLE diag_paparan (
  id bigserial PRIMARY KEY,
  dicipta_pada timestamptz NOT NULL DEFAULT now(),
  sesi text,
  acara text,
  butiran text,
  ua text
);

-- ---------- Kehadiran staf berdaftar (halaman /hadir tanpa log masuk admin) ----------
CREATE TABLE staf_hadir (
  id serial PRIMARY KEY,
  nama text NOT NULL,
  no_telefon text NOT NULL,
  aktif boolean NOT NULL DEFAULT true,
  dicipta_pada timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX staf_hadir_telefon_uniq ON staf_hadir (no_telefon);
CREATE UNIQUE INDEX staf_hadir_nama_uniq ON staf_hadir (lower(nama));
CREATE TABLE staf_hadir_peranti (
  token_hash text PRIMARY KEY,
  staf_id integer NOT NULL REFERENCES staf_hadir(id) ON DELETE CASCADE,
  dicipta_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX staf_hadir_peranti_staf ON staf_hadir_peranti (staf_id);

-- ---------- Percubaan percuma (kosong = klinik sebenar, tiada had) ----------
-- Untuk klinik percubaan: INSERT INTO percubaan (tamat, hubungi) VALUES ('2027-01-11', '019-269 6865');
-- lalu tetapkan kod rahsia pemilik sistem:  node buat-kod-pembekal.mjs "KodRahsia"  (jalankan UPDATE yang dicetak).
-- Tarikh tamat ditukar oleh pemilik sistem di halaman /percubaan (perlu kod rahsia), atau terus dengan
-- UPDATE percubaan SET tamat = '2027-02-11'. Selepas tarikh tamat semua halaman dikunci (kecuali log masuk,
-- Sandaran Data dan /percubaan). Padam baris (atau butang "Jadikan klinik tetap") untuk membuang had.
CREATE TABLE percubaan (
  id integer PRIMARY KEY DEFAULT 1 CONSTRAINT percubaan_satu_baris CHECK (id = 1),
  tamat date NOT NULL,
  hubungi text NOT NULL DEFAULT '',
  kod_hash text                              -- hash kod rahsia pemilik sistem (halaman /percubaan)
);

COMMIT;
