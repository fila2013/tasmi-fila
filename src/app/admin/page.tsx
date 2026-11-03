import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";

export default async function AdminPage() {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  const [teachers, classes, settings, pending] = await Promise.all([
    client.from("users_profiles").select("id", { count: "exact" }).eq("role", "guru").eq("is_active", true).limit(1),
    client.from("classes").select("id", { count: "exact" }).eq("is_active", true).limit(1),
    client.from("system_settings").select("is_input_session_active").eq("id", 1).maybeSingle(),
    client.from("tasmi_records").select("id", { count: "exact" }).eq("status", "pending").limit(1),
  ]);
  const cards = [
    { title: "Guru aktif", value: teachers.error || teachers.count === null ? "—" : String(teachers.count), href: "/admin/pengguna", description: "Kelola akun dan akses Guru" },
    { title: "Kelas aktif", value: classes.error || classes.count === null ? "—" : String(classes.count), href: "/admin/kelas", description: "Kelola kelas dan warna sertifikat" },
    { title: "Sesi input Guru", value: settings.error || !settings.data ? "Belum tersedia" : settings.data.is_input_session_active ? "Terbuka" : "Tertutup", href: "/admin/pengaturan", description: "Atur waktu pengisian data" },
    { title: "Menunggu verifikasi", value: pending.error || pending.count === null ? "—" : String(pending.count), href: "/admin/monitoring?status=pending", description: "Tinjau data Tasmi’ dari Guru" },
  ];
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Dashboard Admin</p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Selamat datang, {profile.full_name}.</h1>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Ruang pengelolaan Tasmi’ untuk mendampingi guru dan pencapaian hafalan siswa.</p>
      <section className="mt-9 grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Ringkasan administrasi">
        {cards.map((card) => <Link key={card.href} href={card.href} prefetch={false} className="rounded-2xl border border-emerald-900/10 bg-white p-6 transition hover:border-emerald-700/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-700">
          <h2 className="text-sm font-medium text-slate-500">{card.title}</h2>
          <p className="mt-4 text-3xl font-bold tracking-tight text-emerald-950">{card.value}</p>
          <p className="mt-4 text-xs leading-6 text-slate-500">{card.description} <span aria-hidden="true">→</span></p>
        </Link>)}
      </section>
      {(teachers.error || classes.error || settings.error || pending.error) && <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Sebagian ringkasan belum dapat dimuat. Silakan muat ulang halaman.</p>}
    </>
  );
}
