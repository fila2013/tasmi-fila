# Fase 8 — Pembaruan 1: Nama Ayah opsional

Guru dapat mengisi Nama Ayah saat mencatat Tasmi’. Sesuai koreksi pengguna, data ini ditampilkan di Monitoring Admin dan Jadwal Global Guru. Sertifikat/PDF tetap menggunakan nama siswa asli dengan layout dan isi yang sama seperti sebelumnya.

## Pemasangan SQL

1. Pastikan seluruh migrasi Fase 1–6 dan Fase 7 Pembaruan 1–4 sudah diterapkan, termasuk `20261030000200_phase_7_swap_and_reset.sql`.
2. Buka Supabase Dashboard → SQL Editor, lalu jalankan seluruh isi [`20261030000300_phase_8_father_name.sql`](../supabase/migrations/20261030000300_phase_8_father_name.sql) **sekali**.
3. Muat ulang aplikasi. Data lama otomatis memiliki `father_name = NULL` dan tetap dapat digunakan.

Migrasi disediakan sebagai berkas dan belum diterapkan ke Supabase hosted selama pengembangan. Pengujian database memakai database lokal sementara. Pembaruan ini memakai environment variable dan dependensi yang sudah ada.

Migrasi menambahkan `public.tasmi_records.father_name` bertipe `text` nullable, pembatas panjang 150 karakter, serta trigger normalisasi spasi di tepi dan nilai kosong menjadi `NULL`. Fungsi `get_global_tasmi_schedule(date)` dibuat ulang dalam transaksi yang sama untuk menambahkan nama ayah pada proyeksi jadwal. Akses tetap dibatasi pada Guru aktif; kueri jadwal hanya menampilkan delapan kolom yang diperlukan, tanpa nilai penilaian atau data akun. Kebijakan RLS tabel tetap berlaku.

## Perilaku formulir dan tabel

- Pada `/guru/input`, **Nama Ayah (Opsional)** berada tepat di bawah **Nama lengkap siswa**.
- Kolom dapat dikosongkan. Zod menerima nilai yang tidak dikirim, `null`, atau teks; teks dipangkas di tepi dan dibatasi maksimal 150 karakter. Isian kosong/spasi saja disimpan sebagai `NULL`.
- Pada `/admin/monitoring`, nama ayah muncul tepat di bawah nama siswa dalam kolom **Siswa & kelas** dengan ketebalan huruf normal.
- Pada `/guru/jadwal`, nama ayah muncul tepat di bawah nama siswa dengan ketebalan huruf normal. Jadwal tetap hanya baca dan mengikuti filter tanggal serta urutan jam yang sudah ada.
- Elemen nama ayah hanya dirender bila ada teks, sehingga data kosong tidak menambah baris atau placeholder.
- Nomor surat, logo aplikasi, serta isi sertifikat/PDF mengikuti perilaku sebelumnya. Pembaruan 2 dan 3 menunggu instruksi berikutnya.

Server memvalidasi ulang seluruh data sebelum menyimpan dan mengirim `father_name` secara eksplisit bersama kolom yang diizinkan. Guru penginput serta status verifikasi tetap ditentukan server. Aturan sesi input, slot 40 menit, dan validasi nilai tetap berlaku.

## Berkas utama

