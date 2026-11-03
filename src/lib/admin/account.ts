import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { passwordChangeSchema, type AccountFormState } from "./account-validation";

type Dependencies = {
  client: SupabaseClient<Database>;
  /** Derived from requireRole(), never from submitted fields. */
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
};

const unavailable: AccountFormState = { error: "Layanan belum dapat dihubungi. Silakan coba lagi." };
const invalidSession: AccountFormState = { error: "Identitas sesi tidak sesuai. Silakan masuk kembali sebelum mengubah kata sandi." };

async function discardMismatchedSession(client: Dependencies["client"]) {
  try {
    await client.auth.signOut({ scope: "local" });
  } catch {
    // Never allow a cleanup failure to continue to the password update.
  }
}

export async function changeOwnPassword(input: unknown, { client, actor }: Dependencies): Promise<AccountFormState> {
  if (actor?.role !== "admin" || actor.is_active !== true || typeof actor.id !== "string" || !actor.id) {
    return { error: "Anda tidak memiliki akses untuk mengubah kata sandi ini." };
  }
  const parsed = passwordChangeSchema.safeParse(input);
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };

  try {
    const initial = await client.auth.getUser();
    const initialUser = initial.data.user;
    if (initial.error || !initialUser || initialUser.id !== actor.id || !initialUser.email) return invalidSession;

    // The verified Auth email is the only permitted login identity. Submitted IDs/emails are ignored.
    const verified = await client.auth.signInWithPassword({
      email: initialUser.email,
      password: parsed.data.current_password,
    });
    if (verified.error || !verified.data.user) {
      return { fieldErrors: { current_password: ["Kata sandi saat ini tidak sesuai atau belum dapat diverifikasi."] } };
    }
    if (verified.data.user.id !== actor.id || verified.data.user.id !== initialUser.id) {
      await discardMismatchedSession(client);
      return invalidSession;
    }

    // Recheck the current session after reauthentication before touching its password.
    const current = await client.auth.getUser();
    if (current.error || !current.data.user || current.data.user.id !== initialUser.id) {
      await discardMismatchedSession(client);
      return invalidSession;
    }

    const updated = await client.auth.updateUser({ password: parsed.data.new_password });
    if (updated.error) {
      if (updated.error.code === "same_password") {
        return { fieldErrors: { new_password: ["Gunakan kata sandi baru yang berbeda dari kata sandi saat ini."] } };
      }
      return { error: "Kata sandi belum berhasil diperbarui. Periksa ketentuan kata sandi lalu coba lagi." };
    }
    if (!updated.data.user || updated.data.user.id !== initialUser.id) {
      await discardMismatchedSession(client);
      return invalidSession;
    }
    return { success: "Kata sandi Anda berhasil diperbarui." };
  } catch {
    return unavailable;
  }
}
