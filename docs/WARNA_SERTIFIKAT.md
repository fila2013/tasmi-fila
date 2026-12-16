# Mode warna sertifikat: RGB dan CMYK

Admin dapat menyimpan **Mode warna PDF bawaan** pada `/admin/sertifikat/pengaturan`, di bagian Logo & ukuran cetak. Pilihan yang sama tersedia di halaman preview sebagai **Mode warna PDF**, untuk mengganti mode satu ekspor tanpa mengubah bawaan sekolah.

- **RGB · digital / layar**: ekspor PNG seperti sebelumnya, kemudian dimasukkan ke PDF RGB.
- **CMYK · cetak (profil umum)**: seluruh gambar sertifikat, termasuk logo, dikonversi menggunakan profil ICC CMYK bawaan libvips/Sharp. JPEG empat kanal kualitas 100 dan chroma 4:4:4 disematkan langsung sebagai `/DeviceCMYK` di PDF. Gambar tidak dilewatkan kembali ke canvas browser sesudah konversi, karena itu akan mengubahnya menjadi RGB lagi.

Ukuran A4/F4 dan resolusi 300 dpi tetap berlaku. Nama berkas memiliki akhiran `-RGB.pdf` atau `-CMYK.pdf`. Mengganti pilihan menghapus tautan unduh lama; buat PDF kembali untuk mendapatkan file sesuai pilihan terbaru. File yang sudah diunduh tidak diubah.

## Penerapan database (sekali)

Jalankan SQL `supabase/migrations/20261214000100_certificate_color_mode.sql` melalui Supabase SQL Editor, setelah seluruh migrasi sebelumnya, terakhir `20261031000100_phase_8_certificate_counter_reset.sql`.

Migrasi menambah `system_settings.certificate_color_mode` (`rgb` / `cmyk`), dengan bawaan `rgb` untuk mempertahankan hasil lama. Izin UPDATE kolom diberikan melalui RLS Admin aktif yang sudah ada. Penghitung dan epoch tetap tidak dapat diubah langsung. Trigger revisi yang sudah ada otomatis memperhitungkan kolom baru.

Jika kolom mode warna belum tersedia, Preview Sertifikat memakai RGB sebagai bawaan dan tetap mengizinkan pilihan RGB atau CMYK untuk setiap ekspor. Migrasi mengaktifkan penyimpanan pilihan bawaan sekolah. Pengujian menggunakan database lokal.

## Penggunaan

1. Buka Pengaturan sertifikat, pilih Mode warna PDF bawaan, lalu Simpan pengaturan sertifikat.
2. Buka atau muat ulang preview sertifikat yang sudah terverifikasi.
3. Pilih ukuran kertas dan Mode warna PDF untuk ekspor kali ini.
4. Klik Buat PDF · 300 dpi, tunggu selesai, lalu Unduh PDF. Mode dicantumkan pada notifikasi, tautan unduh, dan nama file.

Penghitung bertambah setelah rendering, konversi, dan pembacaan PDF berhasil. Kegagalan konversi tidak menghasilkan download atau menaikkan nomor. Saat menunggu konfirmasi nomor yang belum pasti, ukuran kertas dan mode dikunci agar retry tetap memakai berkas/request UUID yang sama.

## Batas warna dan pratinjau

Preview HTML tetap menggunakan RGB layar, bukan soft-proof CMYK. Konversi ini menghasilkan PDF CMYK asli dengan profil konversi umum; bukan sertifikasi PDF/X, OutputIntent ICC khusus mesin cetak, atau fitur unggah profil percetakan. Tidak ada jaminan semua printer memerlukan CMYK atau warna cetak sama persis dengan layar. Ikuti persyaratan operator percetakan, printer, tinta, dan kertas; lakukan proof cetak bila presisi warna diperlukan.

RGB diproses sepenuhnya di browser. Untuk CMYK, gambar hasil render dikirim hanya ke backend aplikasi sendiri melalui endpoint Admin terautentikasi, diproses dalam memori, dan tidak disimpan ke Storage atau layanan eksternal. Endpoint memeriksa peran aktif, origin aplikasi, UUID, revisi catatan, status verifikasi, MIME PNG, batas 4 MiB, satu gambar statis, serta ukuran piksel A4/F4 300 dpi. Konversi memiliki batas waktu 20 detik. PDF yang ternyata masih RGB ditolak oleh pembuat PDF ketika CMYK dipilih.

## Kode dan pengujian

