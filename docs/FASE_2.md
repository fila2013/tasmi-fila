# Fase 2 — Autentikasi dan proteksi rute

Lingkup fase ini: login email/username, Supabase Auth dengan cookies SSR, logout, middleware/proxy, dan layout/sidebar dasar Admin serta Guru. Menu fitur berikutnya ditampilkan nonaktif; belum ada CRUD, formulir Tasmi’, ekspor, atau generator sertifikat.

## Environment yang digunakan

Tiga variabel pada `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
```

Publishable/legacy anon key dipakai untuk sesi pengguna dan query yang tunduk RLS. Secret/legacy service-role key hanya di server: untuk lookup username → email Auth dan bootstrap admin. Hasil lookup email tidak dikirim ke browser. Login dengan email memakai Auth secara langsung.

Tidak diperlukan environment OAuth atau callback URL untuk login password pada fase ini. Environment lokal harus juga diisi pada host Next.js jika aplikasi kelak dideploy. Jangan menyimpan secret key di variabel berawalan `NEXT_PUBLIC_`.

Hasil pemeriksaan hosted pada **23 Oktober 2026**:

- Tiga variabel koneksi terisi; endpoint Supabase Auth/provider email merespons, dan secret key berhasil mengakses Auth Admin API.
- Empat tabel aplikasi belum ditemukan oleh PostgREST (`PGRST205`). Jalankan migration Fase 1 terlebih dahulu, lalu `supabase/seed.sql` melalui SQL Editor.
- Pendaftaran publik masih aktif. Matikan **Allow new users to sign up** di Dashboard Authentication.
- Profil admin belum dapat diverifikasi sebelum tabel tersedia. Tidak ada akun/database yang diubah selama pemeriksaan.
- Empat variabel bootstrap `SEED_ADMIN_*` belum terisi. Variabel ini hanya dibutuhkan ketika menjalankan skrip seed admin, bukan setiap login.

Jika admin belum dibuat, tambahkan ke `.env.local` menggunakan nilai awal PRD atau password pilihan Anda:

```dotenv
SEED_ADMIN_EMAIL=finsani52@gmail.com
SEED_ADMIN_PASSWORD=123456fiblm
SEED_ADMIN_FULL_NAME=Administrator Tasmi Fila
SEED_ADMIN_USERNAME=finsani52
```

Setelah SQL tersedia, jalankan:

```powershell
npm run seed:admin
npm run check:supabase
```

Ekspektasi `check:supabase`: koneksi Auth/key berhasil, pendaftaran publik nonaktif, empat tabel tersedia, seed singleton ada, dan profil admin terhubung ke Auth terkonfirmasi. Skrip hanya membaca data, tidak menampilkan key/password, dan keluar dengan code 1 jika prasyarat belum lengkap. Jangan mengganti seluruh `.env.local` dengan `.env.example` karena akan menghapus kredensial Anda.

## Alur dan keamanan

- `/` mengarahkan ke `/login` atau dashboard role aktif.
- `/login` memiliki validasi Zod di server, status proses, pesan kegagalan umum, serta tombol tampil/sembunyikan password. Tidak ada pendaftaran publik atau pilihan role di form.
- Email/username dinormalisasi; password tidak di-trim. Username diselesaikan melalui lookup server yang dibatasi ke identitas akun, lalu autentikasi tetap menggunakan password Supabase.
- Supabase Auth memvalidasi identitas. `users_profiles.role` dan `is_active` menentukan akses. `user_metadata`, isi cookie tanpa verifikasi, query string, dan field form tidak menentukan role.
- `src/proxy.ts` memanggil `auth.getUser()` untuk validasi server, lalu membaca profil terbaru. `getSession()` tidak digunakan untuk otorisasi.
- Refresh cookies diteruskan ke request bagi Server Components dan ke response bagi browser, termasuk saat redirect serta ketika sesi dihapus. Chunk cookie sebelumnya tidak hilang saat adapter dipanggil lebih dari sekali.
- Cookies memakai path `/`, SameSite Lax, dan Secure pada produksi. Opsi masa simpan default Supabase SSR dipertahankan agar sesi persisten. Gunakan HTTPS pada deployment produksi.
- Response akun dan redirect memakai `private, no-store` untuk mencegah cache bersama menyimpan sesi atau halaman akun.
- Layout **dan halaman** memanggil `requireRole`. Pada fase berikutnya, setiap Server Action/Route Handler/data sensitif wajib memeriksa role kembali sebelum memakai klien berprivilege. Proteksi tidak boleh hanya bergantung pada sidebar atau middleware.
- Login dengan akun nonaktif/tanpa profil ditolak dan sesi baru dibuang. Jika layanan gagal, akses tetap ditolak.
- Destination redirect berasal dari role, bukan input `next`/`returnTo`. Tidak ada redirect ke domain eksternal.
- Logout menggunakan Server Action POST dan scope `local`, membersihkan sesi browser ini dan menginvalidasi cache router. Proteksi CSRF Server Actions bawaan Next.js dipertahankan.

