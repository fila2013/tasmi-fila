import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadCertificateRecord } from "@/lib/certificates/record";
import { loadCertificateSettings } from "@/lib/certificates/settings";
import { certificateModel } from "@/lib/certificates/model";
import { certificateContentRevision } from "@/lib/certificates/export";
import { CertificatePreview } from "./preview";

export const metadata = { title: "Preview Sertifikat | Tasmi Fila" };
export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = await requireRole("admin");
  const { id } = await params;
  const client = await createClient();
  const [record, settings] = await Promise.all([loadCertificateRecord(id, { client, actor: profile }), loadCertificateSettings({ client, actor: profile })]);
  const contentRevision = record.record && settings.settings ? certificateContentRevision(record.record, settings.settings) : "";
  return <>
    <Link href="/admin/sertifikat" className="text-sm font-semibold text-emerald-800 underline underline-offset-4">← Daftar sertifikat</Link>
    <p className="mt-7 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Capaian yang dirayakan</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Preview sertifikat</h1>
    {!record.record || !settings.settings ? <div role="alert" className="mt-7 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm leading-7 text-amber-900">{record.error ?? settings.error ?? "Sertifikat belum tersedia."} <Link href="/admin/monitoring" className="font-semibold underline">Kembali ke monitoring</Link>.</div> : <>
      <p className="mt-3 break-words text-sm leading-7 text-slate-500">{record.record.student_name} · {record.record.school_class?.name} · {record.record.is_mutqin ? "Mutqin" : "Satu Juz"} · Telah Tertasmi</p>
      <CertificatePreview key={`${record.record.id}:${record.record.updated_at}:${settings.settings.updated_at}:${contentRevision}`} model={certificateModel(record.record, settings.settings)} record={{ id: record.record.id, student_name: record.record.student_name, tasmi_date: record.record.tasmi_date, is_mutqin: record.record.is_mutqin, updated_at: record.record.updated_at }} settingsRevision={settings.settings.updated_at} contentRevision={contentRevision} initialPaper={settings.settings.paper_size} initialColorMode={settings.settings.certificate_color_mode} initialLogoUrl={settings.logoUrl} logoError={settings.logoError} />
    </>}
  </>;
}
