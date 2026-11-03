# Fase 8 — Pembaruan 2: Penomoran sertifikat dinamis

**Perilaku penomoran tetap per catatan di bawah ini telah digantikan oleh [Fitur Tambahan 1](FASE_8_TAMBAHAN_1.md)**: penghitung global bertambah setelah PDF berhasil dibuat dan menyediakan Reset Nomor.

Admin cukup mengisi bagian tengah nomor surat, misalnya `/STT/421.2-SDIT FILA/`. Saat **Buat PDF** diklik, aplikasi menggabungkannya dengan nomor urut dari database serta bulan Romawi dan tahun saat itu dalam WIB:

```text
{nomor_urut}{bagian_tengah}{bulan_romawi}/{tahun}
1/STT/421.2-SDIT FILA/X/2026
```

Nama penerima sertifikat tetap nama siswa asli. Pembaruan ini mencakup penomoran; penggantian logo sidebar pada Pembaruan 3 menunggu instruksi berikutnya.

Revisi **31 Oktober 2026** menghapus tanda kurung di sekitar nomor urut serta bulan/tahun pada pratinjau dan PDF. Contoh pada pengaturan juga diperbarui. Tidak memerlukan migrasi SQL tambahan; muat ulang pratinjau lalu klik **Buat PDF** untuk menghasilkan berkas dengan format terbaru.

Pemeriksaan revisi: 24 tes terfokus (penomoran, ekspor, dan model PDF) serta ESLint pada berkas yang diperbarui lulus. Ulangi tes dengan `node --import tsx --test tests/certificate-numbering.test.mjs tests/certificate-export.test.mjs tests/certificate-pdf.test.mjs`.

## Pemasangan SQL

1. Pastikan seluruh migrasi Fase 1–6, Fase 7 Pembaruan 1–4, dan Fase 8 Pembaruan 1 sudah diterapkan.
2. Di Supabase Dashboard → SQL Editor, jalankan seluruh isi [`20261030000400_phase_8_certificate_numbering.sql`](../supabase/migrations/20261030000400_phase_8_certificate_numbering.sql) **sekali** setelah migrasi `20261030000300_phase_8_father_name.sql`.
3. Muat ulang aplikasi, lalu buka `/admin/sertifikat/pengaturan` dan periksa **Nomor surat (bagian tengah)** sebelum membuat PDF.

Migrasi belum diterapkan ke Supabase hosted selama pengembangan. Tidak ada environment variable atau dependensi baru. Pengujian memakai database dan fixture lokal.

Migrasi menghapus pasangan pembungkus lama yang lengkap, seperti `(1)` di depan dan `(VI/2026)` di belakang, lalu memastikan batas `/` di kedua sisi bagian tengah. Contoh `(1)/STT/421.2-SDIT FILA/(VI/2026)` menjadi `/STT/421.2-SDIT FILA/`. Nilai statis lama tanpa pembungkus, seperti `STT/421.2-SDIT FIL`, menjadi `/STT/421.2-SDIT FIL/`; kode sekolah yang sudah diatur tetap dipertahankan. Nilai dengan pembungkus tidak lengkap atau karakter terlarang ditolak oleh constraint, sehingga migrasi gagal secara atomik dan isian lama dapat diperiksa dahulu.

Migrasi membuat ledger kosong dengan nomor awal 1. Nomor dari PDF yang sudah diunduh sebelum pembaruan tidak diimpor otomatis karena aplikasi sebelumnya tidak menyimpan riwayat penerbitannya. Berkas PDF lama tidak diubah oleh migrasi ini.

## Pengaturan dan penerbitan

Bagian tengah wajib diawali dan diakhiri `/`, maksimal 100 karakter, serta memiliki isi selain slash/spasi. Spasi di tepi input dibuang; tanda kurung, baris baru, dan karakter kontrol ditolak. Admin tidak perlu mengisi nomor urut ataupun bulan/tahun.

Membuka daftar atau pratinjau melalui GET tidak menerbitkan nomor. Sebelum **Buat PDF** diklik, baris nomor pada pratinjau menampilkan petunjuk bahwa nomor akan dibuat otomatis. Setelah pemeriksaan server berhasil, nomor lengkap dipasang pada pratinjau dan dipakai untuk render PDF.

