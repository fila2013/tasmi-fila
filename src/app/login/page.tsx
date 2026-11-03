import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/auth/session";
import { getDashboardPath } from "@/lib/auth/access";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk | Tasmi Fila" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const account = await getCurrentAccount();
  if (account) redirect(getDashboardPath(account.profile.role));
  const { notice } = await searchParams;
  const message = notice === "signed_out" ? "Anda telah keluar dari akun."
    : notice === "account_unavailable" ? "Akun belum memiliki akses aktif. Hubungi administrator sekolah." : null;

  return (
    <main className="min-h-screen bg-background lg:grid lg:grid-cols-2">
      <section className="relative flex flex-col justify-between overflow-hidden bg-emerald-950 px-8 py-10 text-white sm:px-14 lg:min-h-screen lg:px-16 lg:py-14">
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 -right-44 h-[36rem] w-[36rem] rounded-full border-[64px] border-emerald-900/60" />
        <div className="relative flex items-center gap-3">
          <Image src="/certificate/school-watermark.png" alt="Logo SDIT Fitrah Insani Langkapura" width={48} height={48} loading="eager" className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain p-1" />
          <span className="font-semibold tracking-wide">Tasmi Fila</span>
        </div>
        <div className="relative my-12 hidden max-w-lg lg:my-24 lg:block">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-200">Bersama Al-Qur’an</p>
          <h2 className="mt-5 font-serif text-4xl leading-tight sm:text-5xl lg:text-6xl">Menjaga hafalan,<br /><span className="text-amber-200">merayakan capaian.</span></h2>
          <p className="mt-6 max-w-sm text-sm leading-7 text-emerald-100/80">Ruang bersama untuk mendampingi perjalanan hafalan Al-Qur’an siswa SDIT Fitrah Insani Langkapura.</p>
        </div>
        <p className="relative hidden text-xs tracking-wide text-emerald-200/75 lg:block">Qur’ani, Cerdas &amp; Mandiri</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12 sm:px-12 lg:py-16" aria-labelledby="login-title">
        <div className="w-full max-w-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">Selamat datang kembali</p>
          <h1 id="login-title" className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Masuk ke akun Anda</h1>
          <p className="mt-3 text-sm leading-6 text-slate-500">Gunakan akun yang telah diberikan oleh administrator sekolah.</p>
          {message && <p role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">{message}</p>}
          <LoginForm />
          <p className="mt-10 border-t border-slate-200 pt-6 text-center text-[11px] leading-5 text-slate-400">SDIT Fitrah Insani Langkapura<br />Sistem pendataan dan sertifikasi Tasmi’</p>
        </div>
      </section>
    </main>
  );
}
