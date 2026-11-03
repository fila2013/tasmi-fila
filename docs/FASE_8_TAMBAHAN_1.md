# Fase 8 — Fitur Tambahan 1: Penghitung global dan Reset Nomor

Pembaruan ini menggantikan penomoran tetap per catatan dari Pembaruan 2: **setiap PDF yang berhasil dibuat dan dikonfirmasi** memakai nomor global berikutnya, termasuk pembuatan ulang siswa yang sama. Format tetap tanpa kurung, misalnya `1/STT/421.2-SDIT FILA/X/2026`. Bulan/tahun memakai waktu permintaan dalam WIB. Fitur input waktu dan logo login belum dikerjakan.

## Pemasangan

1. Pastikan semua migrasi sebelumnya, termasuk `20261030000400_phase_8_certificate_numbering.sql`, sudah diterapkan.
2. Jalankan seluruh isi [20261031000100_phase_8_certificate_counter_reset.sql](../supabase/migrations/20261031000100_phase_8_certificate_counter_reset.sql) **sekali** di Supabase SQL Editor.
3. Muat ulang aplikasi. Tidak ada environment atau dependensi baru. Migrasi hosted belum dijalankan oleh pengembangan ini.

Kolom `system_settings.current_certificate_sequence` adalah integer, NOT NULL, default 0, dengan batas nonnegatif. Bila ledger lama sudah memiliki nomor, migrasi melanjutkan dari nomor terbesar yang diketahui; bila kosong dimulai 0. Nilai lama di atas batas integer 2.147.483.647 menyebabkan migrasi dibatalkan. Migrasi tidak mereset nomor lama diam-diam. Ledger lama dipertahankan sebagai histori, sedangkan RPC penerbitan per catatan diganti dengan alur baru.

## Pembuatan PDF

1. Server memeriksa Admin aktif, status terverifikasi, revisi data/pengaturan dan fingerprint isi. RPC menyiapkan kandidat `current_certificate_sequence + 1` tanpa menaikkan penghitung.
2. Browser memasang nomor, menunggu font/gambar, merender PDF, dan membaca berkas hasilnya. Kegagalan tahap ini tidak memanggil RPC increment.
3. Setelah hasil tersedia, Server Action memeriksa ulang snapshot dan RPC mengunci pengaturan, lalu menaikkan penghitung secara atomik bila nilai dan generasi reset masih sama. Tautan Unduh PDF baru ditampilkan setelah konfirmasi berhasil.

Jika dua Admin menyiapkan kandidat yang sama, konfirmasi pertama berhasil. Yang kedua ditolak dan PDF sementara dibuang; klik Buat PDF kembali untuk menyiapkan nomor terbaru. Tidak ada PDF yang ditawarkan dengan nomor kandidat yang ditolak.

UUID permintaan dan receipt privat membuat konfirmasi ulang idempoten bila respons jaringan hilang. Browser menyimpan berkas sementara dalam memori dan mengirim UUID yang sama saat tombol diklik kembali. Pilihan ukuran kertas dikunci selama konfirmasi belum pasti. Memuat ulang/menutup halaman membuang berkas sementara; bila commit sudah berhasil, penghitung tetap naik. Aplikasi mengukur pembuatan PDF dan konfirmasi database, bukan keberhasilan pengguna menyimpan berkas melalui dialog unduh OS. Server tidak dapat membuktikan render di browser di luar alur aplikasi; RPC tetap hanya tersedia bagi Admin aktif.

## Reset

Di Pengaturan Sertifikat, dekat Nomor Surat tampil **Nomor terakhir**, **Berikutnya**, dan **Reset Nomor**. Modal meminta ketikan `RESET NOMOR` persis. Setelah konfirmasi, penghitung menjadi 0 dan PDF berikutnya memakai nomor 1. PDF lama tidak diubah; nomor lama dapat terpakai kembali sesuai tindakan reset yang disengaja.

