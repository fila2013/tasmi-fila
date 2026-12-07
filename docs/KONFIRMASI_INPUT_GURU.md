# Konfirmasi wali kelas sebelum input Tasmi’

Ketika Guru membuka Input Tasmi’, dialog mengingatkan agar Guru sudah berkoordinasi dengan wali kelas. Wali kelas diminta mengabarkan Tasmi’ kepada orang tua dan memastikan penulisan nama lengkap anak serta nama ayah.

- **Sudah dikabarkan** membuka formulir input.
- **Belum, kembali ke dashboard** mengarahkan ke `/guru`.
- Escape juga kembali ke dashboard; tidak membuka formulir.

Pengingat dipasang di halaman `/guru/input`, sehingga berlaku dari menu sidebar, tombol Input Tasmi’ baru pada dashboard, dan tautan langsung. Formulir belum dipasang ke DOM sebelum konfirmasi. Fokus awal berada pada tombol Belum; dialog native menjaga fokus berada di dalam popup. Tombol dikunci saat proses kembali ke dashboard berlangsung.

Konfirmasi berlaku selama kunjungan formulir tersebut; tidak disimpan di localStorage, cookie, atau database. Memuat ulang halaman atau masuk kembali melalui navigasi baru meminta konfirmasi lagi. Setelah satu data berhasil dikirim, formulir tetap dapat dipakai selama kunjungan yang sama.

Pemeriksaan autentikasi, sesi input, dan kelas aktif tetap dijalankan lebih dahulu. Jika sesi ditutup atau kelas belum tersedia, halaman menampilkan pemberitahuan yang sudah ada. Konfirmasi tidak mengubah kewajiban atau validasi field Nama Ayah yang tetap opsional. Pengingat ini tidak mengirim pesan otomatis ke wali kelas/orang tua.

## Berkas

- `src/app/guru/input/confirmation.tsx`: dialog, konfirmasi lokal, serta navigasi batal.
- `src/app/guru/input/page.tsx`: membungkus formulir yang sudah lolos pemeriksaan sesi dan kelas.

Tidak ada SQL, perubahan RLS, environment, atau dependensi tambahan.

## Uji ulang

```powershell
npm run typecheck
npx eslint src/app/guru/input/confirmation.tsx src/app/guru/input/page.tsx
npm run build
```

1. Masuk sebagai Guru, klik Input Tasmi’ dari sidebar. Popup harus muncul sebelum field nama siswa dapat diisi.
2. Klik Belum, kembali ke dashboard. Pastikan URL menjadi `/guru`.
3. Klik Input Tasmi’ baru dari dashboard, lalu klik Sudah dikabarkan. Formulir nama siswa, nama ayah, jadwal, Juz, dan nilai harus tampil.
4. Buka menu Dashboard lalu Input Tasmi’ lagi. Konfirmasi harus diminta kembali. Coba muat ulang `/guru/input` dan membuka URL langsung.
5. Tekan Escape pada dialog. Pastikan kembali ke dashboard dan formulir tidak terbuka.
6. Periksa pada ponsel: seluruh isi dialog dan kedua tombol harus terbaca dan dapat digunakan.

## Hasil self-review — 7 Desember 2026

- TypeScript, ESLint kedua berkas kode yang diubah, dan `git diff --check` lulus.
- Build produksi lulus setelah pengulangan. Percobaan pertama berhenti setelah kompilasi/optimasi karena pemberitahuan keamanan Next.js yang sama dengan pemeriksaan sebelumnya; dependensi belum diperbarui.
- Browser memakai build produksi dengan fixture loopback. URL langsung, sidebar Input Tasmi’, dan tombol Input Tasmi’ baru dari dashboard sama-sama meminta konfirmasi. Sebelum konfirmasi, jumlah field nama siswa di DOM adalah nol; fokus awal berada pada tombol Belum.
- Sudah dikabarkan menampilkan nama siswa, nama ayah, serta empat field nilai. Belum dan Escape mengarah ke `/guru`. Berpindah ke Dashboard lalu masuk lagi meminta konfirmasi kembali. Setelah menyetujui lalu memuat ulang halaman, konfirmasi juga diminta kembali dan field nama siswa belum ditampilkan.
- Dialog pada viewport 390 × 844 berukuran 358 × 469 piksel dan seluruhnya berada di layar. Kedua tindakan tetap bekerja di ponsel. Tidak ada error console pada pemeriksaan akhir.

Bukti [desktop](../artifacts/tasmi-input-confirmation-desktop.jpg) dan [ponsel](../artifacts/tasmi-input-confirmation-mobile.jpg). [Log build akhir](../artifacts/tasmi-input-confirmation-build-retry.log). Pengujian menggunakan environment dummy tanpa membaca/menyalin `.env.local`, mengirim data Tasmi’, atau mengubah Supabase hosted.
