# Fase 7 — Pembaruan 1: Jadwal global Guru

Implementasi ini hanya mencakup menu dan halaman jadwal yang dapat dibaca seluruh Guru aktif. Validasi slot 40 menit, interval input 5 menit, perubahan monitoring Admin, swap, dan penghapusan data belum diterapkan.

## Pemasangan

1. Pastikan seluruh migrasi Fase 1–6 sudah diterapkan pada proyek Supabase yang dipakai aplikasi.
2. Buka Supabase Dashboard → SQL Editor. Jalankan seluruh isi [`20261029000100_phase_7_global_schedule.sql`](../supabase/migrations/20261029000100_phase_7_global_schedule.sql) **sekali**. Jika proyek sudah dikelola dengan Supabase CLI yang ditautkan ke proyek yang benar, migrasi ini juga dapat diterapkan melalui alur migrasi CLI yang biasa digunakan.
3. Jalankan aplikasi dengan `npm run dev`, masuk sebagai Guru aktif, lalu buka **Jadwal Tasmi’** di bawah **Input Tasmi’** atau `/guru/jadwal`.

Tidak perlu environment variable baru; koneksi Supabase SSR yang sudah ada digunakan kembali. Migrasi disediakan sebagai file dan belum dijalankan terhadap Supabase hosted selama pengembangan ini.

## Perilaku

- Tanggal awal mengikuti **Asia/Jakarta (WIB)**. Date picker menerima tanggal lampau atau mendatang. Tautan Hari ini, Besok, hari sebelumnya, dan hari berikutnya mereset pagination.
- URL menyimpan filter: `/guru/jadwal?date=2026-10-29&page=2`. Tanggal kosong/tidak valid/berganda ditolak, tanpa mengambil seluruh tabel atau diam-diam menggantinya dengan hari ini.
- Tabel hanya menampilkan **Jam (WIB), Siswa, Kelas, Guru penginput**. Pending dan telah terverifikasi sama-sama termasuk jadwal. Riwayat Guru/kelas yang dinonaktifkan tetap tampil.
- Urutan database dan permintaan Supabase: `tasmi_date ASC, tasmi_time ASC, id ASC`. ID menjadi penentu urutan untuk jam yang sama.
- Pagination 50 baris dengan hitungan total tepat mencegah hasil tersembunyi akibat batas respons default Supabase. Filter tanggal tetap dipertahankan saat pindah halaman.
- Jadwal tetap bisa dilihat ketika sesi input ditutup. Tidak ada tombol edit/hapus/verifikasi atau mutasi data pada halaman ini.
- Jadwal kosong dibedakan dari kegagalan kueri/migrasi yang belum dipasang. Kesalahan pemuatan tidak ditampilkan sebagai “belum ada jadwal”.

## Kode dan SQL

| File | Fungsi |
| --- | --- |
| [`src/app/guru/jadwal/page.tsx`](../src/app/guru/jadwal/page.tsx) | Server Component, filter GET, tabel dan navigasi |
| [`src/components/layout/sidebar.tsx`](../src/components/layout/sidebar.tsx) | Menu baru khusus Guru |
| [`src/lib/tasmi/schedule.ts`](../src/lib/tasmi/schedule.ts) | Validasi tanggal, tautan, pagination, kueri Supabase |
| [`src/types/database.ts`](../src/types/database.ts) | Kontrak tipe RPC |
| [`supabase/migrations/20261029000100_phase_7_global_schedule.sql`](../supabase/migrations/20261029000100_phase_7_global_schedule.sql) | RPC baca terproteksi dan indeks jadwal |

Kueri intinya menggunakan klien SSR Guru, tanpa service-role key:

```ts
const { data, count, error } = await client
  .rpc("get_global_tasmi_schedule", { p_date: date }, { count: "exact" })
  .order("tasmi_date", { ascending: true })
  .order("tasmi_time", { ascending: true })
  .order("id", { ascending: true })
  .range(start, start + 49);
```

