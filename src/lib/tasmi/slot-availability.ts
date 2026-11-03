import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/types/database";
import { tasmiInputSchema } from "./validation";

export const SLOT_FETCH_BATCH_SIZE = 500;
export const SLOT_FETCH_MAX_ROWS = 10_000;
const dateSchema = tasmiInputSchema.shape.tasmi_date;
const slotRowSchema = z.object({
  id: z.uuid(),
  tasmi_date: dateSchema,
  // Historical records need not be aligned to five minutes. Keep seconds intact.
  tasmi_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/),
});
type Dependencies = {
  client: SupabaseClient<Database>;
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};
export type SlotAvailability = { date: string; times: string[]; error?: string };

/** The caller gets only times, never the students or other teachers' metadata. */
export async function loadSlotAvailability(dateInput: unknown, { client, actor }: Dependencies): Promise<SlotAvailability> {
  const parsedDate = dateSchema.safeParse(dateInput);
  const empty = { date: parsedDate.success ? parsedDate.data : "", times: [] as string[] };
  if (actor?.role !== "guru" || actor.is_active !== true || !z.uuid().safeParse(actor.id).success) {
    return { ...empty, error: "Hanya Guru aktif yang dapat memeriksa ketersediaan jadwal." };
  }
  if (!parsedDate.success) return { ...empty, error: "Pilih tanggal Tasmi’ yang valid sebelum memeriksa jadwal." };
  const date = parsedDate.data;
  const unavailable = "Jadwal untuk tanggal ini belum dapat diperiksa. Muat ulang dan coba lagi; hubungi Admin bila masalah berlanjut.";
  const changed = "Jadwal berubah saat diperiksa. Muat ulang ketersediaan tanggal ini sebelum mengirim data.";
  try {
    const times: string[] = [];
    const seen = new Set<string>();
    let expectedTotal: number | undefined;
    do {
      const start = times.length;
      const { data, count, error } = await client.rpc("get_global_tasmi_schedule", { p_date: date }, { count: "exact" })
        .select("id, tasmi_date, tasmi_time")
        .order("tasmi_date", { ascending: true }).order("tasmi_time", { ascending: true })
        .order("id", { ascending: true }).range(start, start + SLOT_FETCH_BATCH_SIZE - 1);
      if (error || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) return { ...empty, error: unavailable };
      if (count > SLOT_FETCH_MAX_ROWS) {
        return { ...empty, error: "Jadwal tanggal ini melebihi batas pemeriksaan 10.000 catatan. Hubungi Admin sebelum menambahkan jadwal." };
      }
      if (expectedTotal === undefined) expectedTotal = count;
      if (count !== expectedTotal) return { ...empty, error: changed };
      const parsedRows = z.array(slotRowSchema).safeParse(data);
      if (!parsedRows.success || parsedRows.data.length !== Math.max(0, Math.min(SLOT_FETCH_BATCH_SIZE, expectedTotal - start))) {
        return { ...empty, error: unavailable };
      }
      for (const row of parsedRows.data) {
        if (row.tasmi_date !== date || seen.has(row.id)) return { ...empty, error: changed };
        seen.add(row.id);
        times.push(row.tasmi_time);
      }
    } while (times.length < expectedTotal);
    return { date, times };
  } catch { return { ...empty, error: unavailable }; }
}
