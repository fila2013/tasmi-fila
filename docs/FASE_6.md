# Fase 6 — Sertifikat Tasmi’ dan Mutqin

Fase ini menambahkan generator sertifikat untuk Admin aktif. Data Tasmi’ harus berstatus `telah_tertasmi` sebelum sertifikat dapat dibuka. Pratinjau dan PDF memakai data yang tersimpan, warna kelas, empat nilai beserta predikat, tanggal Masehi/Hijriyah, serta pengaturan identitas sekolah dan penandatangan.

Rute yang tersedia:

| Rute | Fungsi |
| --- | --- |
| `/admin/sertifikat` | Daftar capaian terverifikasi dengan pagination |
| `/admin/sertifikat/[id]` | Preview sertifikat dan unduhan PDF satu siswa |
| `/admin/sertifikat/pengaturan` | Identitas cetak, logo, dan ukuran kertas default |

Monitoring menyediakan tautan sertifikat pada catatan terverifikasi. Nomor surat mengikuti teks pada pengaturan, dapat diedit Admin, dan tidak ditebak dari ID siswa.

## Setup

Tidak ada environment baru. Gunakan `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, dan `SUPABASE_SECRET_KEY` yang sudah dipakai fase sebelumnya. Query sertifikat dan pengaturan memakai klien SSR dengan cookie pengguna dan RLS, tanpa service key.

Pada Supabase yang sudah menjalankan migrasi Fase 1–4, jalankan **hanya migrasi baru berikut** melalui SQL Editor atau alur migrasi proyek:

[`20261026000100_phase_6_certificate_storage.sql`](../supabase/migrations/20261026000100_phase_6_certificate_storage.sql).

Migrasi membuat bucket privat `certificate-assets`, membatasi berkas PNG/JPEG/WebP maksimum 2 MiB, dan memberi akses baca/tambah/hapus hanya kepada Admin aktif dengan path `logos/<uuid-v4>.<extension>`. Tidak ada kebijakan UPDATE; unggahan menggunakan nama unik dan `upsert: false`. Data tabel, password, status sesi, dan catatan Tasmi’ yang sudah ada tidak diubah oleh migrasi ini. Jangan mengulang migrasi pembuatan tabel pada proyek yang sudah tersedia.

```powershell
npm ci
npm run check
npm run build
npm run dev
```

Pemeriksaan hosted baca-saja pada **26 Oktober 2026** menemukan ketiga environment valid, Auth Admin/tabel/seed tersedia, dan **nol catatan Tasmi’**. Tiga langkah berikut masih diperlukan sebelum seluruh alur hosted siap digunakan:

1. **Aktifkan provider Email/Password** pada Authentication. Provider ini masih nonaktif, sehingga login password belum dapat digunakan.
2. **Matikan Allow new users to sign up** pada Authentication. Pendaftaran publik masih aktif; akun Guru harus dibuat Admin sesuai PRD.
3. **Jalankan migrasi Storage Fase 6** di atas. Bucket privat `certificate-assets` belum tersedia; fitur unggah logo membutuhkan bucket dan kebijakannya.

Pemeriksaan tersebut tidak mengubah akun, konfigurasi, atau data hosted. Logo resmi bawaan tetap tersedia secara lokal; unggahan logo pengganti membutuhkan setup Storage. `npm run check:supabase` dapat dipakai untuk memeriksa ulang status; hasil diagnostik yang gagal bukan berarti environment harus ditambah bila penyebabnya adalah tiga pengaturan di atas.

## Pengaturan sertifikat

Admin dapat mengatur nama/slogan sekolah, nomor surat, nama dan NIK kepala sekolah, nama dan NIK koordinator Al-Qur’an, kota penerbitan, ukuran kertas default, serta logo. Perubahan ini tidak mengubah toggle sesi input Guru.

Logo menerima PNG, JPEG, atau WebP statis dengan ukuran lebih dari 0 dan maksimum 2 MiB, 4096 piksel per sisi, serta 8 megapiksel. Server mencocokkan signature berkas dengan MIME dan mendekode gambar sepenuhnya melalui `sharp` agar gambar rusak atau terpotong ditolak. Nama berkas dari pengguna diabaikan; server menghasilkan path baru secara acak. SVG, gambar animasi, URL jarak jauh, dan path bebas dari formulir tidak diterima. Kolom `school_logo_url` menyimpan **path objek privat**, bukan URL publik atau signed URL.

Logo ditampilkan melalui signed URL yang berlaku satu jam dan diperbarui melalui preflight sebelum setiap unduhan PDF. Berkas logo lama tetap tersedia untuk pratinjau yang sudah terbuka; hapus objek yang benar-benar tidak direferensikan secara manual bila diperlukan. Jika penyimpanan pengaturan gagal secara pasti, unggahan baru yang tidak terpasang dibersihkan. Pada respons jaringan yang status commit-nya tidak dapat dipastikan, objek dipertahankan agar logo yang mungkin sudah tersimpan tidak terhapus.

Penyimpanan pengaturan memeriksa `updated_at` asli, termasuk presisi mikrodetik. Jika Admin lain atau toggle sesi mengubah pengaturan lebih dahulu, muat ulang sebelum menyimpan ulang. Aplikasi tidak menimpa perubahan terbaru secara diam-diam dan tidak melakukan retry mutasi otomatis.

## Layout, warna, dan tanggal

- Sertifikat satu Juz menggunakan warna HEX kelas. Sertifikat dengan `is_mutqin = true` selalu menggunakan **`#49501f`**, termasuk ketika kelasnya memiliki warna lain.
- Capaian Mutqin menampilkan jumlah serta daftar Juz yang diurutkan. Empat nilai menampilkan predikat masing-masing berdasarkan rentang PRD.
- Tanggal berasal dari tanggal Tasmi’ tersimpan, bukan hari saat PDF diunduh. Tampilan Masehi memakai nama bulan Indonesia.
- Konversi Hijriyah menggunakan kalender **Umm al-Qura** melalui `Intl.DateTimeFormat` dengan kalender dan zona waktu UTC yang dinyatakan secara eksplisit. Perbedaan zona waktu komputer tidak menggeser tanggal. Tanggal Hijriyah pada contoh gambar/PRD yang tidak konsisten tidak disalin sebagai nilai statis.
- Ukuran kertas menggunakan **A4 210 × 297 mm** dan **F4 210 × 330 mm**, orientasi portrait. F4 memiliki beberapa ukuran di pasaran; kontrak aplikasi ini dinyatakan sebagai 210 × 330 mm.

