# Nilai pada dashboard Guru

Bagian **Data terbaru Anda** pada `/guru` kini menampilkan Fashohah, Tajwid, Kelancaran, dan Kompilasi untuk setiap catatan. Nama siswa, tanggal, jam WIB, Juz/Mutqin, serta status tetap tersedia. Nilai terlihat pada status Menunggu verifikasi maupun Telah Tertasmi, termasuk ketika sesi input ditutup.

Keempat nilai ditampilkan langsung dari kolom `score_fashohah`, `score_tajwid`, `score_kelancaran`, dan `score_kompilasi` di `tasmi_records`. Query memakai sesi SSR Guru, filter `teacher_id = profile.id`, serta RLS kepemilikan yang sudah ada. Batas lima pengiriman terbaru dan penghitung dashboard tetap mengikuti perilaku sebelumnya.

Kode utama: `src/app/guru/page.tsx`. Tipe catatan mengikuti tipe database; label nilai memakai `SCORE_FIELDS` agar konsisten dengan form input. Rincian nilai berupa definition list: empat kolom di desktop dan dua kolom di layar kecil. Tidak ada tombol edit atau penyimpanan baru.

Tidak diperlukan SQL, perubahan RLS, environment, atau dependensi tambahan.

## Cara memeriksa

```powershell
npm run typecheck
npx eslint src/app/guru/page.tsx scripts/preview-guru-fixture.mjs
npm run build
```

1. Masuk sebagai Guru, buka `/guru`, dan periksa bagian Data terbaru Anda.
2. Cocokkan empat nilai dengan data yang sebelumnya dikirim untuk siswa tersebut.
3. Pastikan catatan pending dan terverifikasi sama-sama menampilkan nilai. Cek juga catatan Mutqin.
4. Periksa pada ponsel: nilai tersusun dua kolom, nama panjang membungkus, dan status tetap terbaca.
5. Catatan dari Guru lain tidak boleh muncul. Menutup sesi input tidak menghilangkan nilai yang sudah tersimpan.

Fixture lokal `scripts/preview-guru-fixture.mjs` mendukung kontrol stdin `{"seedDashboard":true}` untuk menambahkan lima catatan milik Guru contoh dan satu catatan pemilik lain. Fixture hanya menyimpan data di memori dan tidak menghubungi Supabase hosted. Data awal tetap kosong jika kontrol ini tidak digunakan.

## Self-review — 7 Desember 2026

- TypeScript dan ESLint pada dua berkas kode yang diubah lulus; sintaks fixture dan `git diff --check` juga lulus.
- Build produksi di salinan QA lulus setelah pengulangan. Build pertama berhenti setelah kompilasi/optimasi karena pemberitahuan keamanan Next.js yang terpasang; dependensi tidak diubah. Peringatan tersebut tetap perlu ditindaklanjuti terpisah dari penambahan tampilan nilai ini.
- Browser dengan data contoh memastikan lima catatan milik Guru tampil, masing-masing dengan empat nilai yang sesuai. Catatan pending dan terverifikasi, termasuk Mutqin, menampilkan nilai. Catatan pemilik lain tidak tampil dan penghitung tetap menunjukkan lima catatan milik Guru.
- Pada viewport 390 × 844, nilai tersusun dua kolom. Lebar dokumen dan scroll sama-sama 375 piksel; nama panjang membungkus dan status terbaca. Console browser tidak melaporkan error selama pemeriksaan.

Bukti: [desktop](../artifacts/guru-dashboard-scores-desktop.jpg) dan [ponsel](../artifacts/guru-dashboard-scores-mobile.jpg). [Log build akhir](../artifacts/guru-dashboard-scores-build-retry.log). QA memakai environment dummy di salinan sementara, tanpa membaca/menyalin `.env.local` atau mengubah Supabase hosted.
