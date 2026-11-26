# Edit nama siswa dan nama ayah oleh Admin

Pada `/admin/monitoring`, tombol **Edit Nama** berikon pensil tersedia untuk catatan pending dan telah tertasmi. Modal memiliki dua input: Nama Lengkap Siswa dan Nama Ayah (Opsional). Setelah disimpan, modal tertutup, pesan sukses tampil di atas tabel, dan data Monitoring dimuat ulang dengan filter yang sama.

## Implementasi

- `src/app/admin/monitoring/edit-names-control.tsx`: modal native `dialog`, fokus input pertama, pembatasan fokus native, validasi Zod di klien, pesan kesalahan per field, serta penguncian ketika menyimpan. Isian tidak hilang ketika validasi gagal. Batal/Escape menutup tanpa menyimpan.
- `src/app/admin/monitoring/table.tsx`: tombol tersedia di luar percabangan status, di antara Tukar jadwal dan Hapus.
- `src/lib/admin/monitoring-names.ts`: skema Zod dan layanan penyimpanan. Nama siswa di-trim, wajib 2–150 karakter; nama ayah di-trim, maksimal 150 karakter, kosong menjadi `null`.
- `src/app/admin/monitoring/actions.ts`: Server Action memanggil `requireRole("admin")`, menggunakan klien SSR dengan sesi pengguna, lalu menjalankan layanan. Tidak memakai service key/bypass RLS.

Payload database ditulis eksplisit:

```ts
client.from("tasmi_records")
  .update({ student_name, father_name })
  .eq("id", id)
  .eq("updated_at", expected_updated_at)
  .select("id").maybeSingle();
```

UUID dan timestamp tervalidasi; timestamp asli termasuk mikrodetik dipertahankan. Tidak ada field tanggal, waktu, kelas, Juz, nilai, guru, maupun status dalam payload. Pemutakhiran hanya berhasil jika versi catatan masih sama. Jika sudah berubah/dihapus, dialog meminta muat ulang dan tidak menimpa versi baru. Kegagalan jaringan dengan hasil yang belum pasti juga meminta muat ulang, tanpa retry otomatis.

Setelah berhasil, `revalidateTasmiViews()` memperbarui Monitoring, jadwal Guru, daftar dan preview sertifikat, beserta tampilan Tasmi' lainnya; `router.refresh()` memperbarui halaman aktif. Nama ayah tetap hanya tampil di Monitoring/Jadwal, sedangkan sertifikat memakai nama siswa yang telah diperbaiki. PDF yang sudah pernah diunduh tetap merupakan berkas lama; cetak ulang untuk mendapatkan nama baru.

## Database / SQL

Tidak diperlukan migrasi, perubahan RLS, environment, atau dependensi baru. Ini mengandalkan migrasi Fase 1–8 yang sudah ada, terutama kolom `father_name` dari `20261030000300_phase_8_father_name.sql`.

Kebijakan `records_update` yang sudah ada memiliki cabang Admin aktif pada `USING` dan `WITH CHECK`. Izin UPDATE tabel juga sudah diberikan kepada role `authenticated`. Guru tetap tunduk pada aturan kepemilikan, sesi input, dan status pending yang sudah ada; fitur Admin ini tidak memperluas hak akses Guru.

SQL berikut opsional untuk memeriksa konfigurasi proyek, bersifat baca saja:

```sql
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'tasmi_records'
  and policyname in ('records_select', 'records_update');

select has_table_privilege('authenticated', 'public.tasmi_records', 'UPDATE')
  as authenticated_can_update;
```

Trigger `tasmi_records_guard` tetap memelihara `updated_at` dan jejak verifikasi asli. Trigger slot keluar lebih awal jika tanggal/jam tidak berubah, sehingga koreksi nama juga dapat dilakukan pada histori lama tanpa memesan ulang slot atau menonaktifkan validasi booking. Tidak ada SQL yang perlu dijalankan ke Supabase hosted untuk fitur ini.

## Pengujian

```powershell
node --import tsx --test tests/monitoring-names.test.mjs
npm run check
npm run build
```

Uji unit memeriksa trim, minimal dua karakter, batas panjang, kosong/null, otorisasi, payload dua kolom, penolakan field tambahan, revisi asli, dan hasil gagal/ambigu. Suite database lokal PGlite menjalankan SQL/RLS/trigger proyek asli, termasuk koreksi pending/terverifikasi saat sesi tutup, keutuhan semua field lain, nama ayah `NULL`, penolakan revisi lama, penolakan peran, dan histori slot yang beririsan. Suite lokal bukan pengujian Supabase Auth/Storage hosted atau konkurensi beberapa koneksi.

Langkah uji manual:

1. Masuk sebagai Admin dan buka Monitoring. Pastikan Edit Nama muncul pada kedua status.
2. Buka modal: hanya dua input nama terlihat. Coba nama kosong, spasi, atau satu karakter; harus muncul kesalahan dan data tidak berubah.
3. Perbaiki nama dengan spasi di awal/akhir, lalu Simpan Nama. Modal tertutup, pesan sukses muncul, tabel menampilkan nama tanpa spasi tersebut.
4. Hapus seluruh nama ayah dan simpan. Baris nama ayah hilang tanpa placeholder; nilai database menjadi `NULL`.
5. Bandingkan jadwal, kelas, Juz, nilai, Guru, status, dan waktu/verifikator sebelum/sesudah; semuanya sama. Buka ulang preview sertifikat untuk melihat nama siswa terbaru.
6. Buka modal yang sama di dua tab. Simpan tab pertama, lalu tab kedua. Tab kedua harus meminta muat ulang dan tidak menimpa nama dari tab pertama.
7. Periksa pada layar ponsel; modal dan tombol harus dapat digunakan. Masuk sebagai Guru untuk memastikan halaman Monitoring tetap terlindungi.

## Hasil self-review — 25 November 2026

- ESLint dan TypeScript lulus; seluruh 254 tes unit dan 93 pemeriksaan database lokal lulus.
- Build produksi lulus di salinan sementara dengan environment dummy. Build pertama berhenti setelah kompilasi/optimasi karena pemberitahuan upgrade Next.js; pengulangan perintah yang sama selesai dengan exit code 0 tanpa mengubah dependensi.
- Browser menjalankan build produksi dengan fixture loopback: edit pending dan terverifikasi berhasil; trim dan pengosongan ayah bekerja; sel jadwal, capaian, nilai, Guru, dan status tetap sama. Preview sertifikat memuat nama siswa terbaru dan tidak memuat nama ayah.
- Nama satu karakter ditolak, dan kedua isian tetap tersedia untuk diperbaiki. Edit dari versi lama ditolak setelah fixture mensimulasikan perubahan eksternal; tombol Simpan dikunci sampai muat ulang, dan nama terbaru tidak tertimpa. Tidak ada error console browser selama pemeriksaan.
- Modal pada viewport 390 × 844 berukuran 343 × 416 piksel dan seluruhnya berada di layar. Fokus awal berada pada input nama siswa; hanya dua input teks yang terlihat.

Bukti tampilan: [modal desktop](../artifacts/admin-edit-names-modal.jpg) dan [modal ponsel](../artifacts/admin-edit-names-mobile.jpg). Log: [unit](../artifacts/admin-edit-names-unit.log), [database](../artifacts/admin-edit-names-db.log), [build](../artifacts/admin-edit-names-build-retry.log). Pengujian tidak membaca/menyalin `.env.local` atau menyentuh data Supabase hosted.
