# Fase 7 — Pembaruan 3: Monitoring kronologis dan penghapusan

Pembaruan ini hanya mencakup monitoring Admin, filter tanggal, dan hapus satuan/per tanggal. Fitur swap dan hapus total pada Pengaturan (Pembaruan 4) belum ditambahkan.

## Pemasangan

1. Pastikan migrasi Pembaruan 1 dan 2 sudah dipasang.
2. Di Supabase Dashboard → SQL Editor, jalankan seluruh isi [`20261030000100_phase_7_monitoring_delete.sql`](../supabase/migrations/20261030000100_phase_7_monitoring_delete.sql) **sekali**. SQL ini belum diterapkan ke Supabase hosted selama pengembangan.
3. Buka `/admin/monitoring` dengan akun Admin aktif. Tidak ada environment variable atau dependensi tambahan.

## Perilaku monitoring

- Tanggal terbaru tampil lebih dahulu (`tasmi_date DESC`), lalu jam dari pagi ke sore (`tasmi_time ASC`), dan `id ASC` menjadi penentu urutan jika tanggal/jam sama.
- Tabel dikelompokkan dengan sub-header tanggal Indonesia, misalnya “Jumat, 30 Oktober 2026”. Header kelompok diulang saat tanggal yang sama berlanjut pada halaman berikutnya.
- Penomoran dihitung dari urutan hasil filter dan offset pagination, bukan ID atau waktu input. Jika filter tanggal diterapkan, baris paling pagi pada tanggal itu menjadi No. 1, lalu penomoran berlanjut pada halaman berikutnya. Tanpa filter tanggal, nomor berlanjut melintasi kelompok tanggal.
- Date picker boleh dikosongkan untuk menampilkan semua tanggal. Nilai tidak valid/berganda ditolak; tidak diam-diam digunakan untuk operasi hapus.
- Filter tanggal dipertahankan bersama status, Guru, dan kelas pada pagination serta ekspor Excel. Ekspor memakai urutan yang sama dan menuliskan tanggal pada deskripsi filter workbook.

## Hapus satuan

Tiap baris memiliki tombol berikon Hapus, baik pending maupun sudah terverifikasi. Modal menampilkan nama, tanggal, dan jam serta menyediakan Batal. Aksi menghapus catatan dan nilainya; sertifikat catatan tersebut tidak tersedia lagi dari aplikasi. Penghapusan tidak dapat dibatalkan melalui aplikasi.

Server Action memverifikasi Admin aktif. DELETE memakai UUID dan `updated_at` asli (termasuk mikrodetik), sehingga catatan yang berubah setelah tabel dimuat harus diperiksa ulang sebelum dihapus. Klien tidak boleh mengirim role atau membuat filter penghapusan sendiri.

## Hapus per tanggal

Tombol **Hapus Semua Data di Tanggal Ini** hanya aktif jika filter tanggal valid sudah diterapkan dan data berhasil dimuat. Modal mewajibkan mengetik tanggal persis dalam format `YYYY-MM-DD`. Tombol konfirmasi terkunci selama teks tidak cocok.

**Cakupan selalu seluruh catatan pada tanggal terpilih**, termasuk semua Guru/kelas/status dan halaman yang tidak sedang tampil. Filter lain hanya memengaruhi tabel/Excel, tidak mempersempit penghapusan massal. Hal ini dijelaskan pada tombol dan modal; hitungan hasil mengikuti jumlah yang benar-benar dihapus di database.

RPC `delete_tasmi_records_for_date(p_date, p_confirmation)`:

- Memeriksa JWT authenticated dan profil Admin aktif serta konfirmasi tanggal di PostgreSQL.
- Menggunakan `SECURITY INVOKER`, `search_path = ''`, dan kebijakan DELETE Admin yang sudah ada. RLS tabel tidak diperluas.
- Menjalankan satu `DELETE ... WHERE tasmi_date = p_date` dan mengembalikan jumlah baris. Operasi tidak bergantung batas respons atau pagination.
- Tidak menerima tanggal kosong, tanggal khusus PostgreSQL, atau parameter filter lain; tidak menjalankan TRUNCATE/hapus total.
- Tetap dibatasi ke snapshot pernyataan DELETE: data baru yang masuk sesudah pernyataan tersebut bukan bagian dari hasil yang sudah dihapus.

Modal memakai dialog native, mengunci fokus di dalamnya, mengembalikan fokus ketika dibatalkan, dan menahan pembatalan saat penghapusan sedang diproses. Tidak ada pengulangan hapus otomatis bila hasil jaringan belum pasti; UI meminta Admin memuat ulang untuk memeriksa hasil.

## Kode

