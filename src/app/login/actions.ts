"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolveLoginEmail } from "@/lib/auth/resolve-email";
import { authenticateWithPassword } from "@/lib/auth/sign-in";
import { getDashboardPath } from "@/lib/auth/access";
import type { LoginState, LogoutState } from "@/lib/auth/validation";

export async function signIn(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const client = await createClient();
  const result = await authenticateWithPassword(
    { identifier: formData.get("identifier"), password: formData.get("password") },
    { client, resolveEmail: resolveLoginEmail },
  );
  if (!result.ok) return result.state;

  revalidatePath("/", "layout");
  // The destination is derived only from the database role, never form input.
  redirect(getDashboardPath(result.role));
}

export async function signOut(): Promise<LogoutState> {
  try {
    const client = await createClient();
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) return { error: "Belum berhasil keluar. Silakan coba lagi." };
  } catch {
    return { error: "Layanan belum dapat dihubungi. Silakan coba lagi." };
  }
  revalidatePath("/", "layout");
  redirect("/login?notice=signed_out");
}