Nomor urut menggunakan sequence `bigint` PostgreSQL dan ledger privat dengan satu baris per ID catatan Tasmi’. Urutan ini tidak bergantung pada jumlah siswa, urutan tabel, indeks halaman, tanggal Tasmi’, atau jumlah data yang masih tersimpan. Dua permintaan untuk catatan yang sama dikunci pada baris catatan, sehingga mendapat nomor urut yang sama. Catatan berbeda mendapat nomor urut berbeda. Angka dikirim ke JavaScript sebagai string agar nilai besar tetap presisi.

Cetak ulang mempertahankan **nomor urut**. Bulan Romawi dan tahun dihitung kembali dari jam database pada setiap klik **Buat PDF**, dikonversi ke `Asia/Jakarta`. Contoh nomor urut 1 pada Oktober 2026 berakhir `X/2026`; bila dibuat ulang pada November, nomor urutnya tetap 1 dan akhirannya menjadi `XI/2026`. Bagian tengah mengikuti pengaturan terbaru setelah pratinjau dimuat ulang. Tanggal capaian Tasmi’ dan tanggal Hijriyah sertifikat tetap memakai logika sebelumnya.

Ledger tidak memiliki foreign key yang menghapusnya bersama catatan Tasmi’. Hapus satuan, hapus per tanggal, serta hapus seluruh data Tasmi’ mempertahankan nomor yang pernah dialokasikan dan tidak mereset sequence. Ledger hanya menyimpan UUID catatan, nomor urut, dan waktu penerbitan pertama; data siswa tidak disalin ke ledger.

Nomor boleh memiliki celah. Sequence PostgreSQL tidak menjanjikan nomor tanpa celah setelah rollback, dan nomor dapat sudah tersimpan ketika render PDF atau jaringan gagal. Mengulangi proses untuk catatan yang sama memakai kembali nomor urut yang tersimpan. Aplikasi tidak dapat memastikan apakah pengguna telah menyelesaikan penyimpanan berkas di komputernya; penerbitan berarti nomor sudah dialokasikan di database, bukan bukti bahwa PDF telah diunduh.

## Otorisasi dan konsistensi

Server Action memeriksa Admin aktif sebelum membaca data atau menerbitkan nomor. RPC `issue_tasmi_certificate_number(...)` memeriksa ulang JWT authenticated dan profil Admin aktif, status `telah_tertasmi`, revisi catatan/pengaturan, serta nama/warna kelas. Pemeriksaan dilakukan sambil mengunci baris yang bersangkutan. Catatan pending, hilang, atau pratinjau usang tidak mendapat nomor baru.

Fingerprint isi pratinjau tetap diperiksa server sebelum RPC, termasuk bagian tengah nomor, identitas kelas, logo, dan pengaturan cetak. RPC mengulang pemeriksaan snapshot yang diperlukan agar perubahan di antara pembacaan awal dan alokasi ditolak. Hasil RPC yang tidak sesuai kontrak juga ditolak sebelum PDF dibuat.

Ledger dan sequence berada dalam skema privat tanpa akses langsung bagi klien. RPC memakai `SECURITY DEFINER`, `search_path` kosong, dan pemeriksaan role dari profil tersimpan. Guru, akun nonaktif, pengguna tanpa sesi, dan pemanggilan langsung dengan peran yang salah tidak dapat menerbitkan nomor. Kredensial service-role tidak dipakai pada alur aplikasi.

## Berkas utama

| Berkas | Fungsi |
| --- | --- |
| [`20261030000400_phase_8_certificate_numbering.sql`](../supabase/migrations/20261030000400_phase_8_certificate_numbering.sql) | Normalisasi pengaturan, ledger/sequence privat, dan RPC penerbitan |
| [`src/lib/certificates/numbering.ts`](../src/lib/certificates/numbering.ts) | Validasi bagian tengah/sequence, bulan Romawi, periode WIB, dan penggabungan nomor |
| [`src/lib/certificates/settings-validation.ts`](../src/lib/certificates/settings-validation.ts) | Skema pengaturan bagian tengah nomor surat |
| [`src/app/admin/sertifikat/pengaturan/form.tsx`](../src/app/admin/sertifikat/pengaturan/form.tsx) | Label, placeholder, dan penjelasan input Admin |
| [`src/lib/certificates/model.ts`](../src/lib/certificates/model.ts) | Petunjuk nomor otomatis pada pratinjau awal |
| [`src/lib/certificates/export.ts`](../src/lib/certificates/export.ts) | Pemeriksaan pratinjau dan pemanggilan RPC sebelum ekspor |
| [`src/app/admin/sertifikat/[id]/preview.tsx`](../src/app/admin/sertifikat/[id]/preview.tsx) | Memasang nomor terbit pada lembar sebelum render PDF |
| [`src/types/database.ts`](../src/types/database.ts) | Kontrak tipe RPC |

