import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/types/database";
import { fatherNameSchema } from "@/lib/tasmi/validation";

export const monitoringNamesSchema = z.strictObject({
  student_name: z.string({ error: "Nama siswa wajib diisi." }).trim()
    .min(2, "Nama siswa minimal 2 karakter.").max(150, "Nama siswa maksimal 150 karakter."),
  father_name: fatherNameSchema.transform((value) => value ?? null),
});
const updateSchema = monitoringNamesSchema.extend({
  id: z.uuid(),
  expected_updated_at: z.string().max(40).pipe(z.iso.datetime({ offset: true })),
});
export type MonitoringNamesState = {
  success?: string;
  error?: string;
  fieldErrors?: { student_name?: string[]; father_name?: string[] };
  reloadRequired?: boolean;
};
type Dependencies = {
  client: SupabaseClient<Database>;
  /** Fresh authenticated profile from requireRole("admin"), never form data. */
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};
const denied = "Hanya Admin aktif yang dapat mengedit nama siswa dan nama ayah.";
const uncertain = "Hasil penyimpanan belum dapat dipastikan. Muat ulang monitoring untuk memeriksa nama sebelum mencoba kembali.";

export async function updateMonitoringNames(input: unknown, { client, actor }: Dependencies): Promise<MonitoringNamesState> {
  if (actor?.role !== "admin" || actor.is_active !== true || !z.uuid().safeParse(actor.id).success) return { error: denied };
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) {
    const errors = z.flattenError(parsed.error).fieldErrors;
    return {
      error: "Periksa isian nama. Jika catatan sudah berubah, tutup dialog dan muat ulang monitoring.",
      fieldErrors: { student_name: errors.student_name, father_name: errors.father_name },
    };
  }
  const { id, expected_updated_at, student_name, father_name } = parsed.data;
  try {
    // Use the user's SSR client so database RLS applies. Explicitly allow only
    // these two columns; never spread submitted fields into the UPDATE payload.
    const { data, error } = await client.from("tasmi_records")
      .update({ student_name, father_name })
      .eq("id", id).eq("updated_at", expected_updated_at)
      .select("id").maybeSingle();
    if (error) return error.code === "42501" ? { error: denied } : { error: uncertain, reloadRequired: true };
    if (!data) return { error: "Catatan sudah berubah, sudah dihapus, atau tidak dapat diakses. Muat ulang monitoring sebelum mengedit nama.", reloadRequired: true };
    if (data.id?.toLowerCase() !== id.toLowerCase()) return { error: uncertain, reloadRequired: true };
    return { success: "Nama siswa dan nama ayah berhasil diperbarui." };
  } catch { return { error: uncertain, reloadRequired: true }; }
}
