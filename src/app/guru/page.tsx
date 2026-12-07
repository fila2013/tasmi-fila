import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { readInputGate } from "@/lib/tasmi/input-gate";
import { displayTasmiDate } from "@/lib/tasmi/presentation";
import { InputAccessNotice } from "@/components/guru/input-access";
import { SCORE_FIELDS } from "@/lib/tasmi/validation";
import type { Database } from "@/types/database";

type DashboardRecord = Pick<Database["public"]["Tables"]["tasmi_records"]["Row"],
  "id" | "student_name" | "tasmi_date" | "tasmi_time" | "juz_details" | "is_mutqin" | "status"
  | "score_fashohah" | "score_tajwid" | "score_kelancaran" | "score_kompilasi">;

export default async function GuruPage() {
  const { profile } = await requireRole("guru");
  const client = await createClient();
  const gate = await readInputGate(client);
  let records: DashboardRecord[] = [];
  let total: number | null = null;
  let pending: number | null = null;
  let loadError = false;
  try {
    const [latest, awaiting] = await Promise.all([
      client.from("tasmi_records").select("id, student_name, tasmi_date, tasmi_time, juz_details, is_mutqin, status, score_fashohah, score_tajwid, score_kelancaran, score_kompilasi", { count: "exact" })
        .eq("teacher_id", profile.id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(5),
      client.from("tasmi_records").select("id", { count: "exact" }).eq("teacher_id", profile.id).eq("status", "pending").limit(1),
    ]);
    if (latest.error || awaiting.error) throw new Error("Teacher records unavailable");
    records = latest.data ?? [];
    total = latest.count;
    pending = awaiting.count;
  } catch { loadError = true; }
  return <>
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Dashboard Guru</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Assalamu’alaikum, {profile.full_name}.</h1>
    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Dampingi hafalan siswa, catat capaiannya, dan pantau data yang telah Anda kirim.</p>
    <div className="mt-8 grid gap-4 sm:grid-cols-2">
      {[{ title: "Data yang Anda kirim", value: total }, { title: "Menunggu verifikasi", value: pending }].map((item) => <section key={item.title} className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-medium text-slate-500">{item.title}</h2><p className="mt-3 text-3xl font-bold text-slate-900">{item.value ?? "—"}</p>
      </section>)}
    </div>
    {gate !== "open" ? <InputAccessNotice gate={gate} /> : <section className="mt-5 flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 sm:p-7">
      <div><span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Sesi input dibuka</span><h2 className="mt-2 text-xl font-semibold text-slate-900">Siap mencatat capaian siswa?</h2><p className="mt-2 text-sm leading-7 text-slate-600">Formulir Tasmi’ tersedia selama sesi pengisian dibuka oleh Admin.</p></div>
      <Link href="/guru/input" prefetch={false} className="rounded-xl bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800">Input Tasmi’ baru</Link>
    </section>}
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white" aria-labelledby="latest-title">
      <div className="border-b border-slate-100 p-5 sm:p-6"><h2 id="latest-title" className="text-lg font-semibold text-slate-900">Data terbaru Anda</h2><p className="mt-1 text-xs leading-6 text-slate-500">Lima pengiriman terakhir, termasuk data yang menunggu verifikasi.</p></div>
      {loadError ? <p role="alert" className="p-6 text-sm leading-7 text-red-800">Data belum dapat dimuat. Muat ulang halaman untuk memeriksa pengiriman terakhir sebelum mengirim ulang.</p> : !records.length ? <div className="p-7"><p className="text-sm font-semibold text-slate-700">Belum ada data Tasmi’</p><p className="mt-2 text-sm leading-7 text-slate-500">Data siswa yang Anda kirim akan tampil di sini.</p></div> : <ul className="divide-y divide-slate-100">{records.map((record) => <li key={record.id} className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="break-words text-sm font-semibold text-slate-900">{record.student_name}</h3><p className="mt-1 text-xs leading-6 text-slate-500">{displayTasmiDate(record.tasmi_date)} · {record.tasmi_time.slice(0, 5)} WIB</p><p className="text-xs leading-6 text-slate-500">{record.is_mutqin ? "Mutqin · " : ""}Juz {record.juz_details.join(", ")}</p></div>
        <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${record.status === "telah_tertasmi" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{record.status === "telah_tertasmi" ? "Telah Tertasmi" : "Menunggu verifikasi"}</span>
        </div>
        <p className="mt-4 text-xs font-medium text-slate-500">Nilai yang Anda input</p>
        <dl aria-label={`Nilai Tasmi’ ${record.student_name}`} className="mt-2 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-4">
          {SCORE_FIELDS.map(({ key, label }) => <div key={key} className="min-w-0"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 text-sm font-semibold tabular-nums text-slate-900">{record[key]}</dd></div>)}
        </dl>
      </li>)}</ul>}
    </section>
  </>;
}
