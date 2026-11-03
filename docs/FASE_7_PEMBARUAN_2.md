# Fase 7 — Pembaruan 2: Booking slot 40 menit

Hanya Pembaruan 2 yang dikerjakan. Monitoring/hapus Admin dan swap jadwal (Pembaruan 3–4) belum ditambahkan.

## Pemasangan

1. Pastikan migrasi Pembaruan 1 (`20261029000100_phase_7_global_schedule.sql`) sudah dipasang.
2. Di Supabase Dashboard → SQL Editor, jalankan seluruh isi [`20261029000200_phase_7_slot_booking.sql`](../supabase/migrations/20261029000200_phase_7_slot_booking.sql) **sekali**. Migrasi disediakan sebagai file; belum diterapkan ke hosted selama pengembangan.
3. Buka `/guru/input` dengan akun Guru aktif ketika sesi input dibuka. Tidak ada environment variable atau dependensi baru.

## Aturan dan perilaku

- Picker waktu berupa daftar 288 pilihan, dari 00:00 hingga 23:55 dengan kelipatan 5 menit. Validasi Zod dan database juga memeriksa kelipatannya.
- Saat tanggal berubah, form memuat seluruh jam terdaftar pada tanggal tersebut, lintas Guru dan status verifikasi. Data diambil secara bertahap melalui RPC Pembaruan 1; bukan hanya halaman pertama/default limit Supabase. Hanya waktu yang dikirim ke form.
- Setiap sesi berdurasi 40 menit pada tanggal yang sama. Dua interval beririsan bila selisih jam mulainya kurang dari 40 menit. Contoh jadwal 10:00: 09:25 dan 10:35 ditolak; 09:20 dan 10:40 diizinkan. Tanggal yang berbeda diperiksa terpisah sesuai konsep jadwal per hari; aturan ini tidak memperlakukan akhir sesi melewati tengah malam sebagai reservasi pada tanggal berikutnya.
- Jam yang beririsan diberi label “Tidak tersedia” dan tidak dapat dipilih. Jika jam yang sedang terpilih menjadi bentrok setelah tanggal/daftar berubah, Zod menampilkan pesan:

  > Jadwal bentrok. Jam tersebut masih dalam sesi Tasmi' siswa lain (jeda 40 menit)

- Form menunggu pemuatan jadwal sebelum waktu/submission diaktifkan. Respons tanggal sebelumnya diabaikan. Gangguan pemuatan mengunci pengiriman dan menyediakan tombol muat ulang. Daftar dapat diperbarui manual.
- Server mengambil ulang ketersediaan sebelum insert, tidak mempercayai jam terisi dari browser. Setelah penyimpanan atau penolakan server, ketersediaan diperbarui.
- Data historis tidak digeser/dihapus, meskipun waktu lamanya tidak kelipatan 5 menit atau saling beririsan. Sesi lama tetap menghalangi slot baru sesuai durasinya, termasuk detik/fraksi detik. Mengubah nilai/nama/verifikasi tanpa mengubah tanggal dan waktu tidak divalidasi ulang sebagai booking baru.
- Nilai 86–95, predikat, Mutqin, dan aturan sesi input tetap berlaku.

## Kode

| File | Perubahan |
| --- | --- |
| [`src/app/guru/input/form.tsx`](../src/app/guru/input/form.tsx) | Picker 5 menit, pemuatan asinkron, status/ulang pemuatan, resolver RHF |
| [`src/app/guru/input/actions.ts`](../src/app/guru/input/actions.ts) | Server Action baca dengan pemeriksaan Guru aktif |
| [`src/lib/tasmi/slots.ts`](../src/lib/tasmi/slots.ts) | Zod booking dan aturan bentrok dua arah |
| [`src/lib/tasmi/slot-availability.ts`](../src/lib/tasmi/slot-availability.ts) | Pembacaan seluruh waktu tanggal pilihan, batch 500 dengan pemeriksaan jumlah |
| [`src/lib/tasmi/records.ts`](../src/lib/tasmi/records.ts) | Pemeriksaan ulang server, pemetaan error transaksi/database |
| [`supabase/migrations/20261029000200_phase_7_slot_booking.sql`](../supabase/migrations/20261029000200_phase_7_slot_booking.sql) | Penguncian booking per tanggal dan trigger bentrok |

`createTasmiBookingSchema(times)` memakai `safeExtend` pada skema lama. Validasi waktu ditempatkan pada field agar pesan bentrok tetap muncul meskipun nilai penilaian belum lengkap, sekaligus mempertahankan pemeriksaan Mutqin.

## Pengamanan pengiriman bersamaan

