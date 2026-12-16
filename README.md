# Tasmi Fila

Sertifikat: [pilihan RGB / CMYK untuk PDF digital dan cetak](docs/WARNA_SERTIFIKAT.md). Preview memakai RGB sebagai bawaan bila kolom mode warna belum tersedia. Jalankan migrasi `20261214000100_certificate_color_mode.sql` untuk menyimpan pilihan bawaan sekolah.

Input Guru: [konfirmasi pemberitahuan melalui wali kelas](docs/KONFIRMASI_INPUT_GURU.md) sebelum formulir Tasmi’ dibuka. Sudah dikabarkan melanjutkan; Belum atau Escape kembali ke dashboard. Tidak ada migrasi atau environment tambahan.

Dashboard Guru: [rincian empat nilai pada pengiriman terbaru](docs/DASHBOARD_GURU_NILAI.md). Fashohah, Tajwid, Kelancaran, dan Kompilasi tampil untuk catatan pending maupun terverifikasi, dengan tampilan dua kolom pada ponsel. Tidak ada migrasi atau environment tambahan.

Tambahan Admin: [Edit Nama Siswa dan Nama Ayah](docs/EDIT_NAMA_ADMIN.md) dari Monitoring untuk kedua status. Penyimpanan hanya mengubah dua nama dan memeriksa versi catatan. Tidak ada migrasi atau environment tambahan.

Fase 8, Fitur Tambahan 3: [logo sekolah pada halaman login](docs/FASE_8_TAMBAHAN_3.md). Logo login kini sama dengan logo pada sidebar Admin dan Guru.

Fase 8, Fitur Tambahan 2: [waktu ketik/dropdown, validasi dan pengujian](docs/FASE_8_TAMBAHAN_2.md). Guru bisa mengetik HH:mm atau memilih daftar; waktu tidak valid/bentrok mengunci tombol kirim. Tidak ada migrasi tambahan.

Fase 8, Fitur Tambahan 1: [penghitung global setelah PDF berhasil dibuat, Reset Nomor, SQL dan pengujian](docs/FASE_8_TAMBAHAN_1.md). Menggantikan nomor tetap per catatan: setiap pembuatan ulang memakai nomor berikutnya. Terapkan migrasi penghitung setelah migrasi penomoran Pembaruan 2.

Fase 8, Pembaruan 3: [logo sekolah pada sidebar Admin dan Guru](docs/FASE_8_PEMBARUAN_3.md). Inisial TF diganti dengan logo sekolah melalui Next/Image.

Fase 8, Pembaruan 2: [penomoran sertifikat dinamis, migrasi SQL, dan pengujian](docs/FASE_8_PEMBARUAN_2.md). Admin mengisi bagian tengah nomor surat; bulan Romawi/tahun mengikuti waktu pembuatan PDF dalam WIB. Skema nomor tetap untuk cetak ulang dari pembaruan awal telah digantikan Fitur Tambahan 1 di atas. Terapkan migrasi Pembaruan 2 setelah migrasi Nama Ayah.

Fase 8, Pembaruan 1: [Nama Ayah opsional, migrasi SQL, dan pengujian](docs/FASE_8_PEMBARUAN_1.md). Terapkan migrasi Pembaruan 1 setelah seluruh migrasi Fase 7. Nama ayah ditampilkan di Monitoring Admin dan Jadwal Guru; isi sertifikat/PDF tetap memakai nama siswa seperti sebelumnya.

Fase 7, Pembaruan 4: [tukar jadwal, zona bahaya, dan SQL](docs/FASE_7_PEMBARUAN_4.md). Terapkan migrasi Pembaruan 4 sebelum memakai swap atau hapus seluruh data Tasmi’.

Fase 7, Pembaruan 3: [monitoring kronologis, hapus satuan/per tanggal, dan SQL](docs/FASE_7_PEMBARUAN_3.md). Jalankan migrasi Pembaruan 3 untuk mengaktifkan penghapusan per tanggal.

Fase 7, Pembaruan 2: [panduan booking slot 40 menit dan SQL](docs/FASE_7_PEMBARUAN_2.md). Terapkan migrasi Pembaruan 2 untuk pengamanan slot saat penyimpanan.

