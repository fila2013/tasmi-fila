import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/types/database";
import type { MonitoringFilters, MonitoringRecord, VerificationFormState } from "./monitoring-types";
import { tasmiInputSchema } from "../tasmi/validation";

type Dependencies = {
  client: SupabaseClient<Database>;
  /** Use the fresh requireRole() profile; never accept an actor from form data. */
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};

export const MONITORING_PAGE_SIZE = 20;
const EXPORT_BATCH_SIZE = 500;
const EXPORT_MAX_ROWS = 10_000;
export const MONITORING_SELECT = "id,student_name,father_name,class_id,tasmi_date,tasmi_time,juz_details,is_mutqin,score_fashohah,score_tajwid,score_kelancaran,score_kompilasi,teacher_id,status,verified_at,verified_by,created_at,updated_at,school_class:classes!tasmi_records_class_id_fkey(name,color_code,is_active),teacher:users_profiles!tasmi_records_teacher_id_fkey(full_name,username,is_active)";

const optionalId = z.union([z.literal(""), z.uuid()]).default("");
const filtersSchema = z.object({
  status: z.enum(["all", "pending", "telah_tertasmi"]).default("all"),
  teacher_id: optionalId,
  class_id: optionalId,
  date: z.union([z.literal(""), tasmiInputSchema.shape.tasmi_date]).optional(),
}).strict();
const timestamp = z.string().max(40).pipe(z.iso.datetime({ offset: true }));
const verificationSchema = z.object({ id: z.uuid(), expected_updated_at: timestamp }).strict();
const denied = "Anda tidak memiliki akses ke monitoring Tasmi’.";
const unavailable = "Data Tasmi’ belum dapat dimuat. Silakan coba lagi.";
const changedExport = "Data berubah saat ekspor atau belum termuat lengkap. Muat ulang dan coba ekspor kembali.";

function isActiveAdmin(actor: Dependencies["actor"]): actor is { id: string; role: "admin"; is_active: true } {
  return actor?.role === "admin" && actor.is_active === true && z.uuid().safeParse(actor.id).success;
}

export function parseMonitoringFilters(input: unknown): { success: true; filters: MonitoringFilters } | { success: false; error: string } {
  const parsed = filtersSchema.safeParse(input === undefined ? {} : input);
  return parsed.success
    ? { success: true, filters: parsed.data }
    : { success: false, error: "Filter monitoring tidak valid. Pilih ulang tanggal, status, Guru, dan kelas." };
}

export function parseMonitoringPage(value: unknown): number {
  if (typeof value === "number") return Number.isSafeInteger(value) && value > 0 ? Math.min(value, 100_000) : 1;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) ? Math.min(page, 100_000) : 1;
}

function monitoringQuery(client: Dependencies["client"], filters: MonitoringFilters) {
  let query = client.from("tasmi_records").select(MONITORING_SELECT, { count: "exact" });
  if (filters.status !== "all") query = query.eq("status", filters.status);
  if (filters.teacher_id) query = query.eq("teacher_id", filters.teacher_id);
  if (filters.class_id) query = query.eq("class_id", filters.class_id);
  if (filters.date) query = query.eq("tasmi_date", filters.date);
  // These joins intentionally retain inactive teachers/classes so historical data stays visible.
  return query.order("tasmi_date", { ascending: false })
    .order("tasmi_time", { ascending: true }).order("id", { ascending: true });
}

function validCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export async function listMonitoringRecords(input: unknown, pageInput: unknown, { client, actor }: Dependencies): Promise<{
  records: MonitoringRecord[]; total: number; page: number; error?: string;
}> {
  const page = parseMonitoringPage(pageInput);
  const empty = { records: [] as MonitoringRecord[], total: 0, page };
  if (!isActiveAdmin(actor)) return { ...empty, error: denied };
  const parsed = parseMonitoringFilters(input);
  if (!parsed.success) return { ...empty, error: parsed.error };
  try {
    const start = (page - 1) * MONITORING_PAGE_SIZE;
    const { data, error, count } = await monitoringQuery(client, parsed.filters).range(start, start + MONITORING_PAGE_SIZE - 1);
    if (error || !Array.isArray(data) || !validCount(count)) return { ...empty, error: unavailable };
    const expected = Math.max(0, Math.min(MONITORING_PAGE_SIZE, count - start));
    if (data.length !== expected) return { ...empty, error: unavailable };
    return { records: data, total: count, page };
  } catch {
    return { ...empty, error: unavailable };
  }
}

