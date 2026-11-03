# Fase 7 — Pembaruan 4: Tukar jadwal dan hapus total

Pembaruan ini menambahkan pertukaran jadwal dua siswa pada Monitoring Admin serta zona bahaya pada Pengaturan.

## Pemasangan

1. Pastikan migrasi Fase 1–6 dan Fase 7 Pembaruan 1–3 sudah diterapkan.
2. Jalankan seluruh isi [`20261030000200_phase_7_swap_and_reset.sql`](../supabase/migrations/20261030000200_phase_7_swap_and_reset.sql) **sekali** melalui Supabase Dashboard → SQL Editor. Migrasi hanya memasang fungsi/konteks privat dan tidak menjalankan swap atau mengosongkan data.
3. Masuk sebagai Admin aktif. Tidak ada environment variable/dependensi baru.

SQL disediakan sebagai file dan belum dijalankan terhadap Supabase hosted selama pengembangan. Seluruh pengujian mutasi memakai database/fixture lokal.

## Tukar jadwal

1. Di `/admin/monitoring`, klik **Tukar jadwal** pada siswa pertama.
2. Pilih tanggal jadwal siswa kedua, lalu pilih siswa. Daftar mencakup semua Guru/status pada tanggal itu, 20 siswa per halaman. Siswa pertama tidak ditampilkan sebagai pasangan.
3. Periksa pratinjau tujuan tanggal dan jam untuk kedua siswa, lalu klik **Tukar kedua jadwal**.

Tanggal **dan** jam kedua catatan ditukar dalam satu transaksi, termasuk bila harinya berbeda. Identitas, Guru penginput, Juz, nilai, status, dan metadata verifikasi tetap milik catatan semula. `updated_at` diperbarui.

Server memeriksa Admin aktif dan dua UUID berbeda. Kedua revisi asli dikirim tanpa pembulatan mikrodetik; bila salah satu catatan berubah/dihapus, operasi ditolak dan Admin diminta memuat ulang. Snapshot siswa pertama diambil saat modal dibuka; daftar pasangan juga mengabaikan respons tanggal usang.

### Pengamanan transaksi SQL

`swap_tasmi_schedule(p_first_id, p_second_id, p_first_updated_at, p_second_updated_at)`:

- Memeriksa JWT authenticated dan profil Admin aktif, kemudian mengunci dua baris menurut urutan UUID dan dua mutex tanggal menurut urutan tanggal.
- Memakai konteks privat yang mengizinkan **hanya** perubahan dua pasangan old/new tanggal-jam yang persis pada transaksi dan pengguna tersebut. Klien tidak dapat menulis konteks ini. Fungsi tidak mempercayai custom GUC/flag sesi dan tidak mematikan trigger secara global.
- Mengubah kedua baris dengan satu UPDATE, menghapus konteks, lalu memeriksa susunan akhir terhadap sesi 40 menit lainnya.
- Konflik membatalkan seluruh panggilan, termasuk kedua perubahan dan konteks sementara. Tidak ada swap separuh jadi atau retry otomatis.
- Jam historis non-kelipatan 5 menit dapat ditukar persis bila susunan akhirnya tidak bentrok. Bila data lama sudah memiliki irisan dengan catatan ketiga atau pasangan itu sendiri, swap ditolak sampai bentroknya diselesaikan melalui pengelolaan data; migrasi tidak memperbaiki/menggeser data lama otomatis.

Semua INSERT/perubahan slot di luar konteks RPC tetap mengikuti aturan booking Pembaruan 2. Pertukaran tidak menambah hak edit langsung bagi Guru.

## Hapus seluruh data

Di `/admin/pengaturan`, zona bahaya menyediakan **Hapus Seluruh Data Tasmi’**. Modal menjelaskan cakupan semua tanggal, semua Guru/kelas, pending maupun terverifikasi. Ketik **HAPUS SEMUA** persis (huruf besar dan spasi) untuk mengaktifkan tombol terakhir.

Server Action dan RPC memeriksa ulang teks konfirmasi serta Admin aktif. `truncate_tasmi_records(p_confirmation)` mengunci tabel, menghitung catatan yang akan dihapus, lalu menjalankan `TRUNCATE TABLE ONLY public.tasmi_records` tanpa CASCADE. Master kelas, profil/Auth, pengaturan, logo/Storage, dan ledger slot privat dipertahankan. Sertifikat yang bersumber dari catatan yang dihapus tidak lagi tersedia dari aplikasi. Tindakan tidak dapat dibatalkan melalui aplikasi.