Reset mengganti UUID generasi (`certificate_sequence_epoch`) sehingga semua kandidat yang disiapkan sebelum reset ditolak, termasuk saat penghitung kembali ke angka yang sama. Reset memakai snapshot penghitung dan generasi dari pengaturan; jika sudah berubah, muat ulang sebelum reset. Receipt dan histori lama tidak dihapus.

## Pengamanan

RLS tabel tetap berlaku. Grant UPDATE pengaturan dibatasi ke kolom pengaturan biasa; penghitung dan generasi tidak dapat ditulis langsung oleh authenticated/service_role. RPC memeriksa JWT serta profil Admin aktif. Receipt berada pada skema private dengan RLS dan tanpa hak klien. Perubahan penghitung saja tidak mengubah revisi pengaturan statis, sehingga pencetakan tidak membuat form pengaturan lain usang; reset diamankan lewat generasi tersendiri.

## Berkas

- SQL migrasi: kolom penghitung/generasi, receipt privat, prepare/commit/reset RPC.
- `src/lib/certificates/export.ts`: preflight kandidat dan konfirmasi selesai.
- `src/lib/certificates/counter.ts`: validasi reset server.
- `src/app/admin/sertifikat/[id]/preview.tsx`: render dahulu, konfirmasi, lalu tampilkan unduhan.
- `src/app/admin/sertifikat/pengaturan/reset-counter.tsx`: modal reset dan status penghitung.

## Pengujian

```powershell
npm run check
npm run build
```

`test:db` memakai PGlite lokal dan tidak menghubungi Supabase hosted. Suite mencakup kandidat tanpa increment, konfirmasi berulang, kandidat bersaing, reset/generasi, konfirmasi usang, role/privilege, rollback, dan batas integer. PGlite menjalankan satu sesi; koneksi PostgreSQL beberapa sesi bersamaan belum dijalankan.

Uji manual: buat PDF → penghitung naik 1; buat ulang → naik lagi; buka Reset Nomor lalu batal → nilai tetap; konfirmasi `RESET NOMOR` → 0; buat PDF berikutnya → 1. Coba pratinjau lama setelah reset dan pastikan nomor disiapkan ulang. Jangan mengubah jam sistem untuk menguji bulan/tahun; utility sudah memiliki uji batas WIB.

## Self-review — 31 Oktober 2026

TypeScript, ESLint, **245 tes unit** dan **89 pemeriksaan database** lulus. Log tersedia di `artifacts/phase8-extra1-unit.log` dan `artifacts/phase8-extra1-db.log`.

Build produksi pada salinan QA dengan environment fixture juga lulus ([log build](../artifacts/phase8-extra1-build.log)). Build ini untuk pemeriksaan lokal dan tidak digunakan untuk deployment. Salinan QA sementara dibersihkan setelah semua pemeriksaan selesai.

Browser memakai fixture lokal: PDF pertama nomor 1, pembuatan ulang nomor 2, reset menjadi 0, lalu PDF kembali nomor 1. Ketikan huruf kecil ditolak, pembatalan tidak mengubah penghitung. Simulasi respons konfirmasi hilang menghasilkan konfirmasi ulang dengan UUID yang sama dan penghitung tetap 2, tanpa kenaikan ganda. Saat belum pasti, tautan unduh belum ditampilkan dan pilihan kertas terkunci.

PDF sesudah reset dibuka ulang dan dirender melalui Poppler: satu halaman A4, nomor 1 terlihat, tanpa kurung, tanpa nama ayah, serta tata letak tetap utuh. Modal pada viewport 390 × 844 berukuran 343 × 422 piksel dan seluruh isinya terlihat. Akun dummy sudah logout; server QA dihentikan. Pengujian tidak menyalin `.env.local` atau menghubungi Supabase hosted.

Bukti [modal reset](../artifacts/phase8-extra1-reset-modal.png), [penghitung 0](../artifacts/phase8-extra1-counter-zero.png), [modal seluler](../artifacts/phase8-extra1-reset-mobile.png), dan [render PDF](../artifacts/phase8-extra1-pdf-render.png).

Berhenti pada Fitur Tambahan 1 dan tunggu konfirmasi sebelum Fitur Tambahan 2.
