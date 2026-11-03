"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createClass, updateClass, deleteClass } from "@/lib/admin/master-data";
import { readBoolean, type MasterFormState } from "@/lib/admin/master-validation";

function classInput(formData: FormData) {
  return {
    name: formData.get("name"),
    color_code: formData.get("color_code"),
    is_active: readBoolean(formData.get("is_active")),
  };
}

function refreshClasses(result: MasterFormState) {
  if (result.success) {
    revalidatePath("/admin/kelas");
    revalidatePath("/admin");
  }
  return result;
}

export async function createClassAction(_previous: MasterFormState, formData: FormData): Promise<MasterFormState> {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  return refreshClasses(await createClass(classInput(formData), { client, actor: profile }));
}

export async function updateClassAction(_previous: MasterFormState, formData: FormData): Promise<MasterFormState> {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  return refreshClasses(await updateClass(formData.get("id"), classInput(formData), { client, actor: profile }));
}

export async function deleteClassAction(_previous: MasterFormState, formData: FormData): Promise<MasterFormState> {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  return refreshClasses(await deleteClass(formData.get("id"), { client, actor: profile }));
}
