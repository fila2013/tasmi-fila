# Fase 3 — Administrasi pengguna dan master data

Fase ini mencakup akun Guru (buat/edit/aktifkan/nonaktifkan/reset password/hapus), CRUD kelas dan warna, kontrol sesi input, ringkasan Admin dari database, dan ubah kata sandi Admin sesuai PRD. Formulir Guru, monitoring/verifikasi, Excel, dan sertifikat belum dikerjakan.

## Setup

Tidak ada environment koneksi baru. Tetap gunakan tiga variabel yang sudah terisi:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SECRET_KEY=...
```

Pada pemeriksaan 23 Oktober 2026, Auth/key valid, empat tabel tersedia, enam kelas tersedia, seed pengaturan ada, dan admin terhubung ke Auth terkonfirmasi. Pendaftaran publik masih aktif: matikan **Allow new users to sign up** pada Dashboard Authentication agar sesuai PRD.

Sebelum menggunakan hapus Guru, jalankan **migrasi baru ini saja** di SQL Editor:

[`supabase/migrations/20261023000100_phase_3_teacher_deletion.sql`](../supabase/migrations/20261023000100_phase_3_teacher_deletion.sql)

Migrasi mengubah FK profil → Auth menjadi `ON DELETE CASCADE`. FK riwayat → profil tetap `ON DELETE RESTRICT`. Dengan demikian, satu panggilan Auth Admin API dapat menghapus akun tanpa riwayat beserta profil dalam satu transaksi. Jika ada riwayat, transaksi penghapusan ditolak dan keduanya tetap utuh. Tidak ada perubahan kolom atau penghapusan data oleh migrasi ini. File ini belum dijalankan oleh agen pada proyek hosted.

`check:supabase` memeriksa API/key/tabel/seed, bukan introspeksi aksi foreign key; keberhasilan perintah tersebut tidak menggantikan penerapan migrasi.

## Halaman dan perilaku

| Rute | Fitur |
| --- | --- |
| `/admin` | Jumlah Guru aktif, kelas aktif, status sesi; semua bersumber dari database |
| `/admin/pengguna` | Buat Guru, edit nama/username/status, reset password, hapus akun tanpa riwayat; daftar 20 akun per halaman |
| `/admin/kelas` | Tambah/edit/hapus kelas, color picker dan HEX, aktif/nonaktif |
| `/admin/pengaturan` | Buka/tutup sesi input dengan nilai boolean tujuan yang eksplisit |
| `/admin/akun` | Ubah password Admin sendiri dengan verifikasi password saat ini dan konfirmasi password baru |

Semua halaman dan Server Action memeriksa Admin aktif, terpisah dari pemeriksaan proxy. Field role dari browser tidak dipercaya. CRUD Guru tidak dapat mengubah/menghapus akun Admin atau akun dirinya sendiri.

### Akun Guru

- Admin memasukkan nama lengkap, username, dan password awal. Role selalu `guru` di server; tidak dapat dipromosikan melalui manipulasi form.
- Username dinormalisasi menjadi huruf kecil dan harus unik. Guru masuk memakai username tersebut.
- Auth Admin API membuat identitas email internal acak pada domain `.invalid`; email internal tidak ditampilkan/diperlukan Guru dan tidak digunakan mengirim undangan. Nama/username adalah data profil utama.
- Email internal tetap sama saat username diganti, sehingga perubahan username cukup menyentuh satu profil database.
- Jika penyimpanan profil gagal, layanan mencoba membatalkan akun Auth yang baru dibuat. Kegagalan kompensasi menghasilkan pesan peninjauan dengan ID akun, bukan sukses palsu. Tidak ada password/token di response atau log.
- Status Nonaktif dapat dibalik menjadi Aktif. RLS dan guard membaca status database sehingga request berikutnya dari akun nonaktif ditolak.
- Reset password menggunakan Auth Admin API setelah target terbukti Guru. Password baru mengikuti validasi minimal 8 karakter dan maksimal 72 byte UTF-8 serta kebijakan tambahan Supabase.
- Hapus memerlukan pengetikan username yang tepat. Guru dengan riwayat Tasmi’ ditolak; nonaktifkan akun untuk mempertahankan pelaporan nama Guru. Pemeriksaan FK tetap melindungi jika riwayat muncul bersamaan setelah pemeriksaan aplikasi.
- Tidak pernah menghapus profil lebih dahulu lalu Auth. Tidak memakai Auth soft-delete sebagai pengganti status Nonaktif.

### Kelas dan sesi

- Nama kelas wajib dan unik; warna harus `#RRGGBB` dan disimpan sebagai HEX huruf kecil.
- Kelas yang direferensikan catatan Tasmi’ tidak dapat dihapus. Gunakan Nonaktif untuk menjaga riwayat.
- Mutasi kelas dan sesi menggunakan klien SSR sehingga RLS tetap berlaku, bukan service key.
- Tidak ada laporan sukses jika update/delete tidak menghasilkan baris. Kondisi data hilang, duplikat, FK, dan jaringan ditampilkan dengan pesan aman.
- Tombol sesi mengirim `true` atau `false` secara eksplisit; pengiriman ulang tidak membalik status secara tak sengaja. Nilai teks `"false"` tidak pernah diproses dengan `Boolean("false")`.
- Kontrol ini mengubah aturan database sekarang. Formulir dan dashboard Guru yang mengikuti sesi dibangun pada Fase 4; kelas dropdown Fase 4 harus memfilter `is_active = true`.

