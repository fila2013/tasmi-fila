"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createTeacher, updateTeacher, resetTeacherPassword, deleteTeacher } from "@/lib/admin/users";
import type { UserFormState } from "@/lib/admin/user-validation";

async function dependencies() {
  const { profile } = await requireRole("admin");
  return { client: createAdminClient(), actor: { id: profile.id, role: profile.role, is_active: profile.is_active } };
}

function refresh() {
  revalidatePath("/admin/pengguna");
  revalidatePath("/admin");
}

export async function createTeacherAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const context = await dependencies();
  const state = await createTeacher({ full_name: formData.get("full_name"), username: formData.get("username"), password: formData.get("password") }, context);
  refresh();
  return state;
}

export async function updateTeacherAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const context = await dependencies();
  const active = formData.get("is_active");
  const state = await updateTeacher({
    id: formData.get("id"), full_name: formData.get("full_name"), username: formData.get("username"),
    is_active: active === "true" ? true : active === "false" ? false : undefined,
  }, context);
  refresh();
  return state;
}

export async function resetTeacherPasswordAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const context = await dependencies();
  const state = await resetTeacherPassword({ id: formData.get("id"), password: formData.get("password") }, context);
  return state;
}

export async function deleteTeacherAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const context = await dependencies();
  const state = await deleteTeacher({ id: formData.get("id"), confirm_username: formData.get("confirm_username") }, context);
  refresh();
  return state;
}
