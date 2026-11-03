import type { AppRole } from "@/types/database";
import { Sidebar } from "./sidebar";

export function DashboardShell({ children, role, fullName, username }: {
  children: React.ReactNode; role: AppRole; fullName: string; username: string;
}) {
  return (
    <div className="min-h-screen lg:flex">
      <a href="#main-content" className="sr-only z-50 rounded-lg bg-white px-5 py-3 text-emerald-950 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Lewati navigasi</a>
      <Sidebar role={role} fullName={fullName} username={username} />
      <div className="min-w-0 flex-1">
        <header className="border-b border-slate-200/80 bg-white px-6 py-5 sm:px-10">
          <p className="text-xs font-semibold tracking-wide text-emerald-800">SDIT FITRAH INSANI LANGKAPURA</p>
          <p className="mt-1 text-xs text-slate-500">Qur’ani, Cerdas &amp; Mandiri</p>
        </header>
        <main id="main-content" className="mx-auto max-w-6xl px-6 py-9 sm:px-10 sm:py-12">{children}</main>
      </div>
    </div>
  );
}
