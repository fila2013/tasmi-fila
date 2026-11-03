import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { MONITORING_SELECT } from "@/lib/admin/monitoring";
import type { MonitoringRecord } from "@/lib/admin/monitoring-types";
import { tasmiInputSchema } from "@/lib/tasmi/validation";
import type { Database } from "@/types/database";
import { certificateColor } from "./presentation";

type Dependencies = {
  /** Ordinary SSR client: the current Admin's RLS applies to every read. */
  client: SupabaseClient<Database>;
  /** Fresh requireRole("admin") profile, never a submitted actor. */
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};

type CertificateResult = {
  record: MonitoringRecord | null;
  error?: string;
  reason?: "denied" | "invalid" | "unavailable" | "not_found" | "not_verified" | "invalid_data";
};

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });

function validRecord(record: MonitoringRecord, requestedId: string): boolean {
  if (!uuid.safeParse(record.id).success || record.id.toLowerCase() !== requestedId.toLowerCase()
    || !uuid.safeParse(record.teacher_id).success || !uuid.safeParse(record.verified_by).success
    || !timestamp.safeParse(record.verified_at).success || !timestamp.safeParse(record.updated_at).success
    || !record.school_class || !record.school_class.name?.trim()) return false;
  const parsed = tasmiInputSchema.safeParse({
    student_name: record.student_name, class_id: record.class_id, tasmi_date: record.tasmi_date,
    // Postgres time includes seconds whereas the form is minute precision.
    tasmi_time: typeof record.tasmi_time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/.test(record.tasmi_time)
      ? record.tasmi_time.slice(0, 5) : record.tasmi_time,
    juz_details: record.juz_details, is_mutqin: record.is_mutqin,
    score_fashohah: record.score_fashohah, score_tajwid: record.score_tajwid,
    score_kelancaran: record.score_kelancaran, score_kompilasi: record.score_kompilasi,
  });
  if (!parsed.success) return false;
  try { certificateColor({ ...record, is_mutqin: false }); } catch { return false; }
  return true;
}

export async function loadCertificateRecord(input: unknown, { client, actor }: Dependencies): Promise<CertificateResult> {
  if (actor?.role !== "admin" || actor.is_active !== true || !uuid.safeParse(actor.id).success) {
    return { record: null, reason: "denied", error: "Hanya Admin aktif yang dapat mencetak sertifikat." };
  }
  const id = uuid.safeParse(input);
  if (!id.success) return { record: null, reason: "invalid", error: "ID sertifikat tidak valid." };
  try {
    const { data, error } = await client.from("tasmi_records").select(MONITORING_SELECT)
      .eq("id", id.data).eq("status", "telah_tertasmi").maybeSingle();
    if (error) return { record: null, reason: "unavailable", error: "Data sertifikat belum dapat dimuat. Silakan coba lagi." };
    if (!data) return { record: null, reason: "not_found", error: "Catatan tidak tersedia atau belum berstatus Telah Tertasmi." };
    if (data.status !== "telah_tertasmi") return { record: null, reason: "not_verified", error: "Sertifikat hanya tersedia setelah data diverifikasi Admin." };
    if (!validRecord(data, id.data)) return { record: null, reason: "invalid_data", error: "Data sertifikat belum lengkap atau tidak valid. Periksa data melalui monitoring." };
    // Historical inactive teachers and classes remain printable; do not add an is_active join filter.
    return { record: data };
  } catch {
    return { record: null, reason: "unavailable", error: "Layanan sertifikat belum dapat dihubungi. Silakan coba lagi." };
  }
}
