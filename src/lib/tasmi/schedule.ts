import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/types/database";
import { tasmiInputSchema } from "./validation";
import { jakartaDateTime } from "./presentation";

export const SCHEDULE_PAGE_SIZE = 50;
const dateSchema = tasmiInputSchema.shape.tasmi_date;
const rowSchema = z.object({
  id: z.uuid(), tasmi_date: dateSchema,
  tasmi_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/),
  student_name: z.string().min(1).max(150), father_name: z.string().trim().max(150).nullable().optional(), class_name: z.string().min(1).max(100),
  class_color: z.string().regex(/^#[0-9a-fA-F]{6}$/), teacher_name: z.string().min(1).max(150),
});
export type ScheduleRecord = z.infer<typeof rowSchema>;
type Dependencies = {
  client: SupabaseClient<Database>;
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};

export function parseScheduleDate(input: unknown, now = new Date()) {
  return dateSchema.safeParse(input === undefined ? jakartaDateTime(now).date : input);
}

export function parseSchedulePage(input: unknown): number {
  if (typeof input !== "string" || !/^[1-9]\d*$/.test(input)) return 1;
  const page = Number(input);
  return Number.isSafeInteger(page) ? Math.min(page, 100_000) : 1;
}

export function scheduleHref(date: string, page = 1) {
  const params = new URLSearchParams({ date });
  if (page > 1) params.set("page", String(page));
  return `/guru/jadwal?${params}`;
}

export function shiftScheduleDate(date: string, days: -1 | 1): string | null {
  if (!dateSchema.safeParse(date).success) return null;
  const shifted = new Date(`${date}T12:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  const result = shifted.toISOString().slice(0, 10);
  return dateSchema.safeParse(result).success ? result : null;
}

export function scheduleDateLabel(date: string) {
  return new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "full" })
    .format(new Date(`${date}T12:00:00Z`));
}

export async function listGlobalSchedule(dateInput: unknown, pageInput: unknown, { client, actor }: Dependencies): Promise<{
  records: ScheduleRecord[]; total: number; page: number; error?: string;
}> {
  const page = parseSchedulePage(pageInput);
  const empty = { records: [] as ScheduleRecord[], total: 0, page };
  if (actor?.role !== "guru" || actor.is_active !== true || !z.uuid().safeParse(actor.id).success) {
    return { ...empty, error: "Hanya Guru aktif yang dapat melihat jadwal global." };
  }
  // Invalid filters must never fall back to querying every date.
  const date = dateSchema.safeParse(dateInput);
  if (!date.success) return { ...empty, error: "Pilih tanggal Masehi yang valid (YYYY-MM-DD)." };
  const unavailable = "Jadwal belum dapat dimuat. Muat ulang halaman; bila tetap gagal, hubungi Admin untuk memeriksa migrasi jadwal.";
  try {
    const start = (page - 1) * SCHEDULE_PAGE_SIZE;
    // Uses the signed-in Guru's SSR client. The RPC checks active role again in PostgreSQL.
    const { data, count, error } = await client.rpc("get_global_tasmi_schedule", { p_date: date.data }, { count: "exact" })
      .order("tasmi_date", { ascending: true }).order("tasmi_time", { ascending: true })
      .order("id", { ascending: true }).range(start, start + SCHEDULE_PAGE_SIZE - 1);
    if (error || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) return { ...empty, error: unavailable };
    const parsed = z.array(rowSchema).safeParse(data);
    if (!parsed.success || parsed.data.length !== Math.max(0, Math.min(SCHEDULE_PAGE_SIZE, count - start))
      || parsed.data.some((row) => row.tasmi_date !== date.data)
      || new Set(parsed.data.map((row) => row.id)).size !== parsed.data.length) return { ...empty, error: unavailable };
    return { records: parsed.data, total: count, page };
  } catch { return { ...empty, error: unavailable }; }
}
