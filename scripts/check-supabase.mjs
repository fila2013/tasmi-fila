import { pathToFileURL } from "node:url";
import nextEnvironment from "@next/env";
import { createClient } from "@supabase/supabase-js";

const { loadEnvConfig } = nextEnvironment;

export async function checkSupabase(env = process.env) {
  const required = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"];
  const missing = required.filter((name) => !env[name]?.trim());
  for (const name of required) console.log(`${name}: ${missing.includes(name) ? "BELUM DIISI" : "terisi"}`);
  if (missing.length) return false;

  let url;
  try {
    url = new URL(env.NEXT_PUBLIC_SUPABASE_URL);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
  } catch {
    console.log("FAIL format NEXT_PUBLIC_SUPABASE_URL");
    return false;
  }

  const request = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(15000) });
  const admin = createClient(url.href, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: request },
  });
  let healthy = true;

  try {
    const response = await request(new URL("/auth/v1/settings", url), {
      headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY },
    });
    if (!response.ok) throw new Error();
    const settings = await response.json();
    console.log("PASS koneksi Auth / publishable key");
    console.log(`${settings.disable_signup ? "PASS" : "PERLU DIATUR"} pendaftaran publik ${settings.disable_signup ? "nonaktif" : "masih aktif"}`);
    console.log(`${settings.external?.email ? "PASS" : "PERLU DIATUR"} provider email/password`);
    if (!settings.disable_signup || !settings.external?.email) healthy = false;
  } catch {
    console.log("FAIL koneksi Auth / publishable key (periksa URL, key, dan jaringan)");
    healthy = false;
  }

  try {
    const { error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
    console.log(`${error ? "FAIL" : "PASS"} secret key / Auth Admin API`);
    if (error) healthy = false;
  } catch {
    console.log("FAIL secret key / Auth Admin API");
    healthy = false;
  }

  for (const table of ["users_profiles", "classes", "system_settings", "tasmi_records"]) {
    try {
      // A GET also exposes PostgREST's JSON error code. HEAD responses may omit
      // the error body (and count), so they cannot prove a table exists.
      const { error, count, status } = await admin.from(table).select("id", { count: "exact" }).limit(1);
      if (error) {
        console.log(`FAIL tabel ${table} (HTTP ${status}, kode ${error.code || "tidak tersedia"}; periksa migration dan secret key)`);
        healthy = false;
      } else {
        console.log(`PASS tabel ${table}; jumlah baris ${count}`);
      }
    } catch {
      console.log(`FAIL koneksi tabel ${table}`);
      healthy = false;
    }
  }

  try {
    // Metadata only: do not list/download objects, generate signed URLs, or alter the bucket.
    const { data: bucket, error } = await admin.storage.getBucket("certificate-assets");
    if (error || !bucket) {
      const missingBucket = error?.statusCode === "404" || error?.message === "Bucket not found";
      console.log(missingBucket
        ? "FAIL bucket certificate-assets belum tersedia; jalankan migrasi Storage Fase 6"
        : "FAIL konfigurasi bucket certificate-assets belum dapat dibaca; periksa migrasi, secret key, dan jaringan");
      healthy = false;
    } else {
      const privateBucket = bucket.public === false;
      const correctLimit = bucket.file_size_limit === 2097152;
      const expectedMimeTypes = ["image/png", "image/jpeg", "image/webp"];
      const actualMimeTypes = bucket.allowed_mime_types;
      const correctMimeTypes = Array.isArray(actualMimeTypes) && actualMimeTypes.length === expectedMimeTypes.length
        && expectedMimeTypes.every((mime) => actualMimeTypes.includes(mime));
      console.log(`${privateBucket ? "PASS" : "PERLU DIATUR"} bucket certificate-assets privat`);
      console.log(`${correctLimit ? "PASS" : "PERLU DIATUR"} batas unggah Storage tepat 2 MiB`);
      console.log(`${correctMimeTypes ? "PASS" : "PERLU DIATUR"} tipe logo Storage hanya PNG/JPEG/WebP`);
      if (!privateBucket || !correctLimit || !correctMimeTypes) healthy = false;
    }
  } catch {
    console.log("FAIL koneksi Storage certificate-assets; periksa migrasi, secret key, dan jaringan");
    healthy = false;
  }

  try {
    const { data: settings, error: settingsError } = await admin.from("system_settings").select("id, is_input_session_active").eq("id", 1).maybeSingle();
    console.log(`${!settingsError && settings ? "PASS" : "FAIL"} seed pengaturan singleton`);
    if (settingsError || !settings) healthy = false;

    const { data: profile, error } = await admin.from("users_profiles").select("id, role, is_active").eq("role", "admin").eq("is_active", true).limit(1).maybeSingle();
    if (error || !profile) {
      console.log("FAIL belum ditemukan profil admin aktif");
      for (const name of ["SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD", "SEED_ADMIN_FULL_NAME", "SEED_ADMIN_USERNAME"]) {
        console.log(`${name}: ${env[name]?.trim() ? "terisi" : "dibutuhkan jika menjalankan seed:admin"}`);
      }
      healthy = false;
    } else {
      const { data, error: authError } = await admin.auth.admin.getUserById(profile.id);
      const available = !authError && Boolean(data.user?.email_confirmed_at);
      console.log(`${available ? "PASS" : "FAIL"} profil admin terhubung ke akun Auth terkonfirmasi`);
      if (!available) healthy = false;
    }
  } catch {
    console.log("FAIL pemeriksaan seed dan akun admin");
    healthy = false;
  }

  console.log("Pemeriksaan hanya membaca konfigurasi/data; tidak mengubah akun, database, atau Storage.");
  return healthy;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnvConfig(process.cwd());
  checkSupabase().then((healthy) => { process.exitCode = healthy ? 0 : 1; }).catch(() => {
    console.error("Pemeriksaan Supabase gagal. Nilai rahasia tidak ditampilkan.");
    process.exitCode = 1;
  });
}