Validasi browser/server saja belum menjamin slot tetap tersedia sampai insert. Trigger database memakai tabel privat `private.tasmi_slot_days` dengan satu baris mutex per tanggal. UPSERT memperbarui revisi baris sebelum kueri bentrok dijalankan; seluruh perubahan slot pada tanggal yang sama melewati penguncian ini dalam transaksi yang sama. Trigger `VOLATILE SECURITY DEFINER` memakai `search_path = ''` dan tidak dapat dipanggil langsung oleh klien. Tidak ada perluasan hak tulis atau RLS tabel aplikasi.

Pada READ COMMITTED, kueri terpisah setelah penantian kunci membaca snapshot terbaru. Pada REPEATABLE READ/SERIALIZABLE, perubahan baris mutex setelah snapshot transaksi memicu serialization failure. Konflik slot menghasilkan `23P01` yang dipetakan ke pesan Zod di atas; `40001`/`40P01` menampilkan permintaan memuat ulang dan mencoba kembali. Aplikasi tidak mengulangi insert secara otomatis.

Dasar perilaku PostgreSQL: [snapshot fungsi VOLATILE](https://www.postgresql.org/docs/current/xfunc-volatility.html) dan [isolasi transaksi/UPSERT](https://www.postgresql.org/docs/current/transaction-iso.html).

## Pengujian

```powershell
npm run lint
npm run typecheck
npm test
npm run test:db
```

Tes mencakup batas tepat 40 menit, irisan sebelum/sesudah sesi, duplikasi, detik historis, kelipatan 5 menit, perubahan tanggal/jam, rollback mutex saat penolakan, pembacaan 1.001 waktu melalui tiga batch, serta penolakan respons terpotong/berubah dan akun yang tidak berhak.

Untuk uji manual, gunakan dua Guru. Buat jadwal pada tanggal mendatang, buka tanggal itu dari Guru kedua, lalu periksa jam yang diblokir dan batas 40 menit yang masih bisa dipilih. Ganti tanggal dengan cepat dan simulasikan layanan gagal: daftar lama tidak boleh dianggap sebagai ketersediaan tanggal baru.

Fixture lokal `scripts/preview-guru-fixture.mjs` menyediakan `{"bookingRace":true}` untuk menambahkan reservasi Guru lain sesaat sebelum insert berikutnya; form harus menerima penolakan tanpa kehilangan isian siswa. `{"scheduleDelay":true}` menunda RPC untuk pemeriksaan respons usang; `{"scheduleError":true}` mensimulasikan gangguan pemuatan. Semuanya memakai data RAM di loopback dan tidak menghubungi Supabase hosted.

PGlite menjalankan SQL sebenarnya dalam satu sesi. Pengujian beberapa sesi PostgreSQL bersamaan belum dijalankan; simulasi race fixture memeriksa penanganan error aplikasi, bukan membuktikan penguncian PostgreSQL dengan beberapa koneksi.

## Self-review — 29 Oktober 2026

- ESLint, TypeScript, seluruh **207 uji unit**, dan **49 kelompok uji database/RLS** lulus. Log unit berada di `artifacts/phase7-update2-unit-tests.log`, log database di `artifacts/phase7-slot-database-tests.log`.
- Build produksi pada salinan QA lulus setelah perbaikan reset formulir; log berada di `artifacts/phase7-update2-build.log`. Output memakai environment fixture, tidak untuk deployment, dan tidak menimpa output server dev pengguna.
- Peninjauan terpisah memeriksa formula interval, akses, snapshot mutex, serta respons asinkron. Zod mempertahankan validasi nilai dan Mutqin; validasi waktu tetap bekerja saat nilai belum diisi.
- Browser fixture memperlihatkan tanggal dengan jadwal 10:00 menolak 09:25/10:35 dan mengizinkan batas 09:20/10:40. Jam terpilih 10:00 menampilkan pesan bentrok setelah berpindah ke tanggal terisi. Bukti [validasi slot](../artifacts/phase7-slot-conflict.png).
- Simulasi race menolak insert sesudah Guru lain mengambil jam yang sama, tanpa menghapus isian nama/nilai. Pemilihan slot bebas berikutnya berhasil tersimpan. Form setelah sukses mengosongkan pilihan jam agar tidak menampilkan error terhadap reservasi yang baru dibuat.
- Saat RPC gagal, waktu dan tombol pengiriman terkunci dan tombol muat ulang tersedia. QA memakai data dummy di RAM pada salinan sementara, tanpa mengganti `.env.local` atau data hosted.
- Perpindahan tanggal cepat dengan penundaan RPC 1,5 detik tetap menampilkan hasil untuk tanggal terakhir dan tidak memakai hasil tanggal sebelumnya. Sesudah QA, akun dummy sudah logout dan kedua proses server QA dihentikan.
