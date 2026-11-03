import "server-only";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

// Narrow privileged lookup for username login. Never return emails/profile data
// to the browser or let user_metadata determine application privileges.
export async function resolveLoginEmail(identifier: string): Promise<string | null> {
  if (z.email().safeParse(identifier).success) return identifier;

  const admin = createAdminClient();
  const { data: profile, error } = await admin
    .from("users_profiles")
    .select("id")
    .eq("username", identifier)
    .maybeSingle();

  if (error || !profile) return null;
  const { data, error: authError } = await admin.auth.admin.getUserById(profile.id);
  return authError ? null : (data.user?.email ?? null);
}
