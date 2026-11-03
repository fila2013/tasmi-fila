import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// Next.js 16 calls middleware "proxy"; defining middleware.ts alongside it is invalid.
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: ["/", "/login", "/admin/:path*", "/guru/:path*"],
};
