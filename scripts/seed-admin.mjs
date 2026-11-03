import { pathToFileURL } from "node:url";
import nextEnvironment from "@next/env";
import { createClient } from "@supabase/supabase-js";

const { loadEnvConfig } = nextEnvironment;

export function readSeedEnvironment(env) {
  const names = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "SEED_ADMIN_EMAIL",
    "SEED_ADMIN_PASSWORD",
    "SEED_ADMIN_FULL_NAME",
    "SEED_ADMIN_USERNAME",
  ];
  const missing = names.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error(`Environment belum diisi: ${missing.join(", ")}.`);

  let url;
  try {
    url = new URL(env.NEXT_PUBLIC_SUPABASE_URL);
  } catch {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL harus URL HTTP/HTTPS yang valid.");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL harus URL HTTP/HTTPS yang valid.");
  }

  const email = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const username = env.SEED_ADMIN_USERNAME.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("SEED_ADMIN_EMAIL tidak valid.");
  if (!/^[a-z0-9_.-]{3,50}$/.test(username)) throw new Error("SEED_ADMIN_USERNAME tidak valid.");
  if (env.SEED_ADMIN_PASSWORD.length < 8) throw new Error("Password awal minimal 8 karakter.");

  return {
    url: url.toString(),
    secretKey: env.SUPABASE_SECRET_KEY.trim(),
    email,
    password: env.SEED_ADMIN_PASSWORD,
    fullName: env.SEED_ADMIN_FULL_NAME.trim(),
    username,
  };
}

async function findUserByEmail(client, email) {
  const perPage = 1000;
  for (let page = 1; ; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error("Gagal memeriksa akun Auth. Periksa URL dan secret key Supabase.");
    const user = data.users.find((entry) => entry.email?.toLowerCase() === email);
    if (user) return user;
    if (data.users.length < perPage) return null;
  }
}

// Dependency injection keeps the bootstrap behavior testable without live keys.
export async function seedAdmin(client, config) {
  let user = await findUserByEmail(client, config.email);
  let created = false;

  if (user) {
    const { data: profile, error } = await client
      .from("users_profiles")
      .select("id, role, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw new Error("Gagal membaca profil. Jalankan migration database terlebih dahulu.");
    if (profile?.role === "admin") {
      return { id: user.id, created: false, active: profile.is_active };
    }
    // Only resume a partial bootstrap created by this script. An existing guru
    // or unrelated Auth user must never be silently promoted or overwritten.
    if (profile || user.app_metadata?.tasmi_fila_bootstrap !== true) {
      throw new Error("Email sudah digunakan akun lain. Seed tidak mengubah role atau password akun tersebut.");
    }
  } else {
    const { data, error } = await client.auth.admin.createUser({
      email: config.email,
      password: config.password,
      email_confirm: true,
      app_metadata: { tasmi_fila_bootstrap: true },
      user_metadata: { full_name: config.fullName },
    });
    if (error || !data.user) {
      throw new Error("Gagal membuat akun admin. Periksa kebijakan password dan layanan Supabase Auth.");
    }
    user = data.user;
    created = true;
  }

  const { error } = await client.from("users_profiles").insert({
    id: user.id,
    full_name: config.fullName,
    username: config.username,
    role: "admin",
    is_active: true,
  });
  if (error) {
    // Keep the Auth account: re-running can safely resume without resetting its
    // password. Never delete an existing account to hide a provisioning error.
    throw new Error("Akun Auth tersedia, tetapi profil admin gagal disimpan. Periksa migration/username lalu jalankan seed kembali.");
  }

  return { id: user.id, created, active: true };
}

async function main() {
  loadEnvConfig(process.cwd());
  const config = readSeedEnvironment(process.env);
  const client = createClient(config.url, config.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const result = await seedAdmin(client, config);
  console.log(
    result.created
      ? "Admin default berhasil dibuat di Supabase Auth dan users_profiles."
      : `Admin sudah tersedia; password dan profil dipertahankan. Status: ${result.active ? "aktif" : "nonaktif"}.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Seed admin gagal.");
    process.exitCode = 1;
  });
}
