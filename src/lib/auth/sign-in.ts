import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getActiveRole } from "./access";
import { loginSchema, type LoginState } from "./validation";

const invalidCredentials = "Email/username atau kata sandi tidak sesuai.";

export async function authenticateWithPassword(
  input: { identifier: unknown; password: unknown },
  dependencies: {
    client: SupabaseClient<Database>;
    resolveEmail: (identifier: string) => Promise<string | null>;
  },
) {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      state: { error: "Periksa kembali isian Anda.", fieldErrors: parsed.error.flatten().fieldErrors } satisfies LoginState,
    };
  }

  const { client, resolveEmail } = dependencies;
  let authenticated = false;
  let accepted = false;
  try {
    const email = await resolveEmail(parsed.data.identifier);
    // Unknown usernames still go through Auth with a non-deliverable address.
    // This preserves Auth's login rate limiting and a generic failure response.
    const { data, error } = await client.auth.signInWithPassword({
      email: email ?? "unknown-account@tasmi-fila.invalid",
      password: parsed.data.password,
    });
    authenticated = !error && Boolean(data.user);
    if (error || !data.user || !email) {
      return { ok: false as const, state: { error: invalidCredentials } };
    }

    const { data: profile, error: profileError } = await client
      .from("users_profiles").select("role, is_active").eq("id", data.user.id).maybeSingle();
    const role = getActiveRole(profile);

    if (profileError || !role) {
      return {
        ok: false as const,
        state: { error: "Akun belum memiliki akses aktif. Hubungi administrator sekolah." },
      };
    }

    accepted = true;
    return { ok: true as const, role };
  } catch {
    return { ok: false as const, state: { error: "Layanan masuk belum dapat dihubungi. Silakan coba lagi." } };
  } finally {
    if (authenticated && !accepted) {
      try {
        await client.auth.signOut({ scope: "local" });
      } catch {
        // Profile/role checks in the proxy and server remain fail-closed even
        // if Auth is temporarily unreachable while discarding this session.
      }
    }
  }
}