| Kondisi | `/admin/*` | `/guru/*` |
| --- | --- | --- |
| Belum login/sesi tidak valid | Ke `/login` | Ke `/login` |
| Admin aktif | Diizinkan | Ke `/admin` |
| Guru aktif | Ke `/guru` | Diizinkan |
| Nonaktif/tanpa profil/role tidak dikenal | Ke `/login` | Ke `/login` |

## Cara menguji

```powershell
npm run check
npm run build
npm run dev
```

Pengujian otomatis autentikasi memeriksa login yang valid/tidak valid, kegagalan Auth/database, profil nonaktif, metadata palsu, role salah, seluruh subrute termasuk URL berekstensi, redirect aman, refresh/penghapusan/chunk cookies, forwarding request cookies, serta header tanpa cache. Fake client dipakai untuk pengujian role; tidak dibuat akun guru sementara pada proyek live.

Uji manual setelah Supabase siap:

1. Tanpa login, buka `/admin`, `/admin/pengguna`, `/guru`, dan `/guru/input`: semua harus menuju `/login`.
2. Kirim password salah: muncul pesan umum; tidak masuk dashboard.
3. Login admin menggunakan email atau username `finsani52`: menuju `/admin`. Membuka `/guru` kembali ke `/admin`.
4. Muat ulang dashboard dan tutup/buka kembali browser: sesi tetap digunakan selama belum kedaluwarsa/dicabut.
5. Klik “Keluar dari akun”: menuju login. Muat ulang atau buka URL dashboard: akses kembali ditolak.
6. Saat akun guru tersedia, ulangi login dan pastikan guru hanya masuk `/guru`. Nonaktifkan profil melalui kontrol admin saat fitur tersebut tersedia; request selanjutnya harus ditolak.
7. Buka pada layar kecil: form tetap terbaca, navigasi tidak meluber, dan tombol dapat dijangkau keyboard.

Login sukses pada proyek hosted baru bisa diuji setelah migration, seed, dan admin tersedia. Keberhasilan unit test tidak diklaim sebagai keberhasilan login hosted.

## Hasil self-review 23 Oktober 2026

- ESLint dan TypeScript lulus; 50 unit test dan 17 kelompok uji SQL/RLS lulus.
- Build produksi Webpack berhasil, termasuk kompilasi proxy dan halaman akun dinamis.
- Uji HTTP nyata: enam rute anonim diarahkan ke login dengan HTTP 307 dan `no-store`; halaman login/CSS HTTP 200; cookie dengan token dan metadata admin palsu tetap ditolak.
- Uji browser: submit akun uji yang salah ditolak dengan pesan umum; tidak ada warning/error console. Pada viewport 390 × 844, tidak ada overflow horizontal dan tombol masuk terlihat.
- Secret key tidak ditemukan pada 27 berkas JavaScript publik hasil build yang diperiksa.
- Pemeriksaan hosted bersifat baca-saja dan menemukan prasyarat SQL/signup/bootstrap di atas; tidak ada akun atau data produksi yang dibuat/diubah.

![Tampilan login pada ponsel](../artifacts/phase-2-login-mobile.png)

Acuan: [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [Proxy Next.js](https://nextjs.org/docs/app/api-reference/file-conventions/proxy), [otorisasi server Next.js](https://nextjs.org/docs/app/guides/authentication).
