# Fase 8 — Pembaruan 3: Logo sidebar

Komponen bersama `src/components/layout/sidebar.tsx` menampilkan lambang SDIT Fitrah Insani Langkapura melalui `next/image`, menggantikan inisial TF pada ruang Admin dan Guru.

Aset memakai `public/certificate/school-watermark.png`, yang sudah tersedia sebagai logo sekolah tunggal berukuran 690 × 690 piksel. Sidebar menampilkannya pada kotak 48 × 48 piksel dengan `object-contain`, ukuran eksplisit untuk menjaga ruang layout, serta teks alternatif nama sekolah. Teks Tasmi Fila dan tautan menuju dashboard tetap tersedia.

Tidak ada migrasi SQL, dependensi, atau environment variable tambahan.

## Cara memeriksa

```powershell
npm run typecheck
npx eslint src/components/layout/sidebar.tsx
```

Jalankan aplikasi dengan `npm run dev`, lalu masuk sebagai Admin dan Guru. Logo sekolah harus tampil di kiri atas sidebar pada kedua role, tanpa tulisan inisial TF. Pada layar kecil logo tetap terlihat dan menu dapat digunakan.

## Self-review — 31 Oktober 2026

TypeScript dan ESLint lulus. Pratinjau browser memakai komponen Sidebar/DashboardShell sebenarnya pada salinan QA sementara, dengan data role dummy dan tanpa koneksi Supabase. Logo berhasil dimuat melalui endpoint optimasi Next/Image dengan ukuran tampilan 48 × 48 piksel pada Admin dan Guru. Viewport 390 × 844 juga menampilkan logo dan navigasi tanpa overflow horizontal (lebar dokumen dan scroll sama-sama 390 piksel).

Bukti: [Admin](../artifacts/phase8-sidebar-admin.png), [Guru](../artifacts/phase8-sidebar-guru.png), dan [layar kecil](../artifacts/phase8-sidebar-mobile.png). Rute pratinjau hanya dibuat pada salinan QA, tidak ditambahkan ke proyek utama. Server QA dihentikan setelah pemeriksaan; kredensial dan database hosted tidak digunakan.