Sejak pembaruan 27 Oktober 2026, template default memakai lampiran pengguna [`logo-fix.png`](../public/certificate/logo-fix.png) secara utuh dengan proporsi asli. Nama sekolah dan slogan sudah menyatu dalam gambar, sehingga tidak dicetak ulang pada header default. Watermark sekolah tetap memakai [`school-watermark.png`](../public/certificate/school-watermark.png). Gambar sertifikat referensi utuh tidak dilayani sebagai aset publik. Bingkai, tabel, identitas siswa, tanggal, dan penandatangan tetap dirender sebagai data dinamis.

Logo bawaan siap dipakai tanpa unggahan Storage. Logo privat yang diunggah dari pengaturan menggantikan emblem dan watermark bawaan; pada jalur logo unggahan, teks nama/slogan dari pengaturan tetap ditampilkan. Untuk mengganti melalui formulir, gunakan berkas yang memenuhi batas dimensi/ukuran. Kaligrafi Bismillah memakai SVG transparan yang mengikuti siluet pada referensi terbaru pengguna, agar bentuknya sama pada setiap perangkat. Adobe Naskh Medium dari pembaruan sebelumnya tetap disimpan. Great Vibes dipakai untuk “Sertifikat”, Berkshire Swash untuk “Tasmi’” dan nama; lisensi OFL keduanya disertakan. Aset dimuat lokal dan ditunggu sebelum pembuatan PDF. Asal aset dijelaskan dalam [`public/certificate/README.md`](../public/certificate/README.md).