- UI: `src/app/admin/sertifikat/pengaturan/form.tsx` dan `src/app/admin/sertifikat/[id]/preview.tsx`.
- Validasi/persistensi: `src/lib/certificates/color-mode.ts`, `settings-validation.ts`, `settings.ts` dan Server Action sertifikat.
- Renderer: `src/lib/certificates/pdf.ts` dan `raster.ts`.
- Konversi/keamanan: `src/lib/certificates/cmyk.ts` serta `src/app/admin/sertifikat/[id]/warna-cmyk/route.ts`.

```powershell
npm run check
npm run build
```

Suite warna memeriksa konversi nyata empat kanal dan profil ICC, struktur `/DeviceCMYK` dan `/DeviceRGB`, ukuran A4/F4, penolakan RGB yang menyamar sebagai CMYK, validasi gambar, batas body stream, otorisasi, origin, revisi, error yang aman, dan private/no-store. Suite database menjalankan migrasi dan RLS asli secara lokal, termasuk perubahan mode dua arah, revisi preview, serta perlindungan counter/epoch.

Referensi teknis: [Sharp ICC profile](https://sharp.pixelplumbing.com/api-output/#withiccprofile), [jsPDF image embedding](https://parallax.github.io/jsPDF/docs/modules_addimage.js.html). Pengujian lokal bukan uji cetak fisik atau verifikasi Supabase hosted.

## Self-review — 14 Desember 2026

Seluruh 261 tes unit dan 96 pemeriksaan database lokal lulus, beserta TypeScript dan ESLint. Database lokal menjalankan migrasi baru dan memastikan Guru tetap tidak dapat mengubah mode, sedangkan Admin dapat menggantinya dua arah tanpa mengubah penghitung.

Browser dengan build produksi dan fixture memori berhasil menyimpan CMYK sebagai bawaan, mempertahankannya setelah muat ulang, membuat PDF CMYK A4, menggantinya ke RGB untuk ekspor berikutnya, serta membuat CMYK F4 untuk sertifikat satu Juz. Saat mode diubah, tautan file sebelumnya hilang. Bawaan kemudian berhasil disimpan kembali ke RGB; penghitung tetap 3 karena menyimpan pilihan warna tidak menerbitkan sertifikat. Pengaturan pada viewport 390 × 844 tidak melampaui lebar layar (lebar dokumen dan scroll sama-sama 375 piksel).

Pemeriksaan berkas memakai pypdf dan render Poppler, bukan hanya ekstensi/nama file:

| Berkas uji | Ruang warna gambar dalam PDF | Halaman | Ukuran fisik | Raster |
| --- | --- | --- | --- | --- |
| CMYK A4 / Mutqin | `/DeviceCMYK` | 1 | 210 × 297 mm | 2480 × 3508 |
| RGB A4 / Mutqin | `/DeviceRGB` | 1 | 210 × 297 mm | 2480 × 3508 |
| CMYK F4 / Satu Juz | `/DeviceCMYK` | 1 | 210 × 330 mm | 2480 × 3898 |

Ketiga hasil render diperiksa secara visual: latar putih dan warna tidak terbalik, tulisan/Arab, logo, tabel, bingkai, tanggal, serta tanda tangan terbaca dan tidak terpotong. Perbedaan warna RGB/CMYK adalah bagian dari konversi gamut, bukan perubahan warna kelas yang tersimpan.

Self-review juga mengunci pilihan warna/kertas sampai halaman siap, serta mempertahankan pesan kesalahan layout saat mode diganti. Pada build final, pergantian RGB → CMYK → RGB diverifikasi lagi, termasuk kontrol preview ponsel tanpa overflow. Console browser tidak melaporkan error pada pemeriksaan akhir. Build final lulus; percobaan build sempat berhenti karena pemberitahuan keamanan Next.js yang sama dengan pembaruan sebelumnya, lalu perintah yang sama berhasil setelah diulang. Pembaruan paket keamanan tidak termasuk perubahan ini dan belum dilakukan.

Bukti: [pengaturan](../artifacts/certificate-color-settings.jpg), [preview setelah CMYK selesai](../artifacts/certificate-color-preview.jpg), [pengaturan ponsel](../artifacts/certificate-color-mobile.jpg), [preview ponsel](../artifacts/certificate-color-mobile-preview.jpg), [audit ruang warna](../artifacts/certificate-color-pdf-audit.json), [render CMYK A4](../artifacts/certificate-color-cmyk-render.png), [render RGB A4](../artifacts/certificate-color-rgb-render.png), dan [render CMYK F4](../artifacts/certificate-color-f4-render.png). [Log build final](../artifacts/certificate-color-build-complete.log). PDF perantara memakai data contoh dan tidak diterbitkan sebagai sertifikat nyata.
