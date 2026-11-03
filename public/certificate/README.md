# Aset sertifikat

Logo default memakai `logo-fix.png` (2600 × 1000 piksel), salinan identik dari lampiran pengguna pada 27 Oktober 2026. Gambar ditampilkan utuh dengan proporsi asli, termasuk nama sekolah dan slogan, sehingga kedua teks tersebut tidak dicetak ulang pada header default. Latar kontainer header transparan: bingkai tidak ditutupi kotak putih, sedangkan bagian putih di dalam lingkaran emblem tetap berasal dari gambar asli. `public/logo.png` lama tetap disimpan tanpa perubahan.

- `school-logos.png`: aset header versi sebelumnya; tidak dipakai sebagai logo default lagi.
- `school-watermark.png`: emblem sekolah berukuran 690 × 690 piksel dari logo sebelumnya, tetap ditampilkan samar di belakang isi sertifikat.

Logo bawaan siap digunakan tanpa unggahan ke Supabase. Admin dapat menggantinya melalui Pengaturan Sertifikat; logo pengganti disimpan privat di bucket `certificate-assets`. Sumber asli `public/logo.png` tidak diubah. Gambar sertifikat referensi utuh yang memuat nama siswa, nilai, dan NIK tidak disertakan sebagai aset publik.

Bingkai, tabel, dan teks digambar ulang dalam HTML/CSS/SVG agar warna serta isi dapat berubah. Logo yang diunggah menggantikan emblem dan watermark bawaan. Form upload menerima gambar statis PNG/JPEG/WebP maksimum 2 MiB, 4096 piksel per sisi, dan 8 megapiksel; gunakan aset yang memenuhi batas tersebut ketika mengganti logo melalui formulir.

Tulisan Bismillah kini memakai `bismillah-reference.svg`, jejak geometri siluet hitam dari referensi terbaru pengguna. Latar SVG transparan dan bentuk kaligrafi tidak bergantung pada substitusi font perangkat. Aset hanya memuat kaligrafi, tanpa gambar sertifikat lainnya. Adobe Naskh Medium tetap disimpan di `fonts/adobe_naskh_medium.ttf`, tetapi tidak dipakai untuk kaligrafi referensi ini. Great Vibes dipakai untuk “Sertifikat”, sedangkan Berkshire Swash dipakai untuk “Tasmi’” dan nama siswa. Kedua font berasal dari repositori resmi `google/fonts` dengan lisensi OFL yang disertakan. Aset dilayani lokal dan ditunggu sebelum PDF dibuat.