PDF menggunakan `html2canvas` 1.4.1 dan `jspdf` 4.2.1, dimuat saat diperlukan. Font dan gambar ditunggu sebelum capture, dan gambar diperiksa kembali terhadap batas dimensi. Target raster adalah **300 dpi** dalam satu halaman portrait. Preview menyesuaikan layar, sedangkan ukuran fisik PDF tetap mengikuti ukuran kertas yang dipilih. Nama panjang dan capaian sampai 30 Juz menyesuaikan ruang yang tersedia; isi yang tetap tidak muat menghasilkan pesan untuk diperiksa sebelum unduhan, sehingga tidak dipotong diam-diam.

Alur unduhan: pilih ukuran kertas, klik **Buat PDF · 300 dpi**, lalu klik tautan **Unduh PDF A4** atau **Unduh PDF F4** setelah PDF siap. File dibuat di browser dan ditawarkan melalui tautan unduhan yang terlihat; tidak ada popup atau unduhan otomatis. Mengubah kertas membuang hasil sebelumnya agar file dibuat kembali pada ukuran yang dipilih. Saat mencetak PDF, gunakan ukuran aktual 100%.

## Proteksi akses

Halaman sertifikat, pemuatan data, dan Server Action pengaturan memeriksa kembali profil Admin aktif. Query catatan membatasi status `telah_tertasmi`; ID tidak valid, data pending, data tidak lengkap, atau akun tanpa hak tidak menghasilkan sertifikat. Nama kelas/Guru nonaktif tetap tersedia sebagai riwayat. Validasi kode warna, tanggal, Juz, dan nilai dilakukan sebelum data digunakan pada sertifikat.

Sebelum PDF dibuat, Server Action memuat ulang akun, catatan terverifikasi, dan pengaturan. Revisi catatan/pengaturan asli serta fingerprint SHA-256 model visual diperiksa. Fingerprint juga mencakup nama/warna kelas dan path logo; perubahan kelas yang tidak menyentuh `updated_at` catatan tetap terdeteksi. Jika data berubah sejak preview, unduhan ditolak dengan pesan untuk memuat ulang. Fingerprint adalah pemeriksaan konsistensi, bukan pengganti autentikasi. Pemeriksaan ini dilakukan sebelum capture browser dan bukan transaksi yang mengunci data selama gambar dirender.

Kebijakan Storage memakai role profil aktif dari database, bukan metadata Auth atau isian formulir. Signed URL adalah akses sementara bagi pemegang URL selama masa berlakunya; jangan membagikan URL tersebut sebagai aset publik permanen.

## Uji manual

1. Masuk sebagai Admin dan buka monitoring. Pada data pending, tautan cetak belum tersedia. Coba URL sertifikat dengan ID pending secara langsung; aplikasi harus menolak menampilkan sertifikat.
2. Verifikasi data uji, lalu buka sertifikatnya. Cocokkan nama, kelas, tanggal, Juz, empat nilai/predikat, nomor surat, dan identitas penandatangan dengan sumber data.
3. Uji data satu Juz pada dua kelas yang berbeda; bingkai harus mengikuti warna masing-masing kelas. Uji Mutqin dengan beberapa Juz; bingkai selalu olive `#49501f` dan daftar Juz urut.
4. Ubah pengaturan teks dan logo, simpan, lalu muat ulang sertifikat. Uji berkas salah format dan ukuran lebih dari 2 MiB; keduanya harus ditolak. Mengganti logo tidak membuka bucket menjadi publik.
5. Buka pengaturan di dua tab. Simpan dari tab pertama, lalu submit tab kedua yang masih memakai revisi lama; harus muncul pesan untuk muat ulang tanpa menimpa perubahan pertama.
6. Pilih A4, klik **Buat PDF · 300 dpi**, lalu klik **Unduh PDF A4**. Ulangi pada F4 dan pastikan tautan hasil lama dibuang saat kertas diganti. Buka PDF dan pastikan satu halaman portrait, ukuran fisik benar, semua isi terbaca, bingkai tidak terpotong, serta gambar/font selesai dimuat. Uji pula nama siswa panjang dan ukuran layar kecil.
7. Ubah catatan, pengaturan, atau warna kelas setelah preview dibuka, lalu klik **Buat PDF** dari preview lama. Preflight harus menolak sampai preview dimuat ulang. Signed URL logo yang sudah kedaluwarsa diperbarui saat preflight sukses.
8. Akses halaman pengaturan/sertifikat sebagai Guru, tanpa sesi, dan menggunakan akun nonaktif; akses Admin harus ditolak.