| Berkas | Perubahan |
| --- | --- |
| [`20261030000300_phase_8_father_name.sql`](../supabase/migrations/20261030000300_phase_8_father_name.sql) | Kolom, normalisasi database, dan proyeksi RPC jadwal |
| [`src/types/database.ts`](../src/types/database.ts) | Tipe baris, insert, dan hasil RPC |
| [`src/lib/tasmi/validation.ts`](../src/lib/tasmi/validation.ts) | Skema Nama Ayah opsional dan normalisasi input |
| [`src/lib/tasmi/records.ts`](../src/lib/tasmi/records.ts) | Penyimpanan nama ayah setelah validasi server |
| [`src/app/guru/input/form.tsx`](../src/app/guru/input/form.tsx) | Input, pesan validasi, dan reset formulir |
| [`src/lib/admin/monitoring.ts`](../src/lib/admin/monitoring.ts) | Pemilihan kolom nama ayah untuk monitoring |
| [`src/app/admin/monitoring/table.tsx`](../src/app/admin/monitoring/table.tsx) | Tampilan kondisional di bawah nama siswa |
| [`src/lib/tasmi/schedule.ts`](../src/lib/tasmi/schedule.ts) | Validasi hasil jadwal dengan nama ayah opsional |
| [`src/app/guru/jadwal/page.tsx`](../src/app/guru/jadwal/page.tsx) | Tampilan nama ayah pada jadwal Guru |

## Pengujian

Jalankan dari folder proyek:

```powershell
npm run lint
npm run typecheck
npm test
npm run test:db
```

Hasil pemeriksaan otomatis pembaruan ini: lint dan typecheck lulus, **232 tes unit** lulus, dan **72 tes database** lulus. `test:db` memakai PGlite lokal; perintah ini tidak mengubah database Supabase hosted. Build produksi juga lulus pada salinan QA dengan environment fixture; [log build](../artifacts/phase8-update1-build.log) tersedia. Build ini untuk pengujian dan tidak digunakan untuk deployment.

Cakupan pengujian mencakup isian tidak dikirim/null/kosong, pemangkasan spasi, batas 150 karakter, penolakan tipe atau panjang yang salah, payload insert, normalisasi SQL, proyeksi jadwal delapan kolom, serta pembatasan akses Guru/Admin. Tes regresi sertifikat memastikan nama ayah tidak masuk ke model cetak dan nama siswa tetap sama. Review kode juga memeriksa kesesuaian tipe input/output Zod dengan React Hook Form.

Untuk memeriksa alur setelah migrasi:

1. Masuk sebagai Guru aktif saat sesi input terbuka. Isi satu data dengan Nama Ayah dan satu data tanpa Nama Ayah pada dua slot yang tersedia.
2. Buka Jadwal Tasmi’ pada tanggal tersebut. Pastikan nama ayah hanya muncul pada siswa yang memilikinya dan hurufnya normal.
3. Masuk sebagai Admin dan buka Monitoring pada tanggal yang sama. Pastikan nama ayah berada di bawah nama siswa tanpa menambah baris kosong pada data lainnya.
4. Verifikasi data lalu buka preview/unduh sertifikat. Nama penerima tetap nama siswa asli; nama ayah tidak dicetak.

## Pemeriksaan browser lokal

Form Guru berhasil mengirim catatan dummy dengan isian `  Bapak Uji Lokal  `, lalu Jadwal pada tanggal yang dipilih menampilkan `Bapak Uji Lokal`. Field Nama Ayah kembali kosong setelah pengiriman berhasil. Monitoring Admin dan Jadwal Guru menampilkan nama ayah dengan `font-weight: 400`; data tanpa nama ayah tidak memiliki elemen nama ayah.

Pratinjau sertifikat catatan yang mempunyai Nama Ayah tetap menampilkan `Khayna Najwa Putri Yansyah` sebagai penerima dan tidak memasukkan `Ahmad Yansyah`. Pengujian browser memakai fixture HTTP lokal dalam memori, sedangkan aturan SQL/RLS diuji terpisah melalui PGlite. Tidak ada kredensial atau data Supabase hosted yang dipakai. Akun dummy sudah logout dan server QA dihentikan setelah pemeriksaan.

Bukti tampilan: [form Guru](../artifacts/phase8-father-form.png), [Monitoring Admin](../artifacts/phase8-father-monitoring.png), dan [Jadwal Guru](../artifacts/phase8-father-jadwal.png).

Pembaruan ini berhenti pada Fase 8 Pembaruan 1.