Fase 7, Pembaruan 1: [panduan Jadwal Global Guru, SQL, dan pengujian](docs/FASE_7_PEMBARUAN_1.md). Jalankan migrasi jadwal sebelum membuka menu baru `/guru/jadwal`.

Next.js App Router, TypeScript, Tailwind CSS, dan Supabase berdasarkan [PRD](PRD_Sistem_Tasmi_Fila.md). Implementasi Fase 1–6 tersedia: autentikasi, proteksi role, administrasi, dashboard/form Guru, monitoring dan verifikasi Admin, ekspor Excel, serta sertifikat Tasmi’/Mutqin dengan PDF A4/F4. [Panduan Fase 6](docs/FASE_6.md) · [Panduan Fase 5](docs/FASE_5.md) · [Panduan Fase 4](docs/FASE_4.md) · [Panduan Fase 3](docs/FASE_3.md) · [Panduan Fase 2](docs/FASE_2.md).

## 1. Jalankan proyek

Gunakan Node.js 22 LTS atau lebih baru dan npm:

```powershell
npm ci
if (-not (Test-Path -LiteralPath '.env.local')) {
  Copy-Item -LiteralPath '.env.example' -Destination '.env.local'
}
```

Isi `.env.local` menggunakan kredensial Supabase Dashboard → Connect/API Keys:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
SEED_ADMIN_EMAIL=finsani52@gmail.com
SEED_ADMIN_PASSWORD=123456fiblm
SEED_ADMIN_FULL_NAME=Administrator Tasmi Fila
SEED_ADMIN_USERNAME=finsani52
```

Variabel publishable key juga menerima legacy **anon key**, sedangkan secret key menerima legacy **service_role key**. Secret/service-role key hanya untuk server/CLI; jangan masukkan ke `NEXT_PUBLIC_*`. `.env.local` diabaikan Git. Password awal mengikuti PRD; gunakan password berbeda untuk produksi. Seed tidak mereset password yang sudah diubah.

```powershell
npm run dev
```

Buka <http://localhost:3000>. Pengunjung tanpa sesi diarahkan ke `/login`; akun aktif diarahkan ke dashboard sesuai role. Isi environment sebelum menjalankan aplikasi. Halaman akun bersifat dinamis; build tidak mencoba login ke Supabase.

Skrip dev/build menggunakan opsi resmi `--webpack`. Turbopack pada lingkungan Windows ini gagal memulai worker CSS; Webpack digunakan untuk memastikan alur pengembangan dan build dapat berjalan.

## 2. Terapkan SQL di Supabase

Fase 6 tidak menambah environment, tetapi **memerlukan migrasi Storage baru pada nomor 5**. Untuk proyek yang sudah selesai Fase 5, jalankan hanya nomor 5; jangan mengulang pembuatan tabel. Untuk **proyek baru/kosong**, di Dashboard → SQL Editor jalankan isi berkas secara berurutan:

1. [`supabase/migrations/20261022000100_phase_1_foundation.sql`](supabase/migrations/20261022000100_phase_1_foundation.sql) — sekali, membuat empat tabel, indeks, constraint, trigger, grant, dan RLS dalam satu transaksi.
2. [`supabase/seed.sql`](supabase/seed.sql) — enam kelas dan satu pengaturan default; aman diulang dan mempertahankan perubahan admin.
3. [`supabase/migrations/20261023000100_phase_3_teacher_deletion.sql`](supabase/migrations/20261023000100_phase_3_teacher_deletion.sql) — penghapusan Auth/profil Guru atomik tanpa kehilangan riwayat Tasmi’.
4. [`supabase/migrations/20261023000200_phase_4_active_class.sql`](supabase/migrations/20261023000200_phase_4_active_class.sql) — menolak data baru untuk kelas nonaktif, termasuk perubahan kelas bersamaan dengan submit. Data historis tetap tersimpan.
5. [`supabase/migrations/20261026000100_phase_6_certificate_storage.sql`](supabase/migrations/20261026000100_phase_6_certificate_storage.sql) — bucket privat `certificate-assets` dengan batas 2 MiB PNG/JPEG/WebP dan RLS logo khusus Admin aktif. Tidak mengubah catatan Tasmi’ yang sudah ada.

Pemeriksaan hosted baca-saja pada **26 Oktober 2026**: ketiga environment valid, Auth Admin/tabel/seed tersedia, dan catatan Tasmi’ masih kosong. Tiga pengaturan berikut masih perlu diselesaikan pada proyek hosted:

1. **Aktifkan provider Email/Password** pada Authentication; saat pemeriksaan provider ini nonaktif, sehingga login password belum dapat digunakan.
2. **Matikan Allow new users to sign up** pada Authentication; pendaftaran publik masih aktif dan bertentangan dengan sistem akun tertutup PRD.
3. **Jalankan migrasi Storage Fase 6 nomor 5**; bucket `certificate-assets` belum tersedia, sehingga unggahan logo privat belum dapat digunakan.

Pemeriksaan tidak mengubah konfigurasi atau data hosted. Nama menu Dashboard dapat berubah. `supabase/config.toml` menyiapkan konfigurasi lokal dan tidak mengubah proyek hosted. Jangan tambahkan skema `private` ke exposed schemas Data API.

SQL tidak menulis langsung ke `auth.users` dan tidak membentuk profil dari metadata pengguna. Akun Auth tanpa profil aktif tidak mendapat akses data aplikasi.

## 3. Buat admin default

Setelah SQL berhasil:

```powershell
npm run seed:admin
```

Ekspektasi bootstrap pertama:

```text
Admin default berhasil dibuat di Supabase Auth dan users_profiles.
```

Admin sesuai PRD: email `finsani52@gmail.com`, password awal `123456fiblm`, username profil `finsani52`. Skrip menggunakan **Supabase Auth Admin API** dan mengonfirmasi email. Periksa Authentication → Users dan Table Editor → `users_profiles`: UUID sama dan role `admin`.

Seed berulang mempertahankan password/profil/status aktif admin. Akun lain dengan email sama tidak dipromosikan atau diambil alih. Jika Auth berhasil dibuat tetapi profil gagal disimpan, skrip dapat melanjutkan bootstrap bertanda miliknya pada percobaan berikutnya. Kegagalan menghasilkan exit code 1 tanpa mencetak kredensial.

## Kontrak database dan RLS

| Tabel | Isi |
| --- | --- |
| `users_profiles` | FK UUID ke Auth, nama, username unik, role `admin/guru`, status aktif |
| `classes` | Nama, warna HEX, status aktif |
| `system_settings` | Singleton `id = 1`, sesi input, identitas sekolah/penandatangan, nomor surat, logo nullable, A4/F4 |
| `tasmi_records` | Siswa, kelas, tanggal/waktu, array Juz, Mutqin, empat nilai, guru, status/audit verifikasi |

- Sesi input awal **tertutup**. Guru aktif dapat membaca data sendiri, serta menambah/mengedit data sendiri yang `pending` hanya saat sesi dibuka.
- Guru tidak dapat menghapus data, mengubah master data/role, memalsukan guru penginput, atau memverifikasi. Admin aktif mengelola dan memverifikasi data.
- Akun nonaktif, akun tanpa profil, dan anonim tidak memiliki akses data aplikasi. Role dibaca dari database, bukan metadata Auth pengguna.
- Empat nilai berupa bilangan bulat 86–95. Juz berupa array satu dimensi, unik, nonkosong, berisi 1–30. Non-Mutqin tepat satu Juz; Mutqin mengizinkan satu atau beberapa Juz sesuai PRD.
- Form `/guru/input` hanya dirender saat sesi dibuka; server dan RLS memeriksa ulang ketika submit. Dropdown dan database hanya menerima kelas aktif untuk data baru. Guru penginput dan status `pending` ditetapkan server.
- Waktu Tasmi’ adalah waktu lokal Asia/Jakarta; audit menggunakan `timestamptz`. Predikat dihitung dari nilai pada fase formulir, bukan disimpan duplikat.
- ID/guru asli catatan tidak dapat diganti. Database menetapkan admin/waktu verifikasi. FK mencegah penghapusan kelas/profil yang direferensikan; nonaktifkan profil untuk mempertahankan histori.
- Monitoring Admin mempertahankan catatan beserta nama kelas/Guru nonaktif, menyediakan filter status/Guru/kelas dan pagination 20 baris. Verifikasi mengubah hanya `pending` dengan revisi `updated_at` yang masih sama; metadata audit ditetapkan database.
- Excel mencakup semua hasil filter, bukan hanya halaman tabel, dengan 14 kolom sesuai PRD. Pengambilan bertahap 500 baris dibatasi 10.000; jumlah berubah, hasil terpotong, atau ID ganda membatalkan unduhan. Laporan bukan snapshot transaksi database.
- Sertifikat hanya tersedia untuk data `telah_tertasmi`. Warna bingkai mengikuti kelas; Mutqin selalu memakai `#49501f`. Tanggal Hijriyah dihitung memakai kalender Umm al-Qura, dengan tanggal Masehi tersimpan sebagai sumber.
- Identitas sekolah/penandatangan, nomor surat, logo, kota, dan kertas default dapat diedit Admin. `school_logo_url` menyimpan path privat `logos/<uuid-v4>.<extension>`, bukan URL publik. Logo baru memakai nama unik; Storage tidak menyediakan kebijakan UPDATE.
- Pengaturan sertifikat menggunakan revisi `updated_at` asli agar tidak menimpa perubahan Admin lain atau toggle sesi. Server memvalidasi dan mendekode logo statis sepenuhnya dengan `sharp` sebelum upload: maksimum 2 MiB, 4096 piksel per sisi, dan 8 megapiksel.
- Setiap unduhan PDF memeriksa kembali Admin aktif, status verifikasi, revisi catatan/pengaturan, dan fingerprint SHA-256 isi visual termasuk warna kelas. Signed URL logo diperbarui sebelum capture. PDF dirender lokal di browser pada 300 dpi dengan ukuran A4 210 × 297 mm atau F4 210 × 330 mm.

