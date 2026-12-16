import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { MonitoringRecord } from "@/lib/admin/monitoring-types";
import type { Database } from "@/types/database";
import { certificateModel } from "./model";
import { loadCertificateRecord } from "./record";
import { loadCertificateSettings } from "./settings";
import { certificateRevisionSchema, type CertificateSettings } from "./settings-validation";
import { certificateNumberMiddleSchema, certificateSequenceNumberSchema, formatCertificateNumber } from "./numbering";

type Dependencies = {
  client: SupabaseClient<Database>;
  /** Fresh authenticated Admin profile; callers must not accept it from form data. */
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};

const exportRequestSchema = z.object({
  id: z.uuid(),
  recordRevision: certificateRevisionSchema,
  settingsRevision: certificateRevisionSchema,
  contentRevision: z.string().regex(/^[0-9a-f]{64}$/),
}).strict();

const issuedNumberSchema = z.strictObject({
  sequence_number: certificateSequenceNumberSchema,
  issued_at: certificateRevisionSchema,
  certificate_number_prefix: certificateNumberMiddleSchema,
  sequence_epoch: z.uuid(),
});

export const certificateCounterSchema = z.number().int().min(0).max(2147483647);
const completeRequestSchema = exportRequestSchema.extend({ requestId: z.uuid(), expectedSequence: certificateCounterSchema, sequenceEpoch: z.uuid() });
export type CompleteCertificateRequest = z.infer<typeof completeRequestSchema>;
export type CertificateCommitState = { committed?: true; error?: string; retryable?: boolean };

export type CertificateExportState =
  | { error: string; ready?: never; logoUrl?: never; number?: never; issuedAt?: never }
  | { ready: true; logoUrl: string | null; number: string; issuedAt: string; expectedSequence: number; sequenceEpoch: string; error?: never };

/**
 * A consistency fingerprint, not an authorization signature. Related class edits
 * do not change the record's updated_at, so revisions alone cannot detect them.
 * Compute this server-side from the exact model passed to the preview.
 */
