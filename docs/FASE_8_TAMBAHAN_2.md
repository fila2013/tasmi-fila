# Fase 8 — Fitur Tambahan 2: Waktu ketik dan daftar

Field Waktu Tasmi’ pada `/guru/input` memakai combobox: Guru dapat mengetik `HH:mm` langsung atau membuka tombol **Pilih waktu dari daftar**. Daftar berisi jam setiap 5 menit; slot yang beririsan ditandai **Tidak tersedia / Bentrok** dan tidak dapat dipilih.

## Perilaku

- Ketikan tidak diubah/dibulatkan diam-diam: `10:11` ditolak, sedangkan `10:15` valid hanya jika slot tersedia.
- Panah bawah/atas membuka atau menavigasi daftar dan melewati slot bentrok. Enter memilih opsi aktif; Escape dan Tab menutup daftar. Daftar dapat dipilih dengan klik.
- Setelah mengetik, tombol panah menampilkan saran sesuai awalan teks; tombol daftar menampilkan seluruh pilihan waktu.
- Pesan Zod tampil saat waktu tidak valid atau bentrok. Tombol **Kirim data Tasmi’** terkunci jika waktu kosong/tidak valid/bentrok, jadwal masih dimuat, atau jadwal gagal diambil.
- Tanggal dan penyegaran jadwal mereset tampilan dropdown, tanpa menghapus nilai waktu. Respons tanggal lama tetap diabaikan dan jam pilihan divalidasi ulang terhadap jadwal tanggal baru.

`createTasmiTimeSchema()` menjadi satu sumber validasi waktu untuk field langsung dan skema booking utuh. Rentang sesi tetap simetris 40 menit: bila sesi mulai 10:00, calon sesi 09:25 maupun 10:35 bentrok; 09:20 dan 10:40 boleh bila tidak ada sesi lain. Presisi detik/fraksi pada data historis tetap diperhitungkan.

Server tetap mengecek role, sesi input, kelas, seluruh jadwal tanggal pilihan, dan skema Zod sebelum INSERT. Trigger database dari migrasi booking tetap menjadi pengaman terakhir bila dua Guru mengirim bersamaan. Pembaruan ini tidak menambah SQL, environment, atau dependensi.

## Berkas

- `src/app/guru/input/time-combobox.tsx`: input, dropdown, ARIA combobox/listbox, keyboard dan opsi bentrok.
- `src/app/guru/input/form.tsx`: React Hook Form, pesan langsung dan penguncian tombol.
- `src/lib/tasmi/slots.ts`: skema Zod waktu yang digunakan field dan booking.
- `src/lib/tasmi/time-picker.ts`: filter dan navigasi opsi tersedia.
- `tests/tasmi-time-picker.test.mjs`: batas bentrok, navigasi dan konsistensi validasi ketikan/booking.

## Pengujian

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Uji manual sebagai Guru saat sesi dibuka:

1. Ketik `10:11`: muncul pesan kelipatan 5 menit dan tombol kirim terkunci.
2. Ketik jam yang sudah terisi/beririsan: muncul pesan jadwal bentrok dan tombol tetap terkunci.
3. Ketik jam bebas yang valid atau pilih dari daftar: nilai sama digunakan form dan tombol kembali tersedia.
4. Gunakan panah, Enter, Escape dan Tab; opsi bentrok harus dilewati dan klik opsi bentrok tidak mengubah nilai.
5. Ganti tanggal/perbarui jadwal: jangan izinkan pengiriman selama jadwal dimuat. Jika jadwal berubah, validasi ulang waktu pilihan.
6. Lengkapi siswa, kelas, Juz dan empat nilai, lalu kirim pada slot kosong. Setelah sukses waktu dikosongkan dan slot baru menjadi tidak tersedia.

## Self-review — 31 Oktober 2026

Seluruh **248 tes unit** lulus, termasuk navigasi yang melewati slot bentrok dan validasi ketikan yang identik dengan booking. TypeScript serta ESLint lulus. Setelah perapian navigasi, tujuh tes waktu terfokus juga lulus.

Build produksi terakhir pada salinan QA dengan environment fixture lulus. [Log unit](../artifacts/phase8-extra2-unit.log) dan [log build](../artifacts/phase8-extra2-build.log) tersedia. Build ini untuk pengujian, tidak dipakai untuk deployment. Salinan sementara dibersihkan setelah pemeriksaan selesai.

Browser memakai fixture Guru lokal: `10:11` menampilkan kesalahan kelipatan 5 menit dan `10:15` menampilkan bentrok; tombol kirim terkunci pada keduanya. Keyboard memilih `12:00`, klik dropdown memilih `12:05`, lalu pengiriman data lengkap berhasil. Waktu dikosongkan sesudah sukses, dan `12:05` yang baru tersimpan kemudian ditolak sebagai bentrok.

Simulasi Guru lain mengambil `13:00` saat submit ditolak server tanpa menambah kiriman kedua; penyegaran jadwal mengunci slot tersebut. Saat jadwal gagal dimuat, input dan tombol kirim terkunci; pemuatan ulang berhasil memulihkannya. Viewport 390 × 844 menampilkan input/dropdown selebar 285 piksel dengan dropdown setinggi 240 piksel tetap di dalam layar; lebar dokumen dan scroll sama-sama 375 piksel.

Bukti [ketikan tidak valid](../artifacts/phase8-extra2-invalid-time.png), [dropdown bentrok](../artifacts/phase8-extra2-time-dropdown.png), dan [layar kecil](../artifacts/phase8-extra2-time-mobile.png). QA memakai salinan sementara tanpa `.env.local`, data dummy dalam memori, dan tidak menghubungi Supabase hosted. Akun dummy sudah logout dan server QA dihentikan.

Berhenti di Fitur Tambahan 2; penggantian logo halaman login menunggu konfirmasi Fitur Tambahan 3.
