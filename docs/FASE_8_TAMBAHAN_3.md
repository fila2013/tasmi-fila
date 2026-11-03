# Fase 8 — Fitur Tambahan 3: Logo login

Inisial TF di kiri atas `/login` diganti dengan logo SDIT Fitrah Insani Langkapura melalui `next/image`, memakai aset `public/certificate/school-watermark.png` yang sama dengan sidebar Admin dan Guru.

Logo ditampilkan pada ukuran 48 × 48 piksel, `object-contain`, dengan teks alternatif nama sekolah. Ukuran eksplisit menjaga ruang layout saat gambar dimuat. Teks Tasmi Fila tetap berada di sampingnya.

Perubahan terdapat di `src/app/login/page.tsx`. Tidak ada SQL, environment, atau dependensi tambahan.

## Pemeriksaan

```powershell
npm run typecheck
npx eslint src/app/login/page.tsx
```

Buka `/login` saat belum masuk akun. Logo sekolah harus tampil menggantikan TF pada layar desktop maupun ponsel. Pesan keluar dari akun pada `/login?notice=signed_out` tetap tersedia.

## Self-review — 31 Oktober 2026

TypeScript dan ESLint lulus. Pratinjau browser memastikan logo berhasil dimuat melalui optimasi Next/Image dengan ukuran tampilan 48 × 48 piksel. Pada viewport 390 × 844 tidak ada overflow horizontal (lebar dokumen dan scroll sama-sama 375 piksel). Logo, form login dan pesan keluar dari akun tampil dengan baik.

Bukti [desktop](../artifacts/phase8-extra3-login-logo.png) dan [ponsel](../artifacts/phase8-extra3-login-mobile.png). QA memakai salinan sementara dengan environment dummy tanpa menyalin `.env.local`, tidak melakukan login atau mengubah Supabase hosted. Server QA dihentikan dan salinan sementara dibersihkan.