## Gunakan sertifikat

Masuk sebagai Admin, buka `/admin/sertifikat`, lalu pilih **Preview & unduh PDF**. Pilih A4/F4, klik **Buat PDF · 300 dpi**, kemudian simpan melalui tautan **Unduh PDF A4/F4** yang muncul. Tautan sertifikat juga tersedia pada baris monitoring yang sudah diverifikasi. Data pending tidak dapat dicetak melalui URL langsung. Pengaturan identitas, logo, dan kertas default berada di `/admin/sertifikat/pengaturan`.

Logo default memakai lampiran pengguna `public/certificate/logo-fix.png` secara utuh, termasuk nama sekolah dan slogan tanpa teks ganda pada header. Kontainer logo transparan agar bingkai tetap terlihat. Bismillah memakai SVG transparan `public/certificate/bismillah-reference.svg`, mengikuti siluet kaligrafi pada referensi terbaru. Logo default dapat digunakan langsung tanpa mengunggah ulang ke Storage; logo privat dari pengaturan menggantikannya bila dipilih. Semua aset dilayani lokal. Rincian aset ada di [`public/certificate/README.md`](public/certificate/README.md).

## Uji dan self-review

```powershell
npm run check
npm run build
npm start
```

`check` menjalankan ESLint, TypeScript, unit test akun/CRUD/autentikasi/proxy/bootstrap/monitoring/Excel/sertifikat, dan eksekusi SQL/RLS termasuk Storage. `build` harus selesai tanpa error. `npm start` menyajikan aplikasi pada port 3000; hentikan dengan Ctrl+C setelah pengecekan.

