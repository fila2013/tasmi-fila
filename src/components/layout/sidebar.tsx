"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import type { AppRole } from "@/types/database";
import { getDashboardPath } from "@/lib/auth/access";
import { LogoutForm } from "./logout-form";

export function Sidebar({ role, fullName, username }: { role: AppRole; fullName: string; username: string }) {
  const pathname = usePathname();
  const home = getDashboardPath(role);
  const links = role === "admin"
    ? [{ label: "Dashboard", href: home }, { label: "Pengguna", href: "/admin/pengguna" }, { label: "Kelas", href: "/admin/kelas" }, { label: "Pengaturan", href: "/admin/pengaturan" }, { label: "Monitoring Tasmi’", href: "/admin/monitoring" }, { label: "Sertifikat", href: "/admin/sertifikat" }]
    : [{ label: "Dashboard", href: home }, { label: "Input Tasmi’", href: "/guru/input" }, { label: "Jadwal Tasmi’", href: "/guru/jadwal" }];

  return (
    <aside className="flex flex-col bg-emerald-950 px-5 py-6 text-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0">
      <Link href={home} prefetch={false} className="flex w-fit items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-200">
        <Image src="/certificate/school-watermark.png" alt="Logo SDIT Fitrah Insani Langkapura" width={48} height={48} loading="eager" className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain p-1" />
        <span className="text-lg font-semibold tracking-tight">Tasmi Fila</span>
      </Link>
      <p className="mt-8 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-200/60">Ruang {role === "admin" ? "Admin" : "Guru"}</p>
      <nav aria-label={`Navigasi ${role === "admin" ? "Admin" : "Guru"}`} className="mt-3 flex flex-wrap gap-1.5 lg:flex-col">
        {links.map((link) => {
          const active = link.href === home ? pathname === home : pathname === link.href || pathname.startsWith(`${link.href}/`);
          return <Link key={link.href} href={link.href} prefetch={false} aria-current={active ? "page" : undefined} className={`rounded-xl px-3 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 ${active ? "bg-white/10 text-white" : "text-emerald-100/80 hover:bg-white/5"}`}>{link.label}</Link>;
        })}
      </nav>
      <div className="mt-6 border-t border-white/10 pt-5 lg:mt-auto">
        <p className="truncate text-sm font-semibold" title={fullName}>{fullName}</p>
        <p className="mt-1 truncate text-xs text-emerald-100/60">@{username}</p>
        {role === "admin" && <Link href="/admin/akun" prefetch={false} aria-current={pathname === "/admin/akun" ? "page" : undefined} className="mt-3 inline-block rounded text-xs font-medium text-emerald-100/80 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-amber-200">Ubah kata sandi</Link>}
        <LogoutForm />
      </div>
    </aside>
  );
}
