import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { classSchema, idSchema, inputSessionSchema, type MasterFormState } from "./master-validation";

type Dependencies = {
  client: SupabaseClient<Database>;
  /** Supplied from requireRole(), never from form fields or user_metadata. */
  actor: { role?: unknown; is_active?: unknown } | null;
};

function isActiveAdmin(actor: Dependencies["actor"]): boolean {
  return actor?.role === "admin" && actor.is_active === true;
}

const denied: MasterFormState = { error: "Anda tidak memiliki akses untuk mengubah data ini." };
const unavailable: MasterFormState = { error: "Layanan belum dapat dihubungi. Silakan coba lagi." };

function classError(error: { code?: string } | null): MasterFormState {
  if (error?.code === "23505") return { error: "Nama kelas sudah digunakan. Gunakan nama lain." };
  if (error?.code === "23503" || error?.code === "23001") {
    return { error: "Kelas sudah digunakan pada data Tasmi’. Nonaktifkan kelas untuk menjaga riwayat siswa." };
  }
  return { error: "Perubahan kelas belum berhasil disimpan. Silakan muat ulang dan coba lagi." };
}

export async function createClass(input: unknown, { client, actor }: Dependencies): Promise<MasterFormState> {
  if (!isActiveAdmin(actor)) return denied;
  const parsed = classSchema.safeParse(input);
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { data, error } = await client.from("classes").insert(parsed.data).select("id").maybeSingle();
    if (error) return classError(error);
    if (!data) return { error: "Kelas belum tersimpan. Muat ulang dan periksa akses akun Anda." };
    return { success: "Kelas berhasil ditambahkan." };
  } catch {
    return unavailable;
  }
}

export async function updateClass(id: unknown, input: unknown, { client, actor }: Dependencies): Promise<MasterFormState> {
  if (!isActiveAdmin(actor)) return denied;
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return { error: "ID kelas tidak valid. Muat ulang halaman." };
  const parsed = classSchema.safeParse(input);
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    const { data, error } = await client.from("classes").update(parsed.data).eq("id", parsedId.data)
      .select("id").maybeSingle();
    if (error) return classError(error);
    if (!data) return { error: "Kelas tidak ditemukan atau akses Anda sudah berubah. Muat ulang halaman." };
    return { success: "Perubahan kelas berhasil disimpan." };
  } catch {
    return unavailable;
  }
}

export async function deleteClass(id: unknown, { client, actor }: Dependencies): Promise<MasterFormState> {
  if (!isActiveAdmin(actor)) return denied;
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return { error: "ID kelas tidak valid. Muat ulang halaman." };
  try {
    const { data, error } = await client.from("classes").delete().eq("id", parsedId.data)
      .select("id").maybeSingle();
    if (error) return classError(error);
    if (!data) return { error: "Kelas tidak ditemukan atau sudah dihapus. Muat ulang halaman." };
    return { success: "Kelas berhasil dihapus." };
  } catch {
    return unavailable;
  }
}

export async function setInputSession(input: unknown, { client, actor }: Dependencies): Promise<MasterFormState> {
  if (!isActiveAdmin(actor)) return denied;
  const parsed = inputSessionSchema.safeParse(input);
  if (!parsed.success) return { error: "Status sesi tidak valid. Muat ulang halaman." };
  try {
    // Explicit desired value makes repeated submissions safe: opening twice stays open.
    const { data, error } = await client.from("system_settings").update(parsed.data).eq("id", 1)
      .select("id, is_input_session_active").maybeSingle();
    if (error) return { error: "Status sesi belum berhasil disimpan. Silakan coba lagi." };
    if (!data) return { error: "Pengaturan sistem tidak ditemukan. Jalankan seed database terlebih dahulu." };
    if (data.is_input_session_active !== parsed.data.is_input_session_active) {
      return { error: "Status sesi belum sesuai. Muat ulang untuk melihat pengaturan terbaru." };
    }
    return { success: data.is_input_session_active ? "Sesi input Guru berhasil dibuka." : "Sesi input Guru berhasil ditutup." };
  } catch {
    return unavailable;
  }
}