### Password Admin

Menggunakan Auth biasa dengan sesi Admin saat ini, bukan service key. Identitas/email diambil dari `auth.getUser()`, password lama diverifikasi, dan identitas sesi diperiksa kembali sebelum `updateUser`. ID/email target yang dikirim dari form tidak bisa digunakan untuk mengubah akun lain. Password tidak di-trim.

## Cara menguji

```powershell
npm run check
npm run build
npm run check:supabase
npm run dev
```

`check` mencakup unit test layanan dan eksekusi SQL asli pada PostgreSQL tertanam. Tes meliputi role palsu/nonaktif, payload role tambahan, identitas target, nilai boolean, nama/warna, duplikat, kegagalan Auth/profil, pembatalan pembuatan, update nol baris, FK, password dan konfirmasi, serta penghapusan atomik. PGlite mensimulasikan role layanan Auth tanpa izin tabel aplikasi untuk memastikan cascade tidak bergantung pada hak superuser pengujian. Unit test tidak membuat/mengubah/menghapus akun live.

Hasil self-review dan verifikasi 23 Oktober 2026:

- `npm run check` lulus: lint, TypeScript, 92 unit test, dan 22 kelompok uji SQL/RLS.
- `npm run build` lulus untuk semua halaman Fase 3.
- Login Admin dengan Supabase live berhasil. Halaman pengguna, enam kelas, pengaturan sesi, dan form password Admin dapat dibuka.
- Form pengguna menolak username berisi spasi; form kelas menolak nama berisi spasi saja. Pesan validasi tampil dan tidak ada data yang dibuat.
- Tampilan kelas diuji pada viewport 390 × 844 tanpa overflow horizontal. Console browser tidak melaporkan error atau warning selama pemeriksaan.
- Rute Admin tanpa cookie mengarah ke login dengan respons privat/no-store. Bundle JavaScript publik tidak memuat secret key atau password seed.
- Tidak ada akun, kelas, status sesi, atau password live yang diubah. Mutasi sukses di Supabase hosted masih perlu diuji manual setelah migrasi baru diterapkan; hasil unit/SQL tidak dianggap sebagai bukti bahwa migrasi hosted sudah terpasang.

Bukti tampilan: [`artifacts/phase-3-pengguna.png`](../artifacts/phase-3-pengguna.png).

Uji manual setelah migrasi diterapkan:

1. Masuk sebagai Admin; pastikan ringkasan sesuai data dan link sidebar membuka halaman yang benar.
2. Buat satu Guru uji. Username duplikat ditolak; password tidak ditampilkan kembali.
3. Ubah nama/username; gunakan username baru untuk login sebagai Guru. Ubah status menjadi Nonaktif dan pastikan akses Guru ditolak, lalu aktifkan kembali.
4. Reset password Guru dan verifikasi login menggunakan password baru.
5. Hapus Guru uji tanpa riwayat setelah mengetik username; pastikan Auth dan profil sama-sama hilang. Guru dengan riwayat harus ditolak dan tetap tersimpan.
6. Tambah kelas uji, ubah warna melalui picker/HEX, nonaktifkan, dan hapus jika belum direferensikan. Nama duplikat/warna tidak valid ditolak.
7. Buka dan tutup sesi pada halaman pengaturan; muat ulang untuk memastikan status tersimpan. Jangan membuka sesi produksi hanya untuk pengujian tanpa mempertimbangkan jadwal sekolah.
8. Ubah password Admin hanya saat Anda memang ingin menggantinya; password lama wajib benar, konfirmasi wajib sama. Tidak ada password Admin live yang diubah selama pengembangan.
9. Tanpa sesi atau dengan role Guru, coba semua rute Admin: akses ditolak. Pemeriksaan server juga berlaku ketika Server Action dipanggil secara langsung.

Acuan: [Auth Admin createUser](https://supabase.com/docs/reference/javascript/auth-admin-createuser), [deleteUser](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser), dan [FK profil menurut Supabase](https://supabase.com/docs/guides/auth/managing-user-data).