## Pengujian

Jalankan dari folder proyek:

```powershell
npm run check
npm run build
```

`check` menjalankan lint, TypeScript, seluruh tes unit, dan tes database PGlite lokal. Pemeriksaan yang telah selesai: lint dan TypeScript lulus, **241 tes unit** lulus, serta **80 pemeriksaan database** lulus. Pengujian database ini tidak mengubah Supabase hosted. Build produksi terakhir pada salinan QA dengan environment fixture juga lulus; [log build](../artifacts/phase8-update2-build.log) dan [log unit](../artifacts/phase8-update2-unit-tests.log) tersedia. Build QA tidak digunakan untuk deployment.

Cakupan mencakup 12 bulan Romawi, pergantian bulan/tahun pada batas waktu WIB, tanggal tidak valid, presisi bigint, penolakan nomor penuh pada input Admin, izin RPC/ledger, revisi usang, pending/deleted record, pemakaian ulang nomor, nomor berbeda antarsiswa, dan ledger yang tetap utuh setelah penghapusan/reset. PGlite memakai satu sesi; penguncian PostgreSQL beberapa sesi bersamaan belum diuji melalui koneksi hosted.

Untuk memeriksa alur setelah migrasi:

1. Masuk sebagai Admin aktif. Simpan `/STT/421.2-SDIT FILA/` pada **Nomor surat (bagian tengah)**. Coba nomor penuh dengan `(1)` dan `(VI/2026)`; pengaturan harus ditolak dengan pesan validasi.
2. Buka pratinjau siswa yang sudah terverifikasi. Baris nomor belum mengandung nomor urut terbit. Klik **Buat PDF** dan pastikan nomor lengkap muncul pada pratinjau serta berkas hasilnya; akhiran sesuai bulan/tahun saat ini dalam WIB.
3. Buat PDF kembali untuk siswa yang sama, termasuk setelah memuat ulang halaman. Nomor urut harus tetap sama.
4. Buat PDF untuk siswa terverifikasi lain. Nomor urut harus berbeda. Urutan tampilan Monitoring atau tanggal Tasmi’ tidak menentukan nomor tersebut.
5. Ubah pengaturan pada tab lain lalu gunakan pratinjau lama. Pembuatan PDF harus ditolak sampai pratinjau dimuat ulang. Ulangi dengan perubahan warna/nama kelas untuk memeriksa fingerprint isi.
6. Pastikan catatan pending belum dapat dibuatkan sertifikat. Pergantian bulan/tahun cukup diperiksa melalui tes utility; tidak perlu mengubah jam komputer atau database produksi.

## Pemeriksaan browser dan PDF lokal — 30 Oktober 2026

Pemeriksaan dan gambar di bagian ini merekam format awal sebelum penghapusan tanda kurung pada revisi 31 Oktober 2026.

Pengaturan berhasil menyimpan `/STT/421.2-SDIT FILA/` pada fixture Admin. Pembuatan PDF pertama menghasilkan `(1)/STT/421.2-SDIT FILA/(X/2026)` untuk Khayna Najwa Putri Yansyah. Klik pembuatan ulang tetap memakai nomor urut 1; siswa kedua mendapat nomor urut 2. Pratinjau sebelum klik belum menerbitkan nomor.

PDF hasil aplikasi dibuka ulang dan dirender melalui Poppler: satu halaman A4, **210 × 297 mm**, dengan nomor lengkap terbaca dan nama ayah tidak ikut tercetak. Bukti [pratinjau nomor](../artifacts/phase8-number-preview.png) dan [render PDF](../artifacts/phase8-number-pdf-render.png). Pengujian browser memakai data dummy dalam memori; pengujian SQL sebenarnya dijalankan terpisah melalui PGlite. Akun dummy sudah logout dan server QA dihentikan.

Pratinjau juga diberi key berdasarkan identitas catatan, revisi catatan/pengaturan, dan fingerprint isi agar state nomor maupun tautan unduhan tidak terbawa ketika snapshot berubah. Salinan QA tidak menyalin `.env.local` dan tidak mengganggu server dev utama.

Pembaruan ini berhenti pada Fase 8 Pembaruan 2.
