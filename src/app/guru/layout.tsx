import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/session";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export const metadata: Metadata = { title: "Guru | Tasmi Fila" };
export const dynamic = "force-dynamic";

export default async function GuruLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireRole("guru");
  return <DashboardShell role="guru" fullName={profile.full_name} username={profile.username}>{children}</DashboardShell>;
}
