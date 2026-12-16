/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadCertificateSettings } from "@/lib/certificates/settings";
import { CertificateSettingsForm } from "./form";

export const metadata = { title: "Pengaturan Sertifikat | Tasmi Fila" };
export default async function CertificateSettingsPage() {
  const { profile } = await requireRole("admin");
  const client = await createClient();
  const result = await loadCertificateSettings({ client, actor: profile });
  return <>
    <Link href="/admin/sertifikat" className="text-sm font-semibold text-emerald-800 underline underline-offset-4">← Daftar sertifikat</Link><p className="mt-7 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Identitas sekolah</p><h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Pengaturan sertifikat</h1><p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Atur logo, nomor surat, dan penandatangan yang akan dicetak pada seluruh sertifikat.</p>
    {!result.settings ? <p role="alert" className="mt-7 rounded-xl bg-red-50 p-5 text-sm leading-7 text-red-800">{result.error ?? "Pengaturan belum tersedia."}</p> : <section className="mt-7 max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
      {result.logoUrl && <div className="rounded-xl border border-slate-100 bg-slate-50 p-5"><p className="mb-4 text-xs font-semibold text-slate-600">Logo saat ini</p><img src={result.logoUrl} alt={`Logo ${result.settings.school_name}`} className="h-24 max-w-full object-contain" /></div>}
      {result.logoError && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-900">{result.logoError}</p>}
      {!result.settings.school_logo_url && <p className="rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-600">Sertifikat memakai logo bawaan sekolah. Unggah logo baru di bawah jika identitas sekolah perlu diperbarui.</p>}
      <CertificateSettingsForm key={result.settings.updated_at} settings={result.settings} hasLogo={Boolean(result.settings.school_logo_url)} canSaveColorMode={result.canSaveColorMode === true} />
    </section>}
  </>;
}
