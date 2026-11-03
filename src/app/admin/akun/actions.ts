"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { changeOwnPassword } from "@/lib/admin/account";
import type { AccountFormState } from "@/lib/admin/account-validation";

export async function changePasswordAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  const result = await changeOwnPassword({
    current_password: formData.get("current_password"),
    new_password: formData.get("new_password"),
    confirm_password: formData.get("confirm_password"),
  }, { client, actor: profile });
  if (result.success) revalidatePath("/admin/akun");
  return result;
}
