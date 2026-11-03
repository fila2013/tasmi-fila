import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import type { AppRole } from "@/types/database";
import { getActiveRole, getRouteRedirect } from "@/lib/auth/access";
import { getSupabasePublicEnv } from "./env";

// The factory parameter permits testing refresh/redirect behavior with no live
// credentials. Production always uses the real Supabase SSR client.
export async function updateSession(
  request: NextRequest,
  createSupabase: typeof createServerClient = createServerClient,
) {
  let response = NextResponse.next({ request });
  const { url, publishableKey } = getSupabasePublicEnv();
  const supabase = createSupabase<Database>(url, publishableKey, {
    cookieOptions: { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headersToSet) {
        const previousCookies = response.cookies.getAll();
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        const previousHeaders = new Headers(response.headers);
        response = NextResponse.next({ request });
        previousCookies.forEach((cookie) => response.cookies.set(cookie));
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        for (const name of ["cache-control", "expires", "pragma"]) {
          const value = previousHeaders.get(name);
          if (value) response.headers.set(name, value);
        }
        Object.entries(headersToSet).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  let role: AppRole | null = null;
  let signedIn = false;
  try {
    // getUser validates with Auth on the server, including revoked sessions.
    // Do not authorize using getSession(), cookies alone, or user_metadata.
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    signedIn = Boolean(user) && !authError;
    if (user && !authError) {
      const { data: profile, error } = await supabase.from("users_profiles")
        .select("role, is_active").eq("id", user.id).maybeSingle();
      if (!error) role = getActiveRole(profile);
    }
  } catch {
    // A network failure must never grant access to a protected route.
    role = null;
  }

  const pathname = request.nextUrl.pathname;
  // Let an explicit login POST reach its Server Action, even with an old session.
  const destination = pathname === "/login" && request.method !== "GET"
    ? null
    : getRouteRedirect(pathname, role);

  if (destination) {
    const target = request.nextUrl.clone();
    target.pathname = destination;
    target.search = ""; // Never propagate arbitrary return URLs or query values.
    if (destination === "/login" && signedIn && !role) {
      target.searchParams.set("notice", "account_unavailable");
    }
    const redirected = NextResponse.redirect(target);
    response.cookies.getAll().forEach((cookie) => redirected.cookies.set(cookie));
    response = redirected;
  }

  // Applies to redirects as well as rendered pages and refreshed cookies.
  response.headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}
