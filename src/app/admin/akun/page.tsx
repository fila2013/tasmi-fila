import { requireRole } from "@/lib/auth/session";
import { ChangePasswordForm } from "./form";

export default async function AccountPage() {
  const { profile } = await requireRole("admin");
  return <>
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Akun Saya</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Ubah kata sandi</h1>
    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Perbarui kata sandi akun {profile.full_name} dengan memverifikasi kata sandi saat ini.</p>
    <section className="mt-8 max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8" aria-labelledby="password-title">
      <h2 id="password-title" className="text-lg font-semibold text-slate-900">Kata sandi akun Anda</h2>
      <p className="mt-2 text-sm leading-7 text-slate-500">Gunakan kata sandi yang unik dan mudah Anda ingat.</p>
      <ChangePasswordForm />
    </section>
  </>;
}
