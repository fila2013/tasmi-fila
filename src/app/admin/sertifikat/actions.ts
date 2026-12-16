"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { saveCertificateSettings } from "@/lib/certificates/settings";
import { prepareCertificateExport as prepareExport, completeCertificateExport as completeExport, type CertificateCommitState } from "@/lib/certificates/export";
import { resetCertificateCounter, type CounterResetState } from "@/lib/certificates/counter";
import type { CertificateExportState } from "@/lib/certificates/export";
import type { CertificateSettingsState } from "@/lib/certificates/settings-validation";

export async function saveCertificateSettingsAction(_previous: CertificateSettingsState, form: FormData): Promise<CertificateSettingsState> {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  const input = Object.fromEntries(["school_name", "school_tagline", "certificate_number_prefix", "headmaster_name", "headmaster_nik", "quran_coordinator_name", "quran_coordinator_nik", "certificate_city", "paper_size", "expected_updated_at"].map((key) => [key, form.get(key)]));
  const result = await saveCertificateSettings({
    ...input,
    certificate_color_mode: form.get("certificate_color_mode") ?? undefined,
    remove_logo: form.get("remove_logo") === "on",
  }, form.get("logo"), { client, actor: profile });
  if (result.success) {
    revalidatePath("/admin/sertifikat", "layout");
    revalidatePath("/admin/pengaturan");
  }
  return result;
}

export async function prepareCertificateExport(input: unknown): Promise<CertificateExportState> {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  return prepareExport(input, { client, actor: profile });
}

export async function completeCertificateExport(input: unknown): Promise<CertificateCommitState> {
  const { profile } = await requireRole("admin");
  return completeExport(input, { client: await createClient(), actor: profile });
}

export async function resetCertificateCounterAction(input: unknown): Promise<CounterResetState> {
  const { profile } = await requireRole("admin");
  const result = await resetCertificateCounter(input, { client: await createClient(), actor: profile });
  if (result.success) revalidatePath("/admin/sertifikat/pengaturan");
  return result;
}
