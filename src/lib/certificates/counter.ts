import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/types/database";

const resetSchema = z.strictObject({ expectedSequence: z.number().int().min(0).max(2147483647), sequenceEpoch: z.uuid(), confirmation: z.literal("RESET NOMOR") });
export type CounterResetState = { error?: string; success?: string };
export async function resetCertificateCounter(input: unknown, { client, actor }: {
  client: SupabaseClient<Database>; actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
}): Promise<CounterResetState> {
  if (actor?.role !== "admin" || actor.is_active !== true || !z.uuid().safeParse(actor.id).success) return { error: "Hanya Admin aktif yang dapat mereset nomor." };
  const parsed = resetSchema.safeParse(input);
  if (!parsed.success) return { error: "Ketik RESET NOMOR persis untuk mengonfirmasi reset." };
  try {
    const { data, error } = await client.rpc("reset_tasmi_certificate_sequence", {
      p_expected_sequence: parsed.data.expectedSequence, p_sequence_epoch: parsed.data.sequenceEpoch, p_confirmation: parsed.data.confirmation,
    });
    if (error?.code === "40001") return { error: "Penghitung sudah berubah. Tutup dialog dan muat ulang pengaturan sebelum reset." };
    if (error || data !== 0) return { error: "Reset belum dapat dipastikan. Muat ulang pengaturan untuk memeriksa hasil sebelum mencoba kembali." };
    return { success: "Nomor berhasil direset ke 0. PDF berikutnya dimulai dari 1." };
  } catch { return { error: "Reset belum dapat dipastikan. Muat ulang pengaturan untuk memeriksa hasil." }; }
}