Uji individual: `npm test` dan `npm run test:db`.

Verifikasi akhir Fase 6 pada **26 Oktober 2026** lulus: ESLint/TypeScript bersih, **187 unit test** tanpa kegagalan, **36 kelompok uji SQL/RLS**, dan **build produksi menggunakan environment asli**. Ketiga rute sertifikat dibangun sebagai halaman dinamis. QA browser membuktikan pembuatan PDF Mutqin A4 dan satu Juz F4, unggahan logo privat, simpan tanpa berkas baru, penolakan revisi usang, serta penolakan sertifikat pending. Kedua PDF diperiksa sebagai satu halaman 210 × 297 mm / 210 × 330 mm dengan raster 300 dpi dan hasil render ditinjau. Nama tanpa spasi 150 karakter dan 30 Juz muat tanpa overlap; viewport 390 × 844 tidak overflow horizontal. Tab baru setelah perbaikan akhir tidak mencatat warning/error console. Rincian, PDF, dan screenshot tersedia di [panduan Fase 6](docs/FASE_6.md).

Dependensi fitur memakai `html2canvas` 1.4.1, `jspdf` 4.2.1, dan `sharp` 0.35.5. Audit akhir seluruh dependensi, termasuk development, melaporkan **0 kerentanan**. Server produksi lokal menolak akses sertifikat tanpa sesi; pemeriksaan 46 berkas JavaScript publik tidak menemukan secret key, password seed, atau environment fixture. Pemeriksaan hosted baca-saja menemukan provider Email/Password nonaktif, signup publik aktif, dan bucket sertifikat belum tersedia; tiga langkah setup ada pada bagian 2 di atas. Tidak ada mutasi hosted selama QA. Sesi fixture telah logout dan seluruh server QA dihentikan. Hasil historis di bawah tetap diberi tanggal.

