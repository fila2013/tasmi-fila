import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { z } from "zod";
import {
  createTeacherSchema, updateTeacherSchema, resetTeacherPasswordSchema, deleteTeacherSchema,
  type AdminActor, type UserFormState,
} from "./user-validation";

type Dependencies = { client: SupabaseClient<Database>; actor: AdminActor; randomId?: () => string };
type TargetProfile = Pick<Database["public"]["Tables"]["users_profiles"]["Row"], "id" | "role" | "is_active" | "username">;

function denied(actor: AdminActor | null | undefined) {
  return !actor || actor.role !== "admin" || actor.is_active !== true || !z.uuid().safeParse(actor.id).success;
}

async function findTeacher(dependencies: Dependencies, id: string): Promise<TargetProfile | null> {
  if (id === dependencies.actor.id) return null;
  const { data, error } = await dependencies.client.from("users_profiles")
    .select("id, role, is_active, username").eq("id", id).maybeSingle();
  if (error || !data || data.role !== "guru") return null;
  return data;
}

const forbidden: UserFormState = { error: "Hanya Admin aktif yang dapat mengelola akun Guru." };
const unavailable: UserFormState = { error: "Akun Guru tidak ditemukan atau tidak dapat dikelola. Muat ulang daftar." };

export async function createTeacher(input: unknown, dependencies: Dependencies): Promise<UserFormState> {
  if (denied(dependencies.actor)) return forbidden;
  const parsed = createTeacherSchema.safeParse(input);
  if (!parsed.success) return { error: "Periksa kembali isian akun.", fieldErrors: parsed.error.flatten().fieldErrors };
  const { client } = dependencies;
  let createdId: string | null = null;

  async function cancelProvisioning(): Promise<UserFormState> {
    if (!createdId) return { error: "Belum berhasil membuat akun Guru. Silakan coba lagi." };
    try {
      const { error } = await client.auth.admin.deleteUser(createdId);
      if (!error) return { error: "Profil gagal disimpan. Pembuatan akun telah dibatalkan; periksa username lalu coba lagi." };
    } catch { /* Report an incomplete compensation without logging credentials. */ }
    return { error: `Penyiapan akun perlu ditinjau. Muat ulang daftar sebelum mencoba lagi. Referensi akun: ${createdId}.` };
  }

  try {
    const { data: duplicate, error: lookupError } = await client.from("users_profiles")
      .select("id").eq("username", parsed.data.username).maybeSingle();
    if (lookupError) return { error: "Daftar pengguna belum dapat diperiksa. Silakan coba lagi." };
    if (duplicate) return { error: "Username sudah digunakan.", fieldErrors: { username: ["Pilih username lain."] } };

    // A stable internal Auth email means renaming the login username never
    // requires a second, non-transactional mutation of the Auth identity.
    const internalEmail = `${(dependencies.randomId ?? (() => crypto.randomUUID()))()}@guru.tasmi-fila.invalid`;
    const { data, error } = await client.auth.admin.createUser({
      email: internalEmail,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.data.full_name },
    });
    if (error || !data.user) return { error: "Akun belum berhasil dibuat. Periksa kebijakan kata sandi Supabase dan coba lagi." };
    createdId = data.user.id;

    const { data: profile, error: profileError } = await client.from("users_profiles").insert({
      id: createdId, full_name: parsed.data.full_name, username: parsed.data.username,
      role: "guru", is_active: true,
    }).select("id").single();

    if (profileError || !profile) return cancelProvisioning();
    return { success: "Akun Guru berhasil dibuat. Guru dapat masuk menggunakan username dan kata sandi awalnya." };
  } catch {
    if (createdId) return cancelProvisioning();
    return { error: "Layanan akun belum dapat dihubungi. Muat ulang daftar sebelum mencoba lagi." };
  }
}

export async function updateTeacher(input: unknown, dependencies: Dependencies): Promise<UserFormState> {
  if (denied(dependencies.actor)) return forbidden;
  const parsed = updateTeacherSchema.safeParse(input);
  if (!parsed.success) return { error: "Periksa kembali isian akun.", fieldErrors: parsed.error.flatten().fieldErrors };

  try {
    const target = await findTeacher(dependencies, parsed.data.id);
    if (!target) return unavailable;
    const { data, error } = await dependencies.client.from("users_profiles").update({
      full_name: parsed.data.full_name, username: parsed.data.username, is_active: parsed.data.is_active,
    }).eq("id", target.id).eq("role", "guru").select("id").maybeSingle();
    if (error?.code === "23505") return { error: "Username sudah digunakan.", fieldErrors: { username: ["Pilih username lain."] } };
    if (error || !data) return { error: "Perubahan akun belum berhasil. Muat ulang daftar dan coba lagi." };
    return { success: "Data Guru berhasil diperbarui." };
  } catch {
    return { error: "Layanan akun belum dapat dihubungi. Muat ulang daftar sebelum mencoba lagi." };
  }
}

export async function resetTeacherPassword(input: unknown, dependencies: Dependencies): Promise<UserFormState> {
  if (denied(dependencies.actor)) return forbidden;
  const parsed = resetTeacherPasswordSchema.safeParse(input);
  if (!parsed.success) return { error: "Periksa kembali kata sandi.", fieldErrors: parsed.error.flatten().fieldErrors };

  try {
    const target = await findTeacher(dependencies, parsed.data.id);
    if (!target) return unavailable;
    const { data, error } = await dependencies.client.auth.admin.updateUserById(target.id, { password: parsed.data.password });
    if (error || !data.user) return { error: "Kata sandi belum berhasil diubah. Periksa kebijakan Supabase dan coba lagi." };
    return { success: "Kata sandi Guru berhasil diubah." };
  } catch {
    return { error: "Layanan akun belum dapat dihubungi. Silakan coba lagi." };
  }
}

export async function deleteTeacher(input: unknown, dependencies: Dependencies): Promise<UserFormState> {
  if (denied(dependencies.actor)) return forbidden;
  const parsed = deleteTeacherSchema.safeParse(input);
  if (!parsed.success) return { error: "Konfirmasi penghapusan belum valid." };

  try {
    const target = await findTeacher(dependencies, parsed.data.id);
    if (!target) return unavailable;
    if (parsed.data.confirm_username !== target.username) return { error: "Ketik username Guru dengan tepat untuk mengonfirmasi penghapusan." };

    const { data: history, error: historyError } = await dependencies.client.from("tasmi_records").select("id")
      .or(`teacher_id.eq.${target.id},verified_by.eq.${target.id}`).limit(1).maybeSingle();
    if (historyError) return { error: "Riwayat akun belum dapat diperiksa. Penghapusan dibatalkan." };
    if (history) return { error: "Guru memiliki riwayat Tasmi’. Nonaktifkan akun untuk mempertahankan nama Guru dan riwayat tersebut." };

    // Phase 3 FK migration makes Auth DELETE + profile cascade atomic. The
    // record FK still RESTRICTs deletion if history appears after our check.
    // Never delete the profile first and never use irreversible Auth soft-delete
    // as a substitute for the reversible is_active setting.
    const { error } = await dependencies.client.auth.admin.deleteUser(target.id);
    if (error) return { error: "Akun belum dapat dihapus. Pastikan migrasi Fase 3 sudah diterapkan dan akun tidak memiliki riwayat." };
    return { success: "Akun Guru beserta profilnya berhasil dihapus." };
  } catch {
    return { error: "Hasil penghapusan belum dapat dipastikan. Muat ulang daftar sebelum mencoba lagi." };
  }
}