export async function loadMonitoringExport(input: unknown, { client, actor }: Dependencies): Promise<{ records: MonitoringRecord[]; error?: string }> {
  const empty = { records: [] as MonitoringRecord[] };
  if (!isActiveAdmin(actor)) return { ...empty, error: denied };
  const parsed = parseMonitoringFilters(input);
  if (!parsed.success) return { ...empty, error: parsed.error };
  try {
    const records: MonitoringRecord[] = [];
    const seen = new Set<string>();
    let total: number | undefined;
    do {
      const start = records.length;
      const { data, error, count } = await monitoringQuery(client, parsed.filters).range(start, start + EXPORT_BATCH_SIZE - 1);
      if (error || !Array.isArray(data) || !validCount(count)) return { ...empty, error: unavailable };
      if (count > EXPORT_MAX_ROWS) {
        return { ...empty, error: "Ekspor maksimal 10.000 catatan. Persempit filter status, Guru, atau kelas terlebih dahulu." };
      }
      if (total === undefined) total = count;
      if (count !== total || data.length !== Math.max(0, Math.min(EXPORT_BATCH_SIZE, total - start))) {
        return { ...empty, error: changedExport };
      }
      for (const record of data) {
        if (!z.uuid().safeParse(record.id).success || seen.has(record.id)) return { ...empty, error: changedExport };
        seen.add(record.id);
        records.push(record);
      }
    } while (records.length < total);

    // PostgREST ranges are separate requests: fail closed if the count changes while downloading.
    // A simultaneous edit that keeps the row count identical is not a database snapshot.
    const { data, error, count } = await monitoringQuery(client, parsed.filters).range(0, 0);
    if (error || !Array.isArray(data) || !validCount(count)) return { ...empty, error: unavailable };
    if (count !== total || data.length !== Math.min(total, 1)) return { ...empty, error: changedExport };
    return { records };
  } catch {
    return { ...empty, error: unavailable };
  }
}

export async function verifyTasmiRecord(input: unknown, { client, actor }: Dependencies): Promise<VerificationFormState> {
  if (!isActiveAdmin(actor)) return { error: denied };
  const parsed = verificationSchema.safeParse(input);
  if (!parsed.success) return { error: "Data verifikasi tidak valid. Muat ulang halaman dan coba lagi." };
  try {
    const { data, error } = await client.from("tasmi_records").update({ status: "telah_tertasmi" })
      .eq("id", parsed.data.id).eq("status", "pending")
      // Keep the database's original fractional seconds: Date.toISOString() would lose microseconds.
      .eq("updated_at", parsed.data.expected_updated_at)
      .select("id,status,verified_at,verified_by").maybeSingle();
    if (error) return { error: "Verifikasi belum berhasil disimpan. Muat ulang halaman dan coba lagi." };
    if (!data) return { error: "Catatan sudah berubah, sudah diverifikasi, atau tidak dapat diakses. Muat ulang halaman." };
    if (data.id.toLowerCase() !== parsed.data.id.toLowerCase() || data.status !== "telah_tertasmi"
      || data.verified_by?.toLowerCase() !== actor.id.toLowerCase() || !timestamp.safeParse(data.verified_at).success) {
      return { error: "Hasil verifikasi belum dapat dipastikan. Muat ulang untuk melihat status terbaru." };
    }
    return { success: "Catatan berhasil diverifikasi menjadi Telah Tertasmi’." };
  } catch {
    return { error: "Layanan belum dapat dihubungi. Muat ulang untuk memeriksa status verifikasi." };
  }
}
