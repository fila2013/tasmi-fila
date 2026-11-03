import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listMonitoringRecords, MONITORING_PAGE_SIZE, parseMonitoringPage } from "@/lib/admin/monitoring";
import { displayTasmiDate } from "@/lib/tasmi/presentation";
import { certificateColor } from "@/lib/certificates/presentation";

export const metadata = { title: "Sertifikat | Tasmi Fila" };
export default async function CertificatesPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const { profile } = await requireRole("admin");
  const page = parseMonitoringPage((await searchParams).page);
  const client = await createClient();
  const result = await listMonitoringRecords({ status: "telah_tertasmi", teacher_id: "", class_id: "" }, page, { client, actor: profile });
  const pages = Math.max(1, Math.ceil(result.total / MONITORING_PAGE_SIZE));
  return <>
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Dokumen capaian</p><h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Sertifikat Tasmi’</h1>
    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Pilih siswa untuk meninjau sertifikat dan mengunduh PDF. Sertifikat tersedia setelah data diverifikasi Admin.</p>
    <div className="mt-6 flex flex-wrap gap-5"><Link href="/admin/sertifikat/pengaturan" className="rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800">Pengaturan sertifikat</Link><Link href="/admin/monitoring" className="py-3 text-sm font-semibold text-emerald-800 underline underline-offset-4">Monitoring & verifikasi</Link></div>
    <section className="mt-8" aria-label="Daftar siswa terverifikasi"><p className="mb-4 text-sm font-semibold text-slate-700">{result.total} capaian terverifikasi</p>
      {result.error ? <p role="alert" className="rounded-xl bg-red-50 p-5 text-sm text-red-800">{result.error}</p> : !result.records.length ? <div className="rounded-2xl border border-slate-200 bg-white p-7"><h2 className="font-semibold text-slate-800">Belum ada sertifikat pada halaman ini</h2><p className="mt-2 text-sm leading-7 text-slate-500">Verifikasi data melalui monitoring, atau kembali ke halaman awal.</p><Link href="/admin/sertifikat" className="mt-4 inline-block text-sm font-semibold text-emerald-800 underline">Halaman awal</Link></div> : <div className="grid gap-4 sm:grid-cols-2">{result.records.map((record) => <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-6"><div className="mb-4 flex items-center gap-3"><span aria-hidden="true" className="h-9 w-1.5 rounded-full" style={{ background: certificateColor(record) }} /><p className="text-xs font-semibold text-slate-500">{record.school_class?.name ?? "Kelas tidak tersedia"} · {record.is_mutqin ? "Mutqin" : "Satu Juz"}</p></div><h2 className="break-words text-lg font-semibold text-slate-900">{record.student_name}</h2><p className="mt-2 text-sm leading-7 text-slate-500">Juz {record.juz_details.join(", ")} · {displayTasmiDate(record.tasmi_date)}</p><Link href={`/admin/sertifikat/${record.id}`} className="mt-5 inline-block rounded-lg border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50" aria-label={`Preview sertifikat ${record.student_name}`}>Preview & unduh PDF →</Link></article>)}</div>}
    </section>
    {!result.error && <nav aria-label="Halaman daftar sertifikat" className="mt-6 flex flex-wrap justify-between gap-4 text-sm">{page > 1 ? <Link href={`/admin/sertifikat?page=${page - 1}`} className="font-semibold text-emerald-800 underline">← Sebelumnya</Link> : <span />}<span className="text-slate-500">Halaman {page}{page <= pages ? ` dari ${pages}` : ""}</span>{page < pages ? <Link href={`/admin/sertifikat?page=${page + 1}`} className="font-semibold text-emerald-800 underline">Selanjutnya →</Link> : <span />}</nav>}
  </>;
}
