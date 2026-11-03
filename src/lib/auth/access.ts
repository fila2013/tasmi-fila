import type { AppRole } from "@/types/database";

export function getActiveRole(profile: { role?: unknown; is_active?: unknown } | null): AppRole | null {
  if (!profile?.is_active) return null;
  return profile.is_active === true && (profile.role === "admin" || profile.role === "guru")
    ? profile.role
    : null;
}

export function getDashboardPath(role: AppRole): "/admin" | "/guru" {
  return role === "admin" ? "/admin" : "/guru";
}

export function getProtectedRole(pathname: string): AppRole | null {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "admin";
  if (pathname === "/guru" || pathname.startsWith("/guru/")) return "guru";
  return null;
}

export function getRouteRedirect(pathname: string, role: AppRole | null): string | null {
  if (pathname === "/") return role ? getDashboardPath(role) : "/login";
  if (pathname === "/login" && role) return getDashboardPath(role);
  const requiredRole = getProtectedRole(pathname);
  if (!requiredRole) return null;
  if (!role) return "/login";
  return requiredRole === role ? null : getDashboardPath(role);
}
