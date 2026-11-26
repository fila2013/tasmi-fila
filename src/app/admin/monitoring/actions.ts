"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { verifyTasmiRecord } from "@/lib/admin/monitoring";
import type { VerificationFormState } from "@/lib/admin/monitoring-types";
import { deleteMonitoringDate, deleteMonitoringRecord } from "@/lib/admin/monitoring-delete";
import { listSwapCandidates, swapTasmiSchedules } from "@/lib/admin/schedule-management";
import { revalidateTasmiViews } from "@/lib/admin/revalidate-tasmi";
import { updateMonitoringNames, type MonitoringNamesState } from "@/lib/admin/monitoring-names";

export async function updateNamesAction(_previous: MonitoringNamesState, formData: FormData): Promise<MonitoringNamesState> {
  const { profile } = await requireRole("admin");
  const result = await updateMonitoringNames({
    id: formData.get("id"), expected_updated_at: formData.get("expected_updated_at"),
    student_name: formData.get("student_name"), father_name: formData.get("father_name"),
  }, { client: await createClient(), actor: profile });
  if (result.success) revalidateTasmiViews();
  return result;
}

function refreshAfterDelete() {
  revalidateTasmiViews();
}

export async function loadSwapCandidatesAction(input: unknown) {
  const { profile } = await requireRole("admin");
  return listSwapCandidates(input, { client: await createClient(), actor: profile });
}

export async function swapSchedulesAction(_previous: VerificationFormState, formData: FormData) {
  const { profile } = await requireRole("admin");
  const result = await swapTasmiSchedules({
    first_id: formData.get("first_id"), second_id: formData.get("second_id"),
    first_updated_at: formData.get("first_updated_at"), second_updated_at: formData.get("second_updated_at"),
  }, { client: await createClient(), actor: profile });
  if (result.success) revalidateTasmiViews();
  return result;
}

export async function deleteRecordAction(_previous: VerificationFormState, formData: FormData) {
  const { profile } = await requireRole("admin");
  const result = await deleteMonitoringRecord({ id: formData.get("id"), expected_updated_at: formData.get("expected_updated_at") }, { client: await createClient(), actor: profile });
  if (result.success) refreshAfterDelete();
  return result;
}

export async function deleteDateAction(_previous: VerificationFormState, formData: FormData) {
  const { profile } = await requireRole("admin");
  const result = await deleteMonitoringDate({ date: formData.get("date"), confirmation: formData.get("confirmation") }, { client: await createClient(), actor: profile });
  if (result.success) refreshAfterDelete();
  return result;
}

export async function verifyRecordAction(_previous: VerificationFormState, formData: FormData): Promise<VerificationFormState> {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  const result = await verifyTasmiRecord({ id: formData.get("id"), expected_updated_at: formData.get("expected_updated_at") }, { client, actor: profile });
  if (result.success) {
    revalidatePath("/admin/monitoring");
    revalidatePath("/admin");
    revalidatePath("/guru");
  }
  return result;
}