Verifikasi Fase 5 pada 24 Oktober 2026: lint/TypeScript, **141 unit test**, **30 kelompok uji SQL/RLS**, dan **build produksi** lulus. Browser fixture lokal membuktikan tabel 20 + 6 baris menghasilkan ekspor 26 baris, filter/reset, penolakan revisi lama, verifikasi berhasil setelah memuat revisi terbaru, dan notifikasi tetap terlihat ketika pending terakhir hilang. Tampilan 390 × 844 tidak overflow horizontal. File contoh tiga baris telah dirender dan 14 kolomnya ditinjau. Server produksi lokal menolak akses monitoring/ekspor tanpa sesi; bundle browser tidak memuat secret key atau environment fixture. Hasil lengkap dicatat pada [panduan Fase 5](docs/FASE_5.md). Tidak ada mutasi Supabase hosted selama QA. Pemeriksaan hosted baca-saja: environment lengkap, Auth/empat tabel/seed tersedia; **pendaftaran publik masih aktif dan perlu dimatikan**.

Audit dependensi Fase 5 pada 24 Oktober 2026: **0 kerentanan**, termasuk development, setelah override `uuid` **11.1.1** khusus rantai `exceljs`. Override dan lockfile dibatasi pada dependensi tersebut; tidak memakai `npm audit fix --force`. Status development yang bertanggal di bawah merupakan hasil fase sebelumnya.

Verifikasi Fase 4 pada 23 Oktober 2026: lint/TypeScript, 113 unit test, 26 kelompok uji SQL/RLS, dan build produksi lulus. Form satu Juz/Mutqin, validasi, reset nilai, serta penolakan sesi/kelas yang berubah diuji di browser menggunakan fixture lokal tanpa mengubah data hosted. Audit dependensi produksi: 0 kerentanan. Migrasi Fase 4 masih perlu diterapkan pada proyek hosted; rincian dan langkah uji ada di [panduan Fase 4](docs/FASE_4.md).

Hasil verifikasi Fase 1 pada 22 Oktober 2026: lint dan TypeScript lulus tanpa error/warning, 12 unit test lulus, 17 kelompok uji SQL/RLS lulus, build produksi Webpack berhasil, serta GET halaman dan stylesheet Tailwind menghasilkan HTTP 200. Audit dependensi produksi: 0 kerentanan.

Uji database menjalankan SQL migration/seed asli di **PGlite (PostgreSQL tertanam)** dengan fixture skema Auth/JWT dan tabel Storage. Cakupan: grant anonim, role aktif/nonaktif, eskalasi role, isolasi antarguru, sesi input, empat nilai, Juz, verifikasi, audit, FK, seed berulang, serta kebijakan bucket/objek privat. Unit test menguji pagination Auth, pembuatan admin, kegagalan API/database, retry, perlindungan akun lama, validasi/logo/pengaturan sertifikat, tanggal, dan preflight ekspor.

