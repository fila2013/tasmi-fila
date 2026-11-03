import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/types/database";
import { getActiveRole, getDashboardPath } from "./access";

// React cache deduplicates this lookup within one server render only.
// Authorization is rechecked at each page/data boundary, beyond the proxy.
export const getCurrentAccount = cache(async () => {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return null;

  const { data: profile, error } = await supabase
    .from("users_profiles")
    .select("id, full_name, username, role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  const role = getActiveRole(profile);
  if (error || !profile || !role) return null;

  return { userId: user.id, profile: { ...profile, role } };
});

export async function requireRole(requiredRole: AppRole) {
  const account = await getCurrentAccount();
  if (!account) redirect("/login?notice=account_unavailable");
  if (account.profile.role !== requiredRole) redirect(getDashboardPath(account.profile.role));
  return account;
}