Gunakan data uji yang memang disiapkan pengguna untuk pengujian hosted. Pengujian otomatis lokal tidak mengubah data Supabase hosted.

## Fixture lokal

Fixture [`scripts/preview-admin-fixture.mjs`](../scripts/preview-admin-fixture.mjs) hanya berjalan pada loopback `127.0.0.1:54330`, menyimpan Auth/PostgREST/objek Storage palsu di RAM, dan tidak membaca `.env.local` atau menghubungi layanan hosted. Fixture tidak menggantikan pengujian PostgreSQL/RLS maupun Storage HTTP Supabase sebenarnya.

Terminal pertama:

```powershell
node scripts/preview-admin-fixture.mjs
```

Terminal PowerShell terpisah:

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54330'
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_admin_fixture_only'
$env:SUPABASE_SECRET_KEY = 'sb_secret_admin_fixture_only'
node node_modules/next/dist/bin/next dev --webpack --port 3002 --hostname localhost
```

Masuk pada `http://localhost:3002` memakai akun dummy `admin.fixture@example.test` / `Fixture-only-123`. Fixture mempertahankan 26 catatan Fase 5, termasuk 17 pending. Contoh:

| ID catatan | Siswa | Kondisi awal |
| --- | --- | --- |
| `30000000-0000-4000-8000-000000000002` | Khayna Najwa Putri Yansyah | Terverifikasi, Mutqin Juz 28/29/30, warna olive |
| `30000000-0000-4000-8000-000000000005` | Zaid Abdurrahman | Terverifikasi, satu Juz 30, Kelas 1 hijau |
| `30000000-0000-4000-8000-000000000001` | Jihan Almira Putri Dhafian | Pending, belum boleh dicetak |

Mock Storage mendukung unggahan unik, pembuatan signed URL satu jam, pembacaan gambar dengan token, dan penghapusan unggahan gagal. Semua objek hilang saat proses berhenti. Mock pengaturan menerapkan pembaruan bersyarat berdasarkan revisi asli. Pada stdin fixture, kirim `{"changeSettings":true}` untuk mensimulasikan perubahan pengaturan oleh Admin lain dan `{"changePending":true}` untuk perubahan Guru pada catatan pending. `{"certificateStress":true}` mengubah hanya catatan Mutqin `...002` menjadi nama tanpa spasi sepanjang 150 karakter dan 30 Juz untuk uji layout. `{"restoreCertificate":true}` mengembalikan isi awal catatan itu dengan revisi baru; catatan lain tidak berubah.

Hentikan kedua proses dengan Ctrl+C dan tutup terminal environment khusus setelah QA. `.env.local` asli tidak diubah. Jangan menjalankan preview fixture bersamaan dengan build/server lain yang memakai output Next yang sama. Jalankan build ulang dengan environment asli sebelum menggunakan hasil sebagai produksi.

## Self-review dan hasil uji — 26 Oktober 2026

**Pemeriksaan akhir lulus setelah seluruh perbaikan:** ESLint dan TypeScript bersih, **187 unit test lulus tanpa kegagalan**, **36 kelompok uji SQL/RLS**, serta **build produksi dengan environment asli**. Ketiga rute sertifikat dibangun sebagai halaman dinamis. Audit seluruh dependensi, termasuk development, melaporkan **0 kerentanan**.

Hasil QA yang sudah diperiksa:

- PDF normal dibuat melalui tombol **Buat PDF** pada UI, untuk Mutqin A4 dan satu Juz F4. Byte PDF dari tautan hasil unduhan disimpan dan diperiksa dengan pypdf/Poppler: masing-masing satu halaman portrait, ukuran 210 × 297 mm dan 210 × 330 mm, raster 2480 × 3508 dan 2480 × 3898 piksel. Kedua hasil render ditinjau; pergeseran baseline font pada capture yang ditemukan saat self-review telah diperbaiki dan PDF dibuat ulang.
- Unggahan logo valid pada Storage fixture berhasil dan isian file dibersihkan setelah penyimpanan. Penyimpanan berikutnya tanpa file baru juga berhasil; isian multipart kosong tidak diperlakukan sebagai logo pengganti. Revisi pengaturan usang ditolak. URL catatan pending tidak menampilkan kontrol PDF.
- Kasus batas nama tanpa spasi 150 huruf `W` dan Mutqin 30 Juz telah dirender serta ditinjau. Nama menyesuaikan menjadi 12,5 px dalam empat baris setinggi 56 px; capaian tetap berada di ruangnya tanpa overflow atau overlap.
- Viewport 390 × 844 memiliki lebar halaman 375 px dan tidak overflow horizontal. Metadata panjang membungkus dan preview tetap berada di dalam panelnya.
- Tab browser baru setelah perbaikan akhir menampilkan tombol pembuatan PDF yang siap dipakai tanpa warning/error console. Screenshot preview akhir telah diperbarui.
- Server produksi lokal menolak akses tanpa cookie ke daftar, preview, pengaturan sertifikat, dan URL Admin berakhiran `.pdf` dengan redirect 307 ke login serta cache `private, no-store`. Logo sekolah mengembalikan 200; gambar sertifikat referensi utuh mengembalikan 404. Pemeriksaan 46 berkas JavaScript publik tidak menemukan secret key, password seed, atau environment fixture.
- Pemeriksaan fixture SDK membuktikan 26 catatan awal tetap tersedia, unggahan/signed URL menghasilkan byte gambar yang sama, pengaturan F4 tersimpan dengan kondisi revisi, revisi usang ditolak, serta objek yang dihapus tidak dapat dibaca kembali melalui signed URL.
- Pemeriksaan hosted hanya membaca status dan menemukan tiga langkah setup yang dijelaskan di atas; tidak ada akun, konfigurasi Auth, objek Storage, atau catatan siswa hosted yang diubah selama QA.
- Sesi fixture telah logout dan kedua server QA dihentikan setelah pemeriksaan.

Artefak berikut memakai data fixture lokal:

| Artefak | Isi |
| --- | --- |
| [Preview browser](../artifacts/phase-6-preview.png) | Antarmuka pratinjau sertifikat |
| [PDF Mutqin A4](../output/pdf/phase-6-mutqin-A4.pdf) | Sertifikat Mutqin satu halaman A4 |
| [Render Mutqin](../artifacts/phase-6-mutqin-pdf.png) | Hasil raster PDF A4 yang ditinjau |
| [PDF satu Juz F4](../output/pdf/phase-6-satu-juz-F4.pdf) | Sertifikat satu Juz satu halaman F4 |
| [Render satu Juz](../artifacts/phase-6-satu-juz-pdf.png) | Hasil raster PDF F4 yang ditinjau |

Koneksi/seed hosted tersedia tetapi belum memiliki catatan Tasmi’, sehingga bukti pembuatan PDF di atas berasal dari fixture lokal. Login password dan unggahan logo hosted masih memerlukan tiga langkah setup; hasil lokal tidak dianggap sebagai bukti bahwa perubahan pengaturan Supabase sudah diterapkan.

## Pembaruan font dan logo — 27 Oktober 2026

Bismillah diganti ke Adobe Naskh Medium dari file pengguna. Logo default diganti dengan `logo-fix.png` secara utuh; SHA-256 salinan aset sama dengan lampiran asli. Header default tidak menambah teks nama sekolah/slogan karena sudah terdapat dalam gambar. Jalur logo unggahan tetap menggunakan teks dari pengaturan.