Unit test menggunakan fake client dan environment dummy; uji SQL menggunakan PostgreSQL tertanam. Tes tersebut tidak menghubungi Supabase hosted, GoTrue/Auth, atau Storage HTTP. Jalankan `npm run check:supabase` untuk pemeriksaan hosted baca-saja, lalu uji login nyata setelah SQL dan bootstrap tersedia.

Audit dependensi 22 Oktober 2026: lima temuan high berasal dari satu advisory `braces` melalui rantai ESLint Next.js (dependensi pengembangan). Belum ada rilis upstream yang memperbaikinya; proyek tidak menerima pola glob dari pengguna. Jangan gunakan `npm audit fix --force` yang menyarankan downgrade konfigurasi ke Next.js 14. Periksa dependensi produksi terpisah dengan `npm audit --omit=dev`. [Rincian advisory](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm).

Pemeriksaan cepat melalui SQL Editor setelah setup:

```sql
select name, color_code from public.classes order by name; -- 6 kelas
select id, is_input_session_active from public.system_settings; -- 1, false
select username, role, is_active from public.users_profiles; -- finsani52, admin, true
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('users_profiles', 'classes', 'system_settings', 'tasmi_records');
-- Empat tabel dengan rowsecurity = true.
```

SQL Editor memakai hak istimewa database sehingga bukan sarana uji isolasi RLS guru. Gunakan `npm run test:db` untuk skenario role terisolasi.

## Struktur kode

```text
src/app/                       Login, layout, dashboard dasar, Tailwind
src/proxy.ts                   Proteksi role dan refresh sesi (Next.js 16)
src/lib/auth/                  Validasi login, guard server, kebijakan akses
src/lib/admin/                 Validasi dan layanan CRUD/akun Admin
src/app/admin/pengguna/         Manajemen akun Guru
src/app/admin/kelas/            Master kelas dan warna
src/app/admin/pengaturan/       Toggle sesi input Guru
src/app/admin/akun/             Ubah kata sandi Admin sendiri
src/app/admin/monitoring/       Filter/pagination, verifikasi, unduhan Excel privat
src/lib/admin/monitoring*.ts    Layanan query, validasi, URL, dan workbook ExcelJS
src/app/admin/sertifikat/       Daftar capaian, preview PDF, Server Action preflight
src/app/admin/sertifikat/pengaturan/ Identitas cetak dan upload logo privat
src/lib/certificates/           Model cetak, tanggal/warna, settings/record, capture PDF
src/components/certificates/    Lembar sertifikat dan gaya cetak
public/certificate/            Emblem/watermark referensi terpotong dan font lokal
src/app/guru/input/             Form React Hook Form + Zod dan Server Action
src/lib/tasmi/                  Validasi, predikat, layanan input, status sesi, waktu WIB
src/components/guru/            Pesan akses sesi Guru
src/lib/supabase/client.ts      Klien browser berbasis cookies
src/lib/supabase/server.ts      Klien SSR berbasis cookies
src/lib/supabase/admin.ts       Klien berprivilege, server-only
src/lib/supabase/env.ts         Validasi environment publik secara lazy
src/types/database.ts          Kontrak tipe tabel/relasi
supabase/migrations/           Skema dan RLS
supabase/seed.sql              Seed bisnis
scripts/seed-admin.mjs          Bootstrap melalui Auth Admin API
scripts/test-database.mjs       Uji eksekusi SQL/RLS
scripts/check-supabase.mjs      Pemeriksaan hosted tanpa menampilkan rahasia
scripts/preview-guru-fixture.mjs Fixture HTTP loopback untuk QA browser, data di RAM
scripts/preview-admin-fixture.mjs Fixture Admin/sertifikat/Storage loopback, data di RAM
tests/seed-admin.test.mjs       Unit test bootstrap
```

Refresh sesi dan proteksi rute Fase 2 tersedia. Next.js 16 memakai `proxy.ts` untuk fungsi yang sebelumnya disebut middleware; jangan membuat kedua berkas tersebut sekaligus.

Acuan: [Next.js](https://nextjs.org/docs/app/getting-started/installation), [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [Auth Admin API](https://supabase.com/docs/reference/javascript/auth-admin-createuser), dan [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