RPC `SECURITY DEFINER` diperlukan karena SELECT biasa masih dibatasi RLS ke catatan Guru sendiri. Fungsi menggunakan `search_path = ''`, memeriksa JWT authenticated serta profil Guru aktif di PostgreSQL, dan hanya memproyeksikan kolom jadwal. Hak EXECUTE publik/anon/service-role dicabut dan authenticated diberi EXECUTE. Seluruh kebijakan RLS lama dipertahankan: membaca jadwal tidak memberi akses membaca nilai atau profil lengkap Guru lain, mengedit, menghapus, maupun memverifikasi catatan mereka. Halaman juga menjalankan `requireRole("guru")` dan tidak disimpan sebagai cache bersama antar pengguna.

## Pengujian

```powershell
npm run lint
npm run typecheck
npm test
npm run test:db
```

Uji unit baru di [`tests/tasmi-schedule.test.mjs`](../tests/tasmi-schedule.test.mjs) mencakup pergantian hari WIB, tahun kabisat, batas tahun, URL/pagination, akses, tanggal tidak valid, gangguan layanan, proyeksi data, dan pemuatan terpotong. Uji PostgreSQL/PGlite menggunakan SQL migrasi sebenarnya untuk memastikan Guru membaca jadwal lintas pemilik, kolom sensitif tidak tersedia, dan akses tulis RLS tidak melebar.

Uji manual setelah migrasi: input catatan melalui dua akun Guru, lalu pastikan keduanya terlihat pada tanggal yang sama secara kronologis. Coba Besok, tanggal lampau, tanggal kosong tanpa jadwal, serta sesi input tertutup. Saat logout, `/guru/jadwal` harus mengarahkan ke login; Admin tidak boleh masuk ke ruang Guru.

## Fixture browser lokal

[`scripts/preview-guru-fixture.mjs`](../scripts/preview-guru-fixture.mjs) memakai loopback `127.0.0.1:54329`, tidak membaca `.env.local`, tidak menghubungi hosted, dan menyimpan data di RAM. Akun dummy `guru.fixture@example.test` / `Fixture-only-123`. Hari ini berisi tiga jadwal lintas Guru yang harus tampil 08:00, 09:10, 10:20; besok dua jadwal dan kemarin satu jadwal. `2026-11-01` berisi 51 baris untuk pagination dan `2026-12-31` kosong. Kirim `{"scheduleError":true}` ke stdin untuk simulasi error RPC atau `{"sessionActive":false}` untuk menutup sesi input tanpa menutup akses jadwal.

Jika menjalankan QA dengan environment fixture, gunakan proses terpisah dan hentikan setelah pengujian; jangan mengubah `.env.local` menjadi nilai fixture. Salinan aplikasi sementara dapat digunakan ketika server dev utama sedang dipakai agar output `.next` tidak bertabrakan.

## Self-review — 29 Oktober 2026

- ESLint dan TypeScript lulus. Seluruh **194 uji unit** lulus, termasuk tujuh uji jadwal baru. **42 kelompok uji database/RLS** lulus, termasuk enam kelompok jadwal baru.
- Build produksi pada salinan QA lulus; `/guru/jadwal` terdaftar sebagai halaman dinamis. Build ini memakai environment fixture dan tidak ditujukan untuk deployment. Log berada di `artifacts/phase7-build.log`.
- Peninjauan terpisah memeriksa batas akses, proyeksi data, tanggal, pagination, dan komponen halaman. Pengambilan tanggal menggunakan satu objek waktu agar label dan tautan Hari ini tetap konsisten saat melewati tengah malam WIB.
- Browser fixture: menu berada setelah Input Tasmi’, data lintas tiga Guru tampil 08:00 → 09:10 → 10:20, Besok dan date picker berfungsi, serta 51 baris terbagi menjadi dua halaman tanpa kehilangan filter.
- Tanggal kosong tanpa jadwal menghasilkan pesan kosong; gangguan RPC menghasilkan pesan gagal memuat. Sesi input tertutup tetap mengizinkan pembacaan jadwal. Setelah logout, akses `/guru/jadwal` kembali ke login.
- Pada viewport 390 × 844, lebar dokumen dan area gulir halaman sama-sama 375 px; tabel bergulir di dalam panelnya. Bukti [desktop](../artifacts/phase7-jadwal-guru.png) dan [seluler](../artifacts/phase7-jadwal-mobile.png) memakai data dummy lokal.
- QA browser menggunakan salinan sumber di folder sementara dan environment fixture; `.env.local`, output server dev utama, serta data hosted tidak diubah. Sesi QA telah logout dan kedua server QA dihentikan.
