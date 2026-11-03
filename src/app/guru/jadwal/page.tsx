import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { jakartaDateTime } from "@/lib/tasmi/presentation";
import { listGlobalSchedule, parseScheduleDate, scheduleHref, shiftScheduleDate, scheduleDateLabel, SCHEDULE_PAGE_SIZE } from "@/lib/tasmi/schedule";

export const metadata: Metadata = { title: "Jadwal Tasmi’ | Tasmi Fila" };
const linkStyle = "rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700";

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { profile } = await requireRole("guru");
  const params = await searchParams;
  const now = new Date();
  const today = jakartaDateTime(now).date;
  const selected = parseScheduleDate(params.date, now);
  const date = selected.success ? selected.data : "";
  const previous = date ? shiftScheduleDate(date, -1) : null;
  const next = date ? shiftScheduleDate(date, 1) : null;
  const tomorrow = shiftScheduleDate(today, 1);
  const result = await listGlobalSchedule(date, params.page, { client: await createClient(), actor: profile });
  return <>
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Ruang Guru · Jadwal bersama</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Jadwal Tasmi’</h1>
    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Lihat jadwal siswa dari seluruh Guru, diurutkan dari pagi ke sore. Jadwal mencakup data yang menunggu maupun sudah selesai diverifikasi.</p>
    <section aria-labelledby="schedule-filter-title" className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="schedule-filter-title" className="text-sm font-semibold text-slate-900">Pilih tanggal</h2>
      <form key={date} action="/guru/jadwal" method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-auto"><label htmlFor="schedule-date" className="text-xs font-medium text-slate-600">Tanggal Tasmi’ (WIB)</label>
          <input id="schedule-date" type="date" name="date" min="1000-01-01" max="9999-12-31" required defaultValue={date} className="mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-emerald-700 focus:outline-2 focus:outline-emerald-700/20" /></div>
        <button type="submit" className="rounded-xl bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-800">Tampilkan jadwal</button>
      </form>
      <nav aria-label="Navigasi tanggal jadwal" className="mt-4 flex flex-wrap gap-2">
        {previous && <Link href={scheduleHref(previous)} prefetch={false} className={linkStyle}>← Hari sebelumnya</Link>}
        <Link href={scheduleHref(today)} prefetch={false} className={linkStyle}>Hari ini</Link>
        {tomorrow && <Link href={scheduleHref(tomorrow)} prefetch={false} className={linkStyle}>Besok</Link>}
        {next && <Link href={scheduleHref(next)} prefetch={false} className={linkStyle}>Hari berikutnya →</Link>}
      </nav>
    </section>
    <section aria-labelledby="schedule-title" className="mt-7">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 id="schedule-title" className="text-lg font-semibold text-slate-900">{date ? scheduleDateLabel(date) : "Pilih tanggal jadwal"}</h2>
          {!result.error && <p className="mt-1 text-xs leading-6 text-slate-500">{result.total.toLocaleString("id-ID")} jadwal · Seluruh jam dalam WIB</p>}</div>
        <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">Hanya baca</span>
      </div>
      {result.error ? <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm leading-7 text-red-800">{result.error}</p> : !result.records.length ? <div className="rounded-2xl border border-slate-200 bg-white p-7">
        <p className="text-sm font-semibold text-slate-700">{result.total ? "Tidak ada jadwal pada halaman ini." : "Belum ada jadwal pada tanggal ini."}</p>
        <p className="mt-2 text-sm leading-7 text-slate-500">{result.total ? "Kembali ke halaman pertama untuk melihat jadwal." : "Pilih tanggal lain untuk melihat jadwal Tasmi’."}</p>
        {result.page > 1 && <Link href={scheduleHref(date)} prefetch={false} className="mt-3 inline-block text-sm font-semibold text-emerald-800 underline">Halaman pertama</Link>}
      </div> : <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[580px] text-left text-sm">
          <caption className="sr-only">Jadwal Tasmi’ seluruh Guru pada {scheduleDateLabel(date)}</caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600"><tr>{["Jam (WIB)", "Siswa", "Kelas", "Guru penginput"].map((label) => <th key={label} scope="col" className="px-5 py-4 font-semibold">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{result.records.map((record) => <tr key={record.id}>
            <td className="whitespace-nowrap px-5 py-5 font-semibold tabular-nums text-emerald-900"><time dateTime={`${record.tasmi_date}T${record.tasmi_time}+07:00`}>{record.tasmi_time.slice(0, 5)}</time></td>
            <td className="max-w-72 break-words px-5 py-5 text-slate-900"><p className="font-semibold">{record.student_name}</p>{record.father_name?.trim() && <p data-father-name className="mt-1 text-xs font-normal leading-6 text-slate-600">{record.father_name}</p>}</td>
            <td className="px-5 py-5 text-slate-600"><span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: record.class_color }} />{record.class_name}</span></td>
            <td className="max-w-64 break-words px-5 py-5 text-slate-600">{record.teacher_name}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {!result.error && (result.page > 1 || result.total > SCHEDULE_PAGE_SIZE) && <nav aria-label="Halaman jadwal" className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {result.page > 1 ? <Link href={scheduleHref(date, result.page - 1)} prefetch={false} className={linkStyle}>Sebelumnya</Link> : <span />}
        <span className="text-xs text-slate-500">Halaman {result.page} dari {Math.max(1, Math.ceil(result.total / SCHEDULE_PAGE_SIZE))}</span>
        {result.total > result.page * SCHEDULE_PAGE_SIZE ? <Link href={scheduleHref(date, result.page + 1)} prefetch={false} className={linkStyle}>Berikutnya</Link> : <span />}
      </nav>}
    </section>
  </>;
}
