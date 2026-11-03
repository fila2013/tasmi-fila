import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { CreateTeacherForm, EditTeacherForm, ResetTeacherPasswordForm, DeleteTeacherForm } from "./forms";

export const metadata: Metadata = { title: "Manajemen Pengguna | Tasmi Fila" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole("admin");
  const params = await searchParams;
  const page = params.page && /^[1-9]\d{0,5}$/.test(params.page) ? Number(params.page) : 1;
  const pageSize = 20;
  const client = await createClient();
  const { data: users, error, count } = await client.from("users_profiles")
    .select("id, full_name, username, role, is_active, created_at, updated_at", { count: "exact" })
    .order("created_at", { ascending: false }).order("id", { ascending: true })
    .range((page - 1) * pageSize, page * pageSize - 1);
  const hasNext = count === null ? users?.length === pageSize : count > page * pageSize;

  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Administrasi</p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Manajemen Pengguna</h1>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Kelola akun Guru, status akses, dan kata sandi. Akun Admin dilindungi dari perubahan melalui halaman ini.</p>
      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8" aria-labelledby="create-teacher-title">
        <h2 id="create-teacher-title" className="text-lg font-semibold text-slate-900">Tambah Guru</h2>
        <p className="mb-6 mt-2 text-sm leading-6 text-slate-500">Buat username dan kata sandi awal, lalu bagikan langsung kepada Guru yang bersangkutan.</p>
        <div className="max-w-2xl"><CreateTeacherForm /></div>
      </section>
      <section className="mt-8" aria-labelledby="users-title">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 id="users-title" className="text-lg font-semibold text-slate-900">Daftar pengguna</h2>
          {!error && count !== null && <p className="text-sm text-slate-500">{count} akun terdaftar</p>}
        </div>
        {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">Daftar pengguna belum dapat dimuat. Periksa koneksi dan skema database lalu muat ulang halaman.</p>
          : !users?.length ? <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Tidak ada pengguna pada halaman ini.</p>
          : <div className="space-y-4">{users.map((user) => (
            <article key={user.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-start justify-between gap-4 p-6">
                <div className="min-w-0">
                  <h3 className="break-words font-semibold text-slate-900">{user.full_name}</h3>
                  <p className="mt-1 break-all text-sm text-slate-500">@{user.username}</p>
                  <p className="mt-2 text-xs text-slate-400">Dibuat {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(user.created_at))}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{user.role === "admin" ? "Admin" : "Guru"}</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium ${user.is_active ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{user.is_active ? "Aktif" : "Nonaktif"}</span>
                </div>
              </div>
              {user.role === "admin" ? <p className="border-t border-slate-100 px-6 py-4 text-xs text-slate-500">Akun Admin dilindungi.</p> : (
                <div className="border-t border-slate-100 px-6 py-4">
                  <details className="group">
                    <summary className="w-fit cursor-pointer rounded text-sm font-semibold text-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-700">Kelola akun {user.username}</summary>
                    <div className="mt-6 grid gap-8 xl:grid-cols-2">
                      <section aria-label={`Edit ${user.username}`}><h4 className="mb-4 text-sm font-semibold text-slate-800">Data dan akses</h4><EditTeacherForm teacher={user} /></section>
                      <section aria-label={`Reset password ${user.username}`}><h4 className="mb-4 text-sm font-semibold text-slate-800">Reset kata sandi</h4><ResetTeacherPasswordForm id={user.id} /></section>
                      <section aria-label={`Hapus ${user.username}`} className="border-t border-red-100 pt-5 xl:col-span-2"><h4 className="mb-3 text-sm font-semibold text-red-700">Hapus akun</h4><DeleteTeacherForm id={user.id} username={user.username} /></section>
                    </div>
                  </details>
                </div>
              )}
            </article>
          ))}</div>}
        {!error && (page > 1 || hasNext) && <nav aria-label="Halaman daftar pengguna" className="mt-6 flex items-center justify-between gap-4 text-sm">
          {page > 1 ? <Link href={`/admin/pengguna?page=${page - 1}`} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-emerald-800">Sebelumnya</Link> : <span />}
          <span className="text-slate-500">Halaman {page}</span>
          {hasNext ? <Link href={`/admin/pengguna?page=${page + 1}`} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-emerald-800">Berikutnya</Link> : <span />}
        </nav>}
      </section>
    </>
  );
}
