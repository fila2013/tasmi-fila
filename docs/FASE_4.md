# Fase 4 — Dashboard Guru dan input Tasmi’

Fase ini menyediakan dashboard Guru, kontrol akses formulir berdasarkan sesi, form React Hook Form + Zod, predikat otomatis, pilihan beberapa Juz untuk Mutqin, dan insert `tasmi_records`. Dashboard menampilkan jumlah dan lima pengiriman terakhir milik Guru. Tidak ada fitur verifikasi Admin, ekspor Excel, atau sertifikat pada fase ini.

## Setup Supabase

Tidak ada environment baru. `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, dan `SUPABASE_SECRET_KEY` tetap digunakan. Form Guru memakai klien SSR dengan cookie pengguna dan RLS, tanpa service key.

Pemeriksaan baca-saja 23 Oktober 2026: ketiga environment valid, Auth serta empat tabel tersedia, satu Admin, enam kelas, satu pengaturan sistem, dan belum ada catatan Tasmi’. Pendaftaran publik masih aktif; matikan **Allow new users to sign up** pada Authentication Dashboard sesuai sistem akun tertutup dalam PRD. Skrip pemeriksaan tidak mengubah konfigurasi hosted.

Jalankan migrasi tambahan ini sekali melalui SQL Editor setelah migrasi sebelumnya:

[`supabase/migrations/20261023000200_phase_4_active_class.sql`](../supabase/migrations/20261023000200_phase_4_active_class.sql)

Migrasi menolak insert atau penggantian kelas ke kelas nonaktif. Penguncian baris menjaga pemeriksaan terhadap penonaktifan kelas yang berlangsung bersamaan. Record lama tetap dapat dibaca saat kelas dinonaktifkan; aturan RLS pending/sesi tetap mengatur edit. Helper hanya dipanggil trigger dengan `search_path` kosong dan tidak bisa dijalankan sebagai RPC oleh role API. Tidak ada tabel/kolom/data baru oleh migrasi ini. Agen belum menerapkannya ke Supabase hosted.

Jika migrasi penghapusan Guru dari Fase 3 belum diterapkan, jalankan file Fase 3 sebelum file Fase 4. Jangan mengulang SQL pembuatan tabel Fase 1.

## Perilaku

- `/guru`: jumlah data sendiri, jumlah pending, status sesi, dan lima pengiriman terbaru. Tidak membaca data Guru lain.
- `/guru/input`: form hanya tersedia bagi Guru aktif dan saat `is_input_session_active` bernilai boolean `true`. Sesi tertutup, pengaturan hilang, atau koneksi gagal mengunci form. Tanpa kelas aktif, tampil pesan untuk menghubungi Admin.
- Setiap Server Action memeriksa role Guru aktif. Layanan memeriksa kembali sesi dan kelas; RLS memeriksa lagi pada insert. Form yang sudah terbuka tetap ditolak jika Admin menutup sesi.
- Nama siswa wajib, maksimal 150 karakter. Tanggal Gregorian harus benar (termasuk tahun kabisat); jam `HH:mm`. Nilai awal memakai waktu sekolah Asia/Jakarta. Tanggal/jam yang dipilih disimpan sebagai nilai lokal, tanpa konversi UTC.
- Empat nilai wajib bilangan bulat 86–95. String, pecahan, kosong/NaN, tak hingga, atau di luar rentang ditolak. Validasi browser, server, dan constraint database saling melengkapi.
- Predikat per aspek: 86–89 Jayyid; 90–92 Jayyid Jiddan; 93–95 Mumtaz. Rata-rata dihitung dari empat nilai valid. Kategori memakai ambang asli sebelum pembulatan: 89,75 tetap Jayyid; 92,75 tetap Jayyid Jiddan. Rata-rata dan predikat dihitung, bukan disimpan duplikat.
- Mode biasa memilih tepat satu Juz 1–30. Mutqin mengizinkan satu atau beberapa Juz, semuanya unik, disimpan berurutan. Saat Mutqin dimatikan setelah memilih beberapa Juz, satu Juz terkecil dipertahankan dan pesan meminta Guru memeriksa pilihan kembali.
- Payload input memakai schema strict. Identitas guru, ID record, status, dan metadata verifikasi dari browser tidak diterima. Server memasang `teacher_id` dari sesi dan status `pending`.
- Selama mengirim, form dikunci dan penjaga request mencegah klik ganda bersamaan. Tidak ada pengiriman ulang otomatis. Gangguan jaringan setelah insert dapat membuat hasil tidak pasti; pesan mengarahkan Guru memeriksa data terbaru sebelum mencoba ulang.
- Gagal menyimpan mempertahankan isian. Setelah insert terkonfirmasi, nama/nilai/Mutqin dibersihkan; kelas, tanggal, dan jam dipertahankan untuk siswa berikutnya. Hasil tersimpan muncul di dashboard. Pengeditan record melalui UI tidak ditambahkan pada tahap input ini.

## Menjalankan dan menguji

```powershell
npm ci
npm run check
npm run build
npm run check:supabase
npm run dev
```

`check` menjalankan lint, TypeScript, unit test, dan SQL/RLS pada PostgreSQL tertanam. Ekspektasi: semua lulus. `check:supabase` bersifat baca-saja dan tetap melaporkan exit code 1 jika pendaftaran publik masih aktif. Skrip tersebut tidak memeriksa apakah trigger baru telah terpasang; jalankan migrasi dan uji manual terpisah.

Hasil self-review dan verifikasi 23 Oktober 2026:

- Lint dan TypeScript lulus; **113 unit test** dan **26 kelompok uji SQL/RLS** lulus.
- Build produksi Webpack lulus dengan environment asli. `/guru` dan `/guru/input` merupakan rute dinamis.
- HTTP produksi tanpa sesi: `/guru`, `/guru/input`, dan `/guru/input.json` mengembalikan redirect 307 ke login dengan `private, no-store`; login mengembalikan 200.
- Audit dependensi produksi: **0 kerentanan**. Temuan development ESLint yang telah dijelaskan di README tetap terpisah dari dependensi produksi.
- Pemeriksaan 33 bundle JavaScript publik tidak menemukan secret key, password seed, URL fixture, atau key fixture.
- Browser dengan fixture lokal: login Guru, penolakan 85/96/pecahan/nilai kosong, predikat dan rata-rata, Juz kosong, Mutqin 28/29/30, perpindahan ke satu Juz, tiga insert sukses, serta dashboard tiga record pending teruji.
- Perubahan sesi dan kelas setelah form dibuka menolak submit tanpa menambah record. Isian gagal tetap terlihat; reload saat sesi tertutup tidak merender input siswa.
- Setelah simpan, nama dan keempat nilai kosong, Mutqin mati, serta kelas/tanggal/jam tetap sesuai siswa sebelumnya. Form dikunci sebelum JavaScript selesai disiapkan agar interaksi awal tidak hilang saat hidrasi.
- Viewport 390 × 844 tidak mengalami overflow horizontal. Console browser tidak melaporkan error atau warning selama QA.
- Seluruh insert QA berada di RAM fixture lokal. Tidak ada akun, catatan siswa, status sesi, kelas, atau password Supabase hosted yang diubah. Migrasi hosted dan insert sukses pada proyek hosted tetap perlu diverifikasi melalui langkah manual di bawah.

Bukti tampilan dengan data uji lokal: [form penilaian](../artifacts/phase-4-form.png) dan [dashboard Guru](../artifacts/phase-4-dashboard.png). Server fixture dan preview dihentikan setelah pengujian; build terakhir memakai environment asli.

Uji manual setelah setup/migrasi:

1. Buat Guru melalui Admin Fase 3 dan masuk menggunakan username/password Guru. Sesi awal tertutup: dashboard serta URL langsung `/guru/input` harus menampilkan pesan terkunci tanpa form.
2. Admin membuka sesi. Muat ulang halaman Guru; hanya kelas aktif tersedia di dropdown.
3. Isi nama, tanggal, jam, kelas, dan satu Juz. Coba 85, 96, 90,5, serta nilai kosong: submit ditolak. Uji 86/89, 90/92, 93/95 untuk predikat.
4. Aktifkan Mutqin dan pilih Juz 28, 29, 30. Hapus seluruh pilihan: harus ditolak. Matikan Mutqin: hanya satu pilihan tersisa dan pesan pemeriksaan tampil.
5. Kirim isian valid. Pastikan notifikasi berhasil, nama/empat nilai kosong untuk siswa berikutnya, dan data muncul sebagai Menunggu verifikasi di dashboard. Di database, `teacher_id` harus milik Guru tersebut dan status `pending`.
6. Buka form, lalu tutup sesi dari Admin sebelum submit. Isian lama harus ditolak tanpa insert dan tetap terlihat untuk ditinjau. Muat ulang: form terkunci.
7. Buka form, pilih kelas, lalu nonaktifkan kelas dari Admin. Submit harus ditolak. Request API langsung juga harus ditolak setelah migrasi baru diterapkan.
8. Akun Guru lain tidak dapat melihat record tersebut. Akun nonaktif, Admin, dan pengguna tanpa sesi tidak dapat memakai form Guru.

## Fixture lokal untuk QA browser

`scripts/preview-guru-fixture.mjs` menyediakan endpoint Auth/PostgREST palsu hanya pada `127.0.0.1:54329`, tanpa membaca `.env.local`, panggilan keluar, atau persistensi. Data berada di RAM dan hilang saat proses dihentikan. Ini alat pengujian, bukan jalur autentikasi aplikasi dan bukan pengganti pengujian RLS PostgreSQL.

Jalankan fixture di terminal pertama:

```powershell
node scripts/preview-guru-fixture.mjs
```

Di terminal PowerShell terpisah, jalankan preview dengan environment khusus proses tersebut:

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54329'
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture_only'
$env:SUPABASE_SECRET_KEY = 'sb_secret_fixture_only'
npm run dev -- --port 3002 --hostname localhost
```

Masuk di `http://localhost:3002` memakai `guru.fixture@example.test` / `Fixture-only-123`. Semua akun/data ini palsu dan lokal. Di stdin terminal fixture, kirim `{"sessionActive":false}` untuk mensimulasikan sesi ditutup atau `{"classActive":false}` untuk menonaktifkan kelas pertama. Gunakan `true` untuk mengaktifkan kembali. Hentikan kedua proses dan tutup terminal environment khusus setelah QA; `.env.local` asli tidak diubah.

Jangan menjalankan preview fixture bersamaan dengan build atau server Next lain yang menggunakan direktori `.next` yang sama. Environment publik tertanam pada bundle, sehingga jangan memakai hasil kompilasi fixture sebagai build produksi. Bangun ulang dengan environment asli setelah pengujian.

Acuan implementasi: [React Hook Form](https://react-hook-form.com/get-started), [resolver Zod](https://github.com/react-hook-form/resolvers#zod), [useWatch](https://react-hook-form.com/docs/usewatch), dan [reset](https://react-hook-form.com/docs/useform/reset).
