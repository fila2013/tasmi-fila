import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/types/database";
import type { TasmiFormState } from "./validation";
import { createTasmiBookingSchema, SLOT_CONFLICT_MESSAGE } from "./slots";
import { loadSlotAvailability } from "./slot-availability";

type Dependencies = {
  /** Regular SSR client: its user's RLS remains authoritative at INSERT time. */
  client: SupabaseClient<Database>;
  /** Supplied by requireRole("guru"), never from submitted data or user_metadata. */
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};

const actorIdSchema = z.string().uuid();
const denied: TasmiFormState = { error: "Hanya Guru aktif yang dapat mengirim data Tasmi’." };
const unavailable: TasmiFormState = { error: "Layanan belum dapat dihubungi. Periksa daftar data sebelum mencoba kembali agar tidak mengirim data ganda." };

function insertError(code?: string): TasmiFormState {
  if (code === "23P01") {
    return { error: SLOT_CONFLICT_MESSAGE, fieldErrors: { tasmi_time: [SLOT_CONFLICT_MESSAGE] } };
  }
  if (code === "40001" || code === "40P01") {
    return { error: "Jadwal sedang diperbarui oleh pengguna lain. Data belum tersimpan. Muat ulang ketersediaan jadwal dan coba kembali." };
  }
  if (code === "42501") {
    return { error: "Data belum tersimpan. Sesi input atau akses akun mungkin telah berubah. Muat ulang halaman untuk memeriksa status terbaru." };
  }
  if (code === "23503" || code === "23001") {
    return { error: "Data kelas atau akun sudah berubah. Muat ulang halaman dan pilih kelas aktif yang tersedia." };
  }
  if (code === "23514" || code === "22007" || code === "22008" || code === "22P02") {
    return { error: "Data belum memenuhi ketentuan Tasmi’. Muat ulang halaman dan periksa kembali semua isian serta kelas aktif." };
  }
  return { error: "Penyimpanan belum dapat dikonfirmasi. Periksa daftar data sebelum mencoba kembali agar tidak mengirim data ganda." };
}

export async function createTasmiRecord(input: unknown, { client, actor }: Dependencies): Promise<TasmiFormState> {
  const actorId = actorIdSchema.safeParse(actor?.id);
  if (actor?.role !== "guru" || actor.is_active !== true || !actorId.success) return denied;
  const parsed = createTasmiBookingSchema([]).safeParse(input);
  if (!parsed.success) {
    return { error: "Periksa kembali isian data Tasmi’.", fieldErrors: parsed.error.flatten().fieldErrors };
  }

  try {
    const settings = await client.from("system_settings").select("is_input_session_active").eq("id", 1).maybeSingle();
    if (settings.error || !settings.data) {
      return { error: "Status sesi input belum dapat diperiksa. Muat ulang halaman dan coba lagi setelah status tersedia." };
    }
    if (settings.data.is_input_session_active !== true) {
      return { error: "Sesi pengisian telah ditutup oleh Admin. Data belum disimpan." };
    }

    const schoolClass = await client.from("classes").select("id, is_active")
      .eq("id", parsed.data.class_id).eq("is_active", true).maybeSingle();
    if (schoolClass.error) return { error: "Daftar kelas belum dapat diperiksa. Muat ulang halaman dan coba lagi." };
    if (!schoolClass.data || schoolClass.data.id !== parsed.data.class_id || schoolClass.data.is_active !== true) {
      return { error: "Kelas tidak tersedia atau sudah dinonaktifkan. Muat ulang halaman dan pilih kelas aktif." };
    }

    // Never trust availability supplied by the browser. Recheck all owners' slots.
    const availability = await loadSlotAvailability(parsed.data.tasmi_date, { client, actor });
    if (availability.error) return { error: availability.error };
    const booking = createTasmiBookingSchema(availability.times).safeParse(parsed.data);
    if (!booking.success) {
      return { error: "Periksa kembali isian data Tasmi’.", fieldErrors: booking.error.flatten().fieldErrors };
    }

    // Keep attribution and verification server-owned. Never spread untrusted input.
    const data = booking.data;
    const { data: record, error } = await client.from("tasmi_records").insert({
      student_name: data.student_name,
      father_name: data.father_name ?? null,
      class_id: data.class_id,
      tasmi_date: data.tasmi_date,
      tasmi_time: data.tasmi_time,
      is_mutqin: data.is_mutqin,
      juz_details: data.juz_details,
      score_fashohah: data.score_fashohah,
      score_tajwid: data.score_tajwid,
      score_kelancaran: data.score_kelancaran,
      score_kompilasi: data.score_kompilasi,
      teacher_id: actorId.data,
      status: "pending",
    }).select("id").maybeSingle();
    if (error) return insertError(error.code);
    if (!record || !actorIdSchema.safeParse(record.id).success) {
      return { error: "Penyimpanan belum dapat dikonfirmasi. Periksa daftar data sebelum mencoba kembali agar tidak mengirim data ganda." };
    }
    return { success: "Data Tasmi’ berhasil dikirim dan menunggu verifikasi Admin.", recordId: record.id };
  } catch {
    return unavailable;
  }
}
