import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/types/database";
import { tasmiInputSchema } from "@/lib/tasmi/validation";

type Dependencies = {
  client: SupabaseClient<Database>;
  /** The fresh requireRole("admin") profile, never submitted form values. */
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};
export type ScheduleManagementState = { error?: string; success?: string; affectedCount?: number };
export const SWAP_PAGE_SIZE = 20;
const dateSchema = tasmiInputSchema.shape.tasmi_date;
const timestamp = z.string().max(40).pipe(z.iso.datetime({ offset: true }));
const swapSchema = z.strictObject({
  first_id: z.uuid(), second_id: z.uuid(), first_updated_at: timestamp, second_updated_at: timestamp,
}).refine((input) => input.first_id.toLowerCase() !== input.second_id.toLowerCase(), "Pilih dua catatan berbeda.");
const truncateSchema = z.strictObject({ confirmation: z.literal("HAPUS SEMUA") });
const pageSchema = z.union([
  z.number().int(),
  z.string().regex(/^[1-9]\d*$/).transform(Number),
]).pipe(z.number().int().min(1).max(100_000)).default(1);
const candidatesSchema = z.strictObject({ date: dateSchema, page: pageSchema, exclude_id: z.uuid() });
const candidateSchema = z.object({
  id: z.uuid(), student_name: z.string().min(1).max(150), tasmi_date: dateSchema,
  tasmi_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/),
  updated_at: timestamp, school_class: z.object({ name: z.string().min(1).max(100) }).nullable(),
});
export type SwapCandidate = z.infer<typeof candidateSchema>;
export const SWAP_CANDIDATE_SELECT = "id,student_name,tasmi_date,tasmi_time,updated_at,school_class:classes!tasmi_records_class_id_fkey(name)";
const denied = "Hanya Admin aktif yang dapat mengelola pertukaran jadwal dan penghapusan total.";
const uncertain = "Hasil operasi belum dapat dipastikan. Muat ulang data sebelum mencoba kembali; jangan mengirim ulang otomatis.";

function isAdmin(actor: Dependencies["actor"]) {
  return actor?.role === "admin" && actor.is_active === true && z.uuid().safeParse(actor.id).success;
}

function mutationError(code?: string, operation: "swap" | "truncate" = "swap"): ScheduleManagementState {
  if (code === "42501") return { error: denied };
  if (code === "40001" || code === "40P01") return { error: operation === "swap"
    ? "Data atau jadwal sedang berubah. Muat ulang monitoring, pilih ulang kedua siswa, lalu coba kembali."
    : "Data sedang berubah. Muat ulang Pengaturan dan monitoring untuk memeriksa hasil sebelum mencoba kembali." };
  if (code === "23P01") return { error: "Pertukaran ditolak karena jadwal hasilnya berbenturan dengan sesi Tasmi’ lain (jeda 40 menit). Kedua jadwal tetap utuh." };
  if (code === "22023" || code === "23514" || code === "22P02") return { error: "Pilihan jadwal atau konfirmasi tidak valid. Muat ulang halaman dan periksa kembali." };
  return { error: uncertain };
}

export async function swapTasmiSchedules(input: unknown, { client, actor }: Dependencies): Promise<ScheduleManagementState> {
  if (!isAdmin(actor)) return { error: denied };
  const parsed = swapSchema.safeParse(input);
  if (!parsed.success) return { error: "Pilih dua catatan berbeda dengan revisi jadwal yang valid. Muat ulang monitoring bila perlu." };
  try {
    const value = parsed.data;
    // Original precision is preserved; SQL checks both revisions and swaps in one transaction.
    const { data, error } = await client.rpc("swap_tasmi_schedule", {
      p_first_id: value.first_id, p_second_id: value.second_id,
      p_first_updated_at: value.first_updated_at, p_second_updated_at: value.second_updated_at,
    });
    if (error) return mutationError(error.code);
    if (data !== 2) return { error: uncertain };
    return { success: "Tanggal dan waktu kedua siswa berhasil ditukar.", affectedCount: 2 };
  } catch { return { error: uncertain }; }
}

export async function truncateTasmiRecords(input: unknown, { client, actor }: Dependencies): Promise<ScheduleManagementState> {
  if (!isAdmin(actor)) return { error: denied };
  const parsed = truncateSchema.safeParse(input);
  if (!parsed.success) return { error: "Ketik HAPUS SEMUA persis untuk mengonfirmasi penghapusan seluruh data Tasmi’." };
  try {
    const { data, error } = await client.rpc("truncate_tasmi_records", { p_confirmation: parsed.data.confirmation });
    if (error) return mutationError(error.code, "truncate");
    if (typeof data !== "number" || !Number.isSafeInteger(data) || data < 0) return { error: uncertain };
    return { success: `${data.toLocaleString("id-ID")} catatan Tasmi’ telah dihapus.`, affectedCount: data };
  } catch { return { error: uncertain }; }
}

export async function listSwapCandidates(input: unknown, { client, actor }: Dependencies): Promise<{
  records: SwapCandidate[]; total: number; page: number; error?: string;
}> {
  const parsed = candidatesSchema.safeParse(input);
  const empty = { records: [] as SwapCandidate[], total: 0, page: parsed.success ? parsed.data.page : 1 };
  if (!isAdmin(actor)) return { ...empty, error: denied };
  if (!parsed.success) return { ...empty, error: "Pilih tanggal dan halaman yang valid untuk mencari pasangan jadwal." };
  const unavailable = "Daftar pasangan jadwal belum dapat dimuat. Muat ulang daftar dan coba lagi.";
  try {
    const { date, page, exclude_id } = parsed.data;
    const start = (page - 1) * SWAP_PAGE_SIZE;
    const { data, count, error } = await client.from("tasmi_records").select(SWAP_CANDIDATE_SELECT, { count: "exact" })
      .eq("tasmi_date", date).neq("id", exclude_id)
      .order("tasmi_time", { ascending: true }).order("id", { ascending: true })
      .range(start, start + SWAP_PAGE_SIZE - 1);
    if (error || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) return { ...empty, error: unavailable };
    const rows = z.array(candidateSchema).safeParse(data);
    if (!rows.success || rows.data.length !== Math.max(0, Math.min(SWAP_PAGE_SIZE, count - start))
      || rows.data.some((row) => row.tasmi_date !== date || row.id.toLowerCase() === exclude_id.toLowerCase())
      || new Set(rows.data.map((row) => row.id.toLowerCase())).size !== rows.data.length) return { ...empty, error: unavailable };
    return { records: rows.data, total: count, page };
  } catch { return { ...empty, error: unavailable }; }
}