READ COMMITTED didukung; RPC menolak REPEATABLE READ/SERIALIZABLE dengan `40001` agar jumlah terhapus tidak berasal dari snapshot lama setelah menunggu penguncian. Panggilan tidak diulang otomatis bila jaringan gagal; Admin diminta memuat ulang untuk memeriksa hasil. Baris baru yang dibuat setelah transaksi reset selesai tetap dapat tersimpan jika sesi input masih terbuka.

## Kode

| File | Fungsi |
| --- | --- |
| [`src/app/admin/monitoring/swap-control.tsx`](../src/app/admin/monitoring/swap-control.tsx) | Modal pemilihan pasangan dan pratinjau |
| [`src/app/admin/monitoring/table.tsx`](../src/app/admin/monitoring/table.tsx) | Tombol tukar per siswa |
| [`src/app/admin/monitoring/delete-controls.tsx`](../src/app/admin/monitoring/delete-controls.tsx) | Modal konfirmasi penghapusan total/satuan/tanggal |
| [`src/app/admin/pengaturan/page.tsx`](../src/app/admin/pengaturan/page.tsx) | Zona bahaya |
| [`src/lib/admin/schedule-management.ts`](../src/lib/admin/schedule-management.ts) | Kandidat pasangan, validasi, dan panggilan RPC |
| [`src/lib/admin/revalidate-tasmi.ts`](../src/lib/admin/revalidate-tasmi.ts) | Penyegaran monitoring, dashboard, jadwal, dan sertifikat |

## Pengujian

```powershell
npm run lint
npm run typecheck
npm test
npm run test:db
```

Uji mencakup akses role, input/revisi, pilihan pasangan lintas tanggal/halaman, pertukaran satu hari/beda hari, metadata verifikasi, rollback konflik/revisi usang, akses konteks privat, konfirmasi hapus total, serta keutuhan tabel master/Auth/Storage setelah reset.

Fixture Admin lokal memiliki kontrol `{"seedSwapPair":true}` untuk dua jadwal bersih: **Siswa Tukar A** (`90000000-0000-4000-8000-000000000001`), 1 Januari 2031 08:00; **Siswa Tukar B** (`90000000-0000-4000-8000-000000000002`), 2 Januari 2031 10:00. Data dummy lain memiliki sejumlah irisan historis dan dapat dipakai untuk uji penolakan. Restart fixture memulihkan data awal.

Pengujian SQL memakai PGlite satu sesi. Pengujian PostgreSQL beberapa sesi bersamaan belum dijalankan; fixture HTTP memeriksa kontrak API/aplikasi, bukan penguncian native PostgreSQL multisessi.

## Self-review — 30 Oktober 2026

- ESLint, TypeScript, seluruh **227 uji unit**, dan **65 kelompok uji database/RLS** lulus. Log: `artifacts/phase7-update4-unit-tests.log` dan `artifacts/phase7-swap-database-tests.log`.
- Build produksi pada salinan QA lulus (`artifacts/phase7-update4-build.log`); output memakai environment fixture, tidak untuk deployment dan tidak menimpa server dev utama. Akun dummy sudah logout, kedua server QA dihentikan, dan salinan sementara dibersihkan.
- Review terpisah memeriksa konteks privat, otorisasi, rollback, revisi, scope TRUNCATE, snapshot UI dan respons asinkron. Tidak ada temuan yang menghalangi pembaruan.
- Browser menampilkan pasangan lintas hari dan pratinjau dua tujuan dengan benar. Modal hapus total terkunci untuk `hapus semua` dan aktif hanya untuk `HAPUS SEMUA`. Modal dibatalkan selama QA browser; fokus kembali ke tombol asal.
- Viewport 390 × 844: dokumen tidak overflow horizontal (lebar/scroll 375 px), modal swap 343 × 668 px berada di dalam layar. Bukti [swap](../artifacts/phase7-swap-preview.png), [seluler](../artifacts/phase7-swap-mobile.png), serta [konfirmasi reset](../artifacts/phase7-reset-confirmation.png).
- Uji SDK pada HTTP fixture (`artifacts/phase7-swap-fixture-check.mjs`) menolak revisi usang, menukar dua catatan dengan identitas/nilai/status/audit tetap utuh, lalu mengosongkan 28 catatan dengan master data dan sesi Auth tetap utuh. Browser sesudah reset memperlihatkan tabel kosong. SQL sebenarnya diuji terpisah melalui PGlite.
- QA memakai salinan sementara dan data dummy RAM, tanpa menyalin `.env.local` atau menjalankan migrasi/mutasi pada Supabase hosted.
