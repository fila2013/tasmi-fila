# Fase 5 — Monitoring, verifikasi, dan ekspor Excel

Fase ini menyediakan `/admin/monitoring` untuk Admin aktif: meninjau data Tasmi’ dan Guru penginput, memverifikasi catatan, serta mengunduh laporan `.xlsx`. Sertifikat tetap menunggu Fase 6.

## Setup

Tidak ada environment atau migrasi SQL baru. Pastikan migrasi Fase 1, Fase 3, dan Fase 4 beserta seed pengaturan/kelas sudah diterapkan sesuai [README](../README.md#2-terapkan-sql-di-supabase). Jangan mengulang SQL pembuatan tabel pada proyek yang sudah tersedia.

Environment yang sudah digunakan tetap berlaku: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, dan `SUPABASE_SECRET_KEY`. Query monitoring/verifikasi/ekspor memakai klien SSR dengan cookie pengguna dan RLS; service key tidak dipakai pada alur ini. Pendaftaran publik harus dimatikan sesuai sistem akun tertutup PRD; periksa status hosted dengan diagnostik baca-saja, bukan asumsi dari hasil fase sebelumnya.

Hasil baca-saja 24 Oktober 2026: environment lengkap, key/Auth valid, satu profil Admin, enam kelas, satu pengaturan sistem, dan nol catatan Tasmi’. **Pendaftaran publik masih aktif**; matikan **Allow new users to sign up** di pengaturan Authentication Supabase. Ini satu-satunya kegagalan diagnostik saat pemeriksaan tersebut, sehingga perintah mengembalikan exit code 1. Pemeriksaan tidak mengubah konfigurasi hosted.

```powershell
npm ci
npm run check
npm run build
npm run check:supabase
npm run dev
```

Ekspektasi: `check` dan `build` selesai tanpa error, lalu buka `http://localhost:3000`. `check:supabase` hanya memeriksa environment/Auth/tabel/seed dan tidak mengubah akun, data, atau konfigurasi hosted. Diagnostik bisa mengembalikan exit code 1 bila pemeriksaan gagal, termasuk pendaftaran publik masih aktif; skrip ini bukan pemeriksa lengkap seluruh trigger migrasi.

## Perilaku yang tersedia

- Filter status, Guru, dan kelas dapat digabung. Tabel memuat 20 baris per halaman; navigasi mempertahankan filter. Urutan tanggal, jam, lalu ID menurun memastikan hasil berurutan saat waktu Tasmi’ sama. Guru/kelas nonaktif tetap muncul dalam riwayat.
- Identitas, Juz/Mutqin, empat nilai, predikat, Guru penginput, dan status terlihat pada tabel. Panel “Periksa data” memungkinkan pemeriksaan sebelum verifikasi.
- Verifikasi hanya mengirim perubahan status menjadi `telah_tertasmi`. Update bersyarat memeriksa ID, status masih `pending`, dan `updated_at` sama dengan revisi yang ditinjau. Token timestamp asli dipertahankan, termasuk enam digit pecahan detik; tidak dikonversi melalui JavaScript `Date` yang memangkas presisi.
- Jika Guru mengedit atau Admin lain memverifikasi lebih dahulu, update tidak mengubah baris dan pesan meminta muat ulang. Tidak ada retry mutasi otomatis. Database mengisi `verified_at`/`verified_by`; aplikasi memeriksa hasilnya dan tidak mengganti audit lama. Di filter pending, baris yang berhasil diverifikasi hilang dan notifikasi tetap tampil, termasuk saat baris terakhir selesai.
- Halaman, Server Action, dan endpoint ekspor masing-masing memeriksa akun Admin aktif. Endpoint `/admin/monitoring/export` menggunakan runtime Node.js, menolak filter tidak valid/ganda, dan mengirim `private, no-store` serta `nosniff`. Guru/anonim/nonaktif tidak memperoleh laporan.

## Isi Excel

Ekspor memakai seluruh hasil filter, termasuk halaman berikutnya. Data diambil per 500 baris dengan jumlah exact, pemeriksaan panjang hasil, ID ganda, serta pemeriksaan jumlah terakhir. Batas **10.000 catatan** menghasilkan pesan untuk mempersempit filter; aplikasi tidak memotong laporan diam-diam. Perubahan jumlah selama pengambilan membatalkan ekspor. Beberapa request ini bukan satu snapshot transaksi: edit bersamaan yang mempertahankan jumlah baris dapat menghasilkan data dari waktu yang berbeda.

Urutan 14 kolom mengikuti PRD:

1. No
2. Nama Siswa
3. Kelas
4. Tanggal Tasmi’
5. Waktu
6. Juz
7. Mutqin (Ya/Tidak)
8. Nilai Fashohah
9. Nilai Tajwid
10. Nilai Kelancaran
11. Nilai Kompilasi
12. Predikat Rata-rata
13. Status Verifikasi
14. Nama Guru Penginput

Angka/nilai merupakan sel numerik; tanggal/jam merupakan nilai Excel dengan format tampilan yang sesuai, sehingga tetap dapat diurutkan. Teks pengguna disimpan sebagai string, termasuk teks yang diawali `=`; tidak dibuat formula atau hyperlink. Predikat rata-rata memakai ambang asli tanpa pembulatan. Header dibekukan, filter Excel aktif, lebar/tinggi menyesuaikan isi, dan area cetak A4 landscape disiapkan.

Contoh lokal: [workbook tiga baris](../artifacts/phase-5-monitoring-sample.xlsx), [hasil render Excel](../artifacts/phase-5-excel-preview.png), dan [tampilan monitoring](../artifacts/phase-5-monitoring.png). Semua data pada artefak tersebut merupakan fixture.

## Self-review dan hasil uji — 24 Oktober 2026

- ESLint/TypeScript, **141 unit test**, dan **30 kelompok uji SQL/RLS** lulus. Cakupan termasuk guard Admin aktif, relasi FK eksplisit, filter/pagination, pengambilan ekspor melampaui 1.000 baris, hasil parsial/duplikasi/perubahan jumlah, verifikasi usang, serta audit database.
- Browser lokal: 26 data tampil dalam dua halaman 20 + 6; unduhan tanpa filter berisi 26 baris. Filter dan reset teruji. Revisi lama Jihan ditolak; setelah muat ulang, revisi terbaru berhasil diverifikasi. Pending terakhir menghasilkan keadaan kosong dengan notifikasi berhasil yang tetap terlihat.
- Viewport 390 × 844 tidak menimbulkan overflow horizontal halaman. Tabel panjang dapat digeser dalam region tabel dan panel tinjauan tetap terbaca. Kontrol verifikasi disiapkan setelah hidrasi agar membuka panel terlalu awal tidak menyebabkan mismatch; pengujian ulang setelah perbaikan tidak mencatat error console baru. Tab baru untuk screenshot akhir juga tidak mencatat warning/error console.
- Workbook contoh tiga baris dirender dan ditinjau; seluruh 14 kolom, format tanggal/jam, nilai, status, dan Guru terbaca.
- Audit seluruh dependensi, termasuk development, melaporkan **0 kerentanan** setelah override `uuid` 11.1.1 yang dibatasi pada `exceljs`; lockfile mengikuti hasil install. **Build produksi lulus**.
- Pada server produksi lokal, `/login` mengembalikan 200; akses tanpa cookie ke `/admin/monitoring`, `/admin/monitoring/export`, dan `/admin/monitoring/export.xlsx` mengembalikan 307 ke login dengan cache `private, no-store`. Pemeriksaan 36 berkas JavaScript publik tidak menemukan secret key atau URL/key fixture.
- Seluruh perubahan status QA berlangsung pada fixture lokal di RAM. Tidak ada akun, nilai siswa, status sesi, kelas, password, atau konfigurasi Supabase hosted yang diubah.

## Uji manual setelah setup

1. Masuk sebagai Admin dan buka Monitoring Tasmi’. Pastikan nama Guru penginput tampil. Akun Guru atau pengguna tanpa sesi harus ditolak dari halaman dan URL ekspor langsung.
2. Terapkan filter status/Guru/kelas, pindah halaman, lalu reset. Bandingkan jumlah dan identitas baris dengan filter yang dipilih. Riwayat Guru/kelas nonaktif harus tetap terlihat.
3. Buka “Periksa data” pada catatan pending. Verifikasi setelah memastikan isian benar; status berubah dan audit menunjuk Admin saat ini. Pada filter pending, baris hilang dan notifikasi berhasil tetap terlihat.
4. Buka catatan yang sama di dua sesi Admin. Verifikasi pada sesi pertama; submit halaman lama dari sesi kedua harus ditolak tanpa mengubah audit pertama. Uji juga perubahan Guru saat Admin masih meninjau pending.
5. Unduh Excel untuk lebih dari 20 hasil. Pastikan seluruh hasil filter masuk, urutan 14 kolom sesuai, nilai numerik, tanggal/jam benar, dan Juz/Mutqin sesuai. Ekspor tanpa hasil tetap menghasilkan workbook berheader.
6. Uji di layar kecil: filter dapat digunakan, tombol terlihat, dan tabel dapat digeser tanpa membuat seluruh halaman melebar.

Langkah yang membuat/mengubah data hosted dilakukan pada data uji yang memang disiapkan pengguna. Untuk mengulang QA tanpa mengubah hosted, gunakan fixture berikut.

## Fixture lokal untuk QA browser

[`scripts/preview-admin-fixture.mjs`](../scripts/preview-admin-fixture.mjs) hanya melayani loopback `127.0.0.1:54330`. Data Auth/PostgREST palsu berada di RAM, tanpa membaca `.env.local`, persistensi, atau panggilan keluar. Fixture bukan pengganti PostgreSQL/RLS maupun autentikasi produksi.

Terminal pertama:

```powershell
node scripts/preview-admin-fixture.mjs
```

Terminal PowerShell terpisah, dengan environment khusus proses tersebut:

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54330'
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_admin_fixture_only'
$env:SUPABASE_SECRET_KEY = 'sb_secret_admin_fixture_only'
node node_modules/next/dist/bin/next dev --webpack --port 3002 --hostname localhost
```

Buka `http://localhost:3002`, masuk memakai `admin.fixture@example.test` / `Fixture-only-123`, lalu buka Monitoring. Fixture awal menyediakan 26 baris. Pada stdin terminal fixture, kirim `{"changePending":true}` untuk menyimulasikan perubahan catatan pending Jihan setelah halaman dibuka; submit revisi lama harus ditolak. Muat ulang dan periksa revisi terbaru sebelum verifikasi.

Hentikan kedua proses dengan Ctrl+C dan tutup terminal environment khusus setelah QA. `.env.local` asli tidak diubah. Jangan menjalankan fixture preview bersamaan dengan build/server Next lain pada direktori `.next` yang sama. Environment publik tertanam pada bundle; jalankan build ulang dengan environment asli sebelum menggunakan hasil sebagai produksi.