export function certificateContentRevision(record: MonitoringRecord, settings: CertificateSettings): string {
  const content = {
    model: certificateModel(record, settings),
    schoolClass: { id: record.class_id, name: record.school_class?.name, color: record.school_class?.color_code },
    defaultPaper: settings.paper_size,
    defaultColorMode: settings.certificate_color_mode,
    logoPath: settings.school_logo_url,
    numberMiddle: settings.certificate_number_prefix,
  };
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

export async function prepareCertificateExport(input: unknown, { client, actor }: Dependencies): Promise<CertificateExportState> {
  if (actor?.role !== "admin" || actor.is_active !== true || !z.uuid().safeParse(actor.id).success) {
    return { error: "Hanya Admin aktif yang dapat mengunduh sertifikat." };
  }
  const parsed = exportRequestSchema.safeParse(input);
  if (!parsed.success) return { error: "Permintaan sertifikat tidak valid. Muat ulang halaman." };
  try {
    // These are ordinary RLS reads, never the Supabase Admin/service-role client.
    const [record, settings] = await Promise.all([
      loadCertificateRecord(parsed.data.id, { client, actor }),
      loadCertificateSettings({ client, actor }),
    ]);
    if (!record.record) return { error: record.error ?? "Catatan sertifikat tidak tersedia." };
    if (!settings.settings || settings.error || settings.logoError) {
      return { error: settings.error ?? settings.logoError ?? "Pengaturan sertifikat tidak tersedia." };
    }
    if (record.record.updated_at !== parsed.data.recordRevision
      || settings.settings.updated_at !== parsed.data.settingsRevision
      || certificateContentRevision(record.record, settings.settings) !== parsed.data.contentRevision) {
      return { error: "Data atau pengaturan sertifikat telah berubah. Muat ulang preview sebelum mengunduh PDF." };
    }
    // Read a candidate only. The counter is committed AFTER successful PDF rendering.
    const issuance = await client.rpc("prepare_tasmi_certificate_number", {
      p_record_id: record.record.id,
      p_record_updated_at: record.record.updated_at,
      p_settings_updated_at: settings.settings.updated_at,
      p_class_name: record.record.school_class!.name,
      p_class_color: record.record.school_class!.color_code,
    });
    if (issuance.error) {
      if (["40001", "40P01"].includes(issuance.error.code)) {
        return { error: "Data atau pengaturan sertifikat telah berubah. Muat ulang preview sebelum membuat PDF." };
      }
      if (issuance.error.code === "42501") return { error: "Hanya Admin aktif yang dapat menerbitkan nomor sertifikat. Muat ulang dan periksa akses akun." };
      if (["PGRST202", "42883"].includes(issuance.error.code)) return { error: "Penghitung belum tersedia. Jalankan migrasi Fase 8 Fitur Tambahan 1 di Supabase terlebih dahulu." };
      return { error: "Kandidat nomor belum tersedia. Periksa penghitung sertifikat dan coba kembali." };
    }
    const issued = z.array(issuedNumberSchema).length(1).safeParse(issuance.data);
    if (!issued.success || issued.data[0].certificate_number_prefix !== settings.settings.certificate_number_prefix) {
      return { error: "Hasil penomoran belum valid. Muat ulang preview dan periksa migrasi penomoran sertifikat." };
    }
    const allocation = issued.data[0];
    const expectedSequence = Number(allocation.sequence_number) - 1;
    if (!certificateCounterSchema.max(2147483646).safeParse(expectedSequence).success) return { error: "Penghitung telah mencapai batas integer. Periksa pengaturan nomor." };
    const number = formatCertificateNumber(allocation.sequence_number, allocation.certificate_number_prefix, allocation.issued_at);
    // The suffix uses the database clock at this click, converted explicitly to WIB.
    return { ready: true, logoUrl: settings.logoUrl, number, issuedAt: allocation.issued_at, expectedSequence, sequenceEpoch: allocation.sequence_epoch };
  } catch {
    return { error: "Kesiapan sertifikat belum dapat diperiksa. Muat ulang dan coba kembali." };
  }
}

/** A request UUID makes confirmation retries idempotent after a lost HTTP response. */
export async function completeCertificateExport(input: unknown, { client, actor }: Dependencies): Promise<CertificateCommitState> {
  if (actor?.role !== "admin" || actor.is_active !== true || !z.uuid().safeParse(actor.id).success) return { error: "Hanya Admin aktif yang dapat mengonfirmasi PDF." };
  const parsed = completeRequestSchema.safeParse(input);
  if (!parsed.success) return { error: "Konfirmasi PDF tidak valid." };
  try {
    const request = parsed.data;
    const [record, settings] = await Promise.all([loadCertificateRecord(request.id, { client, actor }), loadCertificateSettings({ client, actor })]);
    if (!record.record || !settings.settings || settings.error || settings.logoError) return { error: "Data PDF belum dapat diperiksa. Coba konfirmasi kembali.", retryable: true };
    if (record.record.updated_at !== request.recordRevision || settings.settings.updated_at !== request.settingsRevision
      || certificateContentRevision(record.record, settings.settings) !== request.contentRevision) return { error: "Data sertifikat telah berubah. Muat ulang preview dan buat PDF kembali." };
    const result = await client.rpc("commit_tasmi_certificate_print", {
      p_request_id: request.requestId, p_expected_sequence: request.expectedSequence, p_sequence_epoch: request.sequenceEpoch,
      p_record_id: record.record.id, p_record_updated_at: request.recordRevision, p_settings_updated_at: request.settingsRevision,
      p_class_name: record.record.school_class!.name, p_class_color: record.record.school_class!.color_code,
    });
    if (result.error) {
      if (["40001", "40P01"].includes(result.error.code)) return { error: "Penghitung atau data berubah saat PDF dibuat. Klik Buat PDF kembali untuk memperoleh nomor terbaru." };
      if (["42501", "22023", "22003", "PGRST202", "42883"].includes(result.error.code)) return { error: "Konfirmasi PDF ditolak. Periksa akses Admin, penghitung, dan migrasi terbaru." };
      return { error: "Konfirmasi belum diterima. Klik Buat PDF kembali untuk mengonfirmasi berkas yang sama.", retryable: true };
    }
    if (result.data !== request.expectedSequence + 1) return { error: "Hasil penghitung belum dapat dipastikan. Coba konfirmasi kembali.", retryable: true };
    return { committed: true };
  } catch { return { error: "Konfirmasi belum diterima. Klik Buat PDF kembali untuk mengonfirmasi berkas yang sama.", retryable: true }; }
}
