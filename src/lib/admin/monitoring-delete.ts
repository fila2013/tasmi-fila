import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/types/database";
import { tasmiInputSchema } from "@/lib/tasmi/validation";

type Dependencies = {
  client: SupabaseClient<Database>;
  /** Supplied by requireRole("admin"), never from submitted form data. */
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};
export type MonitoringDeleteState = { success?: string; error?: string; deletedCount?: number };
const dateSchema = tasmiInputSchema.shape.tasmi_date;
const singleSchema = z.strictObject({
  id: z.uuid(),
  expected_updated_at: z.string().max(40).pipe(z.iso.datetime({ offset: true })),
});
const dateDeleteSchema = z.strictObject({ date: dateSchema, confirmation: z.string() })
  .refine((input) => input.confirmation === input.date, "Ketik ulang tanggal yang sama persis (YYYY-MM-DD).");
const denied = "Hanya Admin aktif yang dapat menghapus data Tasmi’.";
const uncertain = "Hasil penghapusan belum dapat dipastikan. Muat ulang monitoring untuk memeriksa data sebelum mencoba kembali.";

function isAdmin(actor: Dependencies["actor"]) {
  return actor?.role === "admin" && actor.is_active === true && z.uuid().safeParse(actor.id).success;
}

export async function deleteMonitoringRecord(input: unknown, { client, actor }: Dependencies): Promise<MonitoringDeleteState> {
  if (!isAdmin(actor)) return { error: denied };
  const parsed = singleSchema.safeParse(input);
  if (!parsed.success) return { error: "Data penghapusan tidak valid. Muat ulang monitoring dan coba lagi." };
  try {
    const { data, error } = await client.from("tasmi_records").delete()
      .eq("id", parsed.data.id)
      // Preserve the original database precision; do not reformat via Date.
      .eq("updated_at", parsed.data.expected_updated_at).select("id").maybeSingle();
    if (error) return { error: error.code === "42501" ? denied : uncertain };
    if (!data) return { error: "Catatan sudah berubah, sudah dihapus, atau tidak dapat diakses. Muat ulang monitoring sebelum menghapus." };
    if (data.id.toLowerCase() !== parsed.data.id.toLowerCase()) return { error: uncertain };
    return { success: "Data Tasmi’ berhasil dihapus.", deletedCount: 1 };
  } catch { return { error: uncertain }; }
}

export async function deleteMonitoringDate(input: unknown, { client, actor }: Dependencies): Promise<MonitoringDeleteState> {
  if (!isAdmin(actor)) return { error: denied };
  const parsed = dateDeleteSchema.safeParse(input);
  if (!parsed.success) return { error: "Pilih tanggal yang valid dan ketik ulang tanggal tersebut dengan format YYYY-MM-DD." };
  try {
    // One statement in PostgreSQL; no pagination loop or browser-supplied status/teacher/class filters.
    const { data, error } = await client.rpc("delete_tasmi_records_for_date", {
      p_date: parsed.data.date, p_confirmation: parsed.data.confirmation,
    });
    if (error) return { error: error.code === "42501" ? denied : uncertain };
    if (typeof data !== "number" || !Number.isSafeInteger(data) || data < 0) return { error: uncertain };
    return {
      success: data === 0 ? "Tidak ada data Tasmi’ pada tanggal tersebut yang perlu dihapus."
        : `${data.toLocaleString("id-ID")} data Tasmi’ pada ${parsed.data.date} berhasil dihapus.`,
      deletedCount: data,
    };
  } catch { return { error: uncertain }; }
}
