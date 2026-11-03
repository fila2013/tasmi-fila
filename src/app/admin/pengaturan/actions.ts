"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { setInputSession } from "@/lib/admin/master-data";
import { readBoolean, type MasterFormState } from "@/lib/admin/master-validation";
import { truncateTasmiRecords } from "@/lib/admin/schedule-management";
import { revalidateTasmiViews } from "@/lib/admin/revalidate-tasmi";

export async function truncateTasmiAction(_previous: MasterFormState, formData: FormData) {
  const { profile } = await requireRole("admin");
  const result = await truncateTasmiRecords({ confirmation: formData.get("confirmation") }, { client: await createClient(), actor: profile });
  if (result.success) revalidateTasmiViews();
  return result;
}

export async function setInputSessionAction(_previous: MasterFormState, formData: FormData): Promise<MasterFormState> {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  const result = await setInputSession({
    is_input_session_active: readBoolean(formData.get("is_input_session_active")),
  }, { client, actor: profile });
  if (result.success) {
    revalidatePath("/admin/pengaturan");
    revalidatePath("/admin");
    revalidatePath("/guru");
  }
  return result;
}