Self-review perubahan: ESLint bersih, lima uji unit sertifikat lulus, dan build produksi lulus. Browser fixture mengonfirmasi font selesai dimuat, logo baru digunakan, serta header tidak memiliki teks duplikat. PDF Mutqin A4 dan satu Juz F4 dibuat ulang melalui aplikasi dan dirender untuk inspeksi visual: masing-masing satu halaman 210 × 297 / 210 × 330 mm dengan raster 2480 × 3508 / 2480 × 3898 piksel. Screenshot perubahan berada di [`certificate-logo-font-update.png`](../artifacts/certificate-logo-font-update.png). Pengujian tidak mengubah Supabase hosted.

## Penyelarasan dengan referensi terbaru — 27 Oktober 2026

Permintaan terbaru memakai bentuk kaligrafi persis dari gambar. Bismillah kini menggunakan `bismillah-reference.svg`, siluet transparan yang ditelusuri dari bagian kaligrafi pada lampiran pengguna. Ini menggantikan pemakaian Adobe Naskh pada pembaruan sebelumnya; file font aslinya tetap disimpan. Posisi dan ukuran header disesuaikan dengan proporsi referensi, termasuk judul Great Vibes dan tulisan “Tasmi’” Berkshire Swash. Latar CSS header dibuat transparan agar tidak menutup bingkai. PNG logo asli tetap utuh, termasuk putih di dalam lingkaran emblem.

Self-review: ESLint bersih, lima uji sertifikat lulus, dan build produksi beserta pemeriksaan TypeScript lulus menggunakan environment asli. Preview browser serta hasil PDF Mutqin A4 dan satu Juz F4 ditinjau secara visual. PDF dibuat ulang melalui tombol aplikasi, masing-masing satu halaman 210 × 297 / 210 × 330 mm dengan raster 2480 × 3508 / 2480 × 3898 piksel. Bukti browser berada di [`certificate-reference-match.png`](../artifacts/certificate-reference-match.png); PDF dan render pada tabel artefak di atas telah diperbarui. Sesi fixture sudah logout dan kedua server QA dihentikan. Supabase hosted tidak diubah.

## Perbaikan jarak Bismillah dan judul — 28 Oktober 2026

Bismillah digeser 8 px ke atas dan kelompok judul 12 px ke bawah. Ukuran Great Vibes “Sertifikat” disesuaikan dari 126 menjadi 116 px agar lengkungan huruf S tidak bertabrakan dengan kaligrafi dan kelompok judul tetap muat sebelum nomor sertifikat. Pemuatan font preview dan ekspor mengikuti ukuran baru. Preview A4 serta F4 sudah ditinjau melalui fixture lokal; bukti berada di [`certificate-spacing-A4.png`](../artifacts/certificate-spacing-A4.png) dan [`certificate-spacing-F4.png`](../artifacts/certificate-spacing-F4.png). PDF contoh tanggal 27 Oktober di atas merupakan hasil sebelum perbaikan jarak ini.

Uji yang dapat dijalankan ulang: `npm run lint`, `node --import tsx --test tests/certificate-pdf.test.mjs`, dan `npm run build`. ESLint, lima uji sertifikat, serta build produksi dengan TypeScript lulus. Sesi fixture telah logout dan server QA dihentikan; tidak ada perubahan pada Supabase hosted.

### Penebalan judul

Tulisan “Sertifikat” menggunakan bobot 700 pada ukuran 116 px. Pemuatan font preview dan PDF diselaraskan dengan bobot tersebut. Great Vibes yang tersedia hanya memiliki berkas regular sehingga browser mensintesis ketebalannya. Preview tipografi menggunakan CSS dan aset asli sudah ditinjau; bentuk kaligrafi serta jarak ke Bismillah tetap terbaca jelas. Bukti: [`certificate-bold-preview.png`](../artifacts/certificate-bold-preview.png). Pemeriksaan ESLint pada komponen dan pemuat font dilakukan untuk perubahan ini; build produksi tidak diulang karena server pengembangan pengguna sedang berjalan.