| File | Fungsi |
| --- | --- |
| [`src/app/admin/monitoring/page.tsx`](../src/app/admin/monitoring/page.tsx) | Date picker dan kontrol hapus per tanggal |
| [`src/app/admin/monitoring/table.tsx`](../src/app/admin/monitoring/table.tsx) | Pengelompokan, nomor urut, dan tombol hapus baris |
| [`src/app/admin/monitoring/delete-controls.tsx`](../src/app/admin/monitoring/delete-controls.tsx) | Modal konfirmasi satuan/per tanggal |
| [`src/app/admin/monitoring/actions.ts`](../src/app/admin/monitoring/actions.ts) | Otorisasi dan invalidasi tampilan setelah mutasi |
| [`src/lib/admin/monitoring-delete.ts`](../src/lib/admin/monitoring-delete.ts) | Validasi serta DELETE/RPC melalui klien SSR pengguna |
| [`src/lib/admin/monitoring.ts`](../src/lib/admin/monitoring.ts) | Filter dan urutan kueri monitoring/ekspor |
| [`src/app/admin/monitoring/export/route.ts`](../src/app/admin/monitoring/export/route.ts) | Validasi tanggal pada endpoint Excel |

Kueri inti:

```ts
if (filters.date) query = query.eq("tasmi_date", filters.date);
return query.order("tasmi_date", { ascending: false })
  .order("tasmi_time", { ascending: true })
  .order("id", { ascending: true });
```

## Pengujian

```powershell
npm run lint
npm run typecheck
npm test
npm run test:db
```

Uji layanan mencakup filter tanggal valid/tidak valid/berganda, semua batch ekspor, link pagination, penolakan akun bukan Admin, revisi catatan usang, konfirmasi tanggal salah, cakupan tanggal, dan kegagalan jaringan tanpa retry otomatis.

Uji SQL/PGlite menjalankan migrasi sebenarnya: Admin dapat menghapus pending/terverifikasi pada tepat satu tanggal, tanggal lain utuh, Guru/akun nonaktif/anon ditolak, dan penghapusan membebaskan slot agar dapat dipesan lagi. Uji tersebut tidak menghubungi Supabase hosted.

Fixture `scripts/preview-admin-fixture.mjs` dimulai dengan 26 catatan dummy di RAM. Kontrol stdin `{"seedBulkDate":true}` menambahkan 25 baris pada `2030-01-01`, lintas Guru/kelas/status, untuk membuktikan operasi per tanggal melampaui satu halaman. Restart fixture memulihkan data dummy awal; tidak ada data produksi yang dipakai.

## Self-review — 30 Oktober 2026

- ESLint, TypeScript, **218 uji unit**, dan **54 kelompok uji database/RLS** lulus. Log berada di `artifacts/phase7-update3-unit-tests.log` dan `artifacts/phase7-delete-database-tests.log`.
- Build produksi pada salinan QA lulus setelah perbaikan modal. Log `artifacts/phase7-update3-build.log`; output memakai environment fixture, tidak untuk deployment dan tidak menimpa output server dev utama.
- Review terpisah memeriksa akses hapus, scope tanggal, revisi catatan, konfirmasi, urutan, grouping, dan perilaku modal. Tombol pemicu tetap dapat menerima fokus saat dialog ditutup; perbaikan lebar `calc` memastikan dialog tidak keluar layar.
- Browser: tanpa filter tanggal, tombol bulk terkunci. Filter `2030-01-01` memperlihatkan 25 baris dalam dua halaman dengan nomor 1–25 dan tanggal tetap pada tautan pagination. Modal satuan menampilkan identitas yang benar; modal bulk menolak tanggal salah dan mengaktifkan tombol hanya untuk tanggal persis. Modal dibatalkan selama QA browser.
- Uji layanan melalui SDK pada fixture (`artifacts/phase7-monitoring-fixture-check.mjs`) menolak revisi usang, menghapus tepat satu catatan, lalu menghapus seluruh 25 catatan tanggal uji lewat RPC. ID pada tanggal lain tetap sama. Browser yang dimuat ulang menampilkan hasil kosong untuk tanggal yang sudah dihapus. Hasil ini memakai HTTP fixture, sedangkan SQL sebenarnya diverifikasi melalui PGlite.
- Viewport 390 × 844: lebar dokumen/scroll sama-sama 375 px; dialog 343 px berada di dalam layar. Fokus kembali ke tombol asal setelah Batal. Bukti [pengelompokan](../artifacts/phase7-monitoring-chronological.png), [modal satuan](../artifacts/phase7-monitoring-delete-single.png), [modal tanggal](../artifacts/phase7-monitoring-delete-date.png), dan [modal seluler](../artifacts/phase7-monitoring-delete-mobile.png).
- Pengujian memakai salinan aplikasi sementara tanpa `.env.local` hosted. Akun fixture sudah logout dan kedua server QA dihentikan. Tidak ada penghapusan atau migrasi terhadap Supabase hosted.
