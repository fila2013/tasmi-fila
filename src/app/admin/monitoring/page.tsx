import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listMonitoringRecords, MONITORING_PAGE_SIZE, parseMonitoringFilters, parseMonitoringPage } from "@/lib/admin/monitoring";
import type { MonitoringFilters } from "@/lib/admin/monitoring-types";
import { monitoringExportHref, monitoringHref } from "@/lib/admin/monitoring-links";
import { ExportButton } from "./export-button";
import { MonitoringTable } from "./table";
import { DeleteControl } from "./delete-controls";

export const metadata: Metadata = { title: "Monitoring Tasmi’ | Tasmi Fila" };
const selectStyle = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/10";

export default async function MonitoringPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { profile } = await requireRole("admin");
  const params = await searchParams;
  const parsed = parseMonitoringFilters({ status: params.status, teacher_id: params.teacher_id, class_id: params.class_id, date: params.date });
  const filters: MonitoringFilters = parsed.success ? parsed.filters : { status: "all", teacher_id: "", class_id: "" };
  const page = parseMonitoringPage(params.page);
  const client = await createClient();
  const result = parsed.success ? await listMonitoringRecords(filters, page, { client, actor: profile }) : { records: [], total: 0, page, error: parsed.error };
  let teachers: { id: string; full_name: string; username: string; is_active: boolean }[] = [];
  let classes: { id: string; name: string; is_active: boolean }[] = [];
  let optionsError = false;
  try {
    const [teacherQuery, classQuery] = await Promise.all([
      client.from("users_profiles").select("id, full_name, username, is_active").eq("role", "guru").order("full_name"),
      client.from("classes").select("id, name, is_active").order("name"),
    ]);
    optionsError = Boolean(teacherQuery.error || classQuery.error);
    teachers = teacherQuery.data ?? [];
    classes = classQuery.data ?? [];
  } catch { optionsError = true; }
  const hasPrevious = result.page > 1;
  const hasNext = result.total > result.page * MONITORING_PAGE_SIZE;
  return <>
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Monitoring & laporan</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Monitoring Tasmi’</h1>
    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Tinjau capaian siswa dan nilai yang dikirim Guru, lalu verifikasi data yang sudah benar.</p>
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="monitoring-filter-title">
      <h2 id="monitoring-filter-title" className="text-sm font-semibold text-slate-900">Filter data</h2>
      {optionsError ? <p role="alert" className="mt-3 text-sm leading-7 text-red-800">Pilihan filter belum dapat dimuat. Data tetap mengikuti filter yang dipilih. Muat ulang untuk mengubahnya.</p> : <form key={monitoringHref(filters)} method="get" action="/admin/monitoring" className="mt-4 grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div><label htmlFor="monitoring-date" className="text-xs font-medium text-slate-600">Tanggal Tasmi’</label><input id="monitoring-date" name="date" type="date" min="1000-01-01" max="9999-12-31" defaultValue={filters.date ?? ""} className={selectStyle} /></div>
        <div><label htmlFor="monitoring-status" className="text-xs font-medium text-slate-600">Status verifikasi</label><select id="monitoring-status" name="status" defaultValue={filters.status} className={selectStyle}>
          <option value="all">Semua status</option><option value="pending">Menunggu verifikasi</option><option value="telah_tertasmi">Telah Tertasmi</option>
        </select></div>
        <div><label htmlFor="monitoring-teacher" className="text-xs font-medium text-slate-600">Guru penginput</label><select id="monitoring-teacher" name="teacher_id" defaultValue={filters.teacher_id} className={selectStyle}>
          <option value="">Semua Guru</option>{teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}{teacher.is_active ? "" : " (Nonaktif)"}</option>)}
        </select></div>
        <div><label htmlFor="monitoring-class" className="text-xs font-medium text-slate-600">Kelas</label><select id="monitoring-class" name="class_id" defaultValue={filters.class_id} className={selectStyle}>
          <option value="">Semua kelas</option>{classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}{schoolClass.is_active ? "" : " (Nonaktif)"}</option>)}
        </select></div>
        <div className="flex items-center gap-3"><button type="submit" className="rounded-xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-800">Terapkan filter</button><Link href="/admin/monitoring" prefetch={false} className="rounded text-xs font-semibold text-slate-500 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-emerald-800">Reset</Link></div>
      </form>}
    </section>
    <div className="my-6 flex flex-wrap items-center justify-between gap-5">
      <div><h2 className="text-lg font-semibold text-slate-900">Data Tasmi’ siswa</h2>{!result.error && <p className="mt-1 text-xs leading-6 text-slate-500">{result.total.toLocaleString("id-ID")} data sesuai filter. Ekspor mencakup seluruh hasil, termasuk halaman berikutnya.</p>}</div>
      <ExportButton url={monitoringExportHref(filters)} disabled={Boolean(result.error)} />
    </div>
    <div className="mb-5 rounded-2xl border border-red-100 bg-white p-5">
      <DeleteControl key={filters.date ?? ""} target={{ kind: "date", date: filters.date ?? "" }} disabled={!filters.date || Boolean(result.error)} />
      <p className="mt-2 text-xs leading-6 text-slate-500">{filters.date ? "Menghapus seluruh data pada tanggal pilihan, termasuk yang tidak tampil karena filter lainnya atau pagination. Anda harus mengetik ulang tanggal sebelum menghapus." : "Pilih dan terapkan filter tanggal untuk mengaktifkan penghapusan per tanggal."}</p>
    </div>
    {result.error ? <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm leading-7 text-red-800">{result.error}</p> : <MonitoringTable records={result.records} startNumber={(result.page - 1) * MONITORING_PAGE_SIZE + 1} firstPageHref={monitoringHref(filters)} />}
    {!result.error && (hasPrevious || hasNext) && <nav aria-label="Halaman monitoring Tasmi’" className="mt-6 flex flex-wrap items-center justify-between gap-4 text-sm">
      {hasPrevious ? <Link href={monitoringHref(filters, result.page - 1)} prefetch={false} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-emerald-800">Sebelumnya</Link> : <span />}
      <span className="text-xs text-slate-500">Halaman {result.page}{result.page <= Math.max(1, Math.ceil(result.total / MONITORING_PAGE_SIZE)) ? ` dari ${Math.max(1, Math.ceil(result.total / MONITORING_PAGE_SIZE))}` : ""}</span>
      {hasNext ? <Link href={monitoringHref(filters, result.page + 1)} prefetch={false} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-emerald-800">Berikutnya</Link> : <span />}
    </nav>}
  </>;
}
