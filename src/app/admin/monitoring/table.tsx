"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { MonitoringRecord, VerificationFormState } from "@/lib/admin/monitoring-types";
import { SCORE_FIELDS, scoreAverage, scorePredicate } from "@/lib/tasmi/validation";
import { displayTasmiDate } from "@/lib/tasmi/presentation";
import { verifyRecordAction } from "./actions";
import { DeleteControl } from "./delete-controls";
import { SwapControl } from "./swap-control";
import { EditNamesControl } from "./edit-names-control";
const subscribeToHydration = () => () => undefined;

function verificationDate(value: string | null) {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short",
  }).format(parsed) : "";
}

function VerifyForm({ record, onVerified }: { record: MonitoringRecord; onVerified: (message: string) => void }) {
  const [state, action, pending] = useActionState(async (previous: VerificationFormState, formData: FormData) => {
    const result = await verifyRecordAction(previous, formData);
    if (result.success) onVerified(`${record.student_name}: ${result.success}`);
    return result;
  }, {});
  return <form action={action} aria-busy={pending} className="mt-4 space-y-3">
    <input type="hidden" name="id" value={record.id} />
    <input type="hidden" name="expected_updated_at" value={record.updated_at} />
    <p className="text-xs leading-6 text-slate-600">Pastikan identitas, Juz, dan keempat nilai sudah benar sebelum memverifikasi.</p>
    {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs leading-6 text-red-800">{state.error}</p>}
    <button type="submit" disabled={pending} aria-label={`Verifikasi ${record.student_name}`} className="w-full rounded-lg bg-emerald-800 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-50">{pending ? "Memverifikasi…" : "Tandai Telah Tertasmi"}</button>
  </form>;
}

export function MonitoringTable({ records, startNumber, firstPageHref }: { records: MonitoringRecord[]; startNumber: number; firstPageHref: string }) {
  const [notice, setNotice] = useState("");
  const ready = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const groups = new Map<string, { record: MonitoringRecord; index: number }[]>();
  records.forEach((record, index) => {
    const entries = groups.get(record.tasmi_date) ?? [];
    entries.push({ record, index });
    groups.set(record.tasmi_date, entries);
  });
  return <>
    {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">{notice}</p>}
    {records.length > 0 && <p className="mb-3 text-xs leading-6 text-slate-500">Geser tabel untuk melihat kolom lainnya. Kolom tinjauan tetap tersedia di sisi kanan.</p>}
    {!records.length ? <div className="rounded-2xl border border-slate-200 bg-white p-7"><h3 className="font-semibold text-slate-800">Belum ada data pada halaman ini</h3><p className="mt-2 text-sm leading-7 text-slate-500">Ubah filter atau kembali ke halaman awal untuk melihat pengiriman yang tersedia.</p><Link href={firstPageHref} className="mt-4 inline-block text-sm font-semibold text-emerald-800 underline underline-offset-4">Halaman awal</Link></div> : <div role="region" aria-label="Tabel monitoring Tasmi’, geser horizontal untuk kolom lainnya" tabIndex={0} className="max-w-full overflow-x-auto rounded-2xl border border-slate-200 bg-white focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-700">
      <table className="w-full min-w-[1120px] border-collapse text-left text-sm">
        <caption className="sr-only">Data Tasmi’ siswa beserta nilai, Guru penginput, dan status verifikasi.</caption>
        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600"><tr>
          {["No", "Siswa & kelas", "Tanggal & waktu", "Capaian Juz", "Nilai", "Guru penginput", "Status", "Tinjauan"].map((title, index) => <th key={title} scope="col" className={`px-4 py-4 font-semibold ${index === 7 ? "sticky right-0 z-10 border-l border-slate-200 bg-slate-50" : ""}`}>{title}</th>)}
        </tr></thead>
        {Array.from(groups, ([date, entries]) => <tbody key={date} className="divide-y divide-slate-100">
          <tr><th scope="rowgroup" colSpan={8} className="border-y border-emerald-100 bg-emerald-50/70 px-4 py-3 text-sm font-semibold text-emerald-950">{new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "full" }).format(new Date(`${date}T12:00:00Z`))}</th></tr>
          {entries.map(({ record, index }) => {
          const average = scoreAverage(SCORE_FIELDS.map(({ key }) => record[key]));
          const verified = record.status === "telah_tertasmi";
          return <tr key={record.id} className="align-top hover:bg-slate-50/50">
            <td className="px-4 py-5 text-xs tabular-nums text-slate-400">{startNumber + index}</td>
            <td className="min-w-44 max-w-60 px-4 py-5"><p className="break-words font-semibold text-slate-900">{record.student_name}</p>{record.father_name?.trim() && <p data-father-name className="mt-1 break-words text-xs font-normal leading-6 text-slate-600">{record.father_name}</p>}<p className="mt-2 flex items-center gap-2 text-xs text-slate-500">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: record.school_class?.color_code ?? "#64748b" }} />{record.school_class?.name ?? "Kelas tidak tersedia"}
            </p>{record.school_class?.is_active === false && <span className="mt-1 block text-[11px] text-slate-400">Kelas nonaktif</span>}</td>
            <td className="whitespace-nowrap px-4 py-5 text-xs leading-6 text-slate-600">{displayTasmiDate(record.tasmi_date)}<br />{record.tasmi_time.slice(0, 5)} WIB</td>
            <td className="min-w-32 max-w-44 px-4 py-5"><p className="break-words text-xs leading-6 text-slate-700">Juz {record.juz_details.join(", ")}</p>{record.is_mutqin && <span className="mt-2 inline-block rounded-full bg-[#49501f]/10 px-2 py-1 text-[11px] font-semibold text-[#49501f]">Mutqin</span>}</td>
            <td className="min-w-36 px-4 py-5"><dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-xs">{SCORE_FIELDS.map(({ key, label }) => <div key={key} className="contents"><dt className="text-slate-500">{label}</dt><dd className="font-semibold tabular-nums text-slate-800">{record[key]}</dd></div>)}</dl><p className="mt-3 border-t border-slate-100 pt-2 text-[11px] font-semibold text-emerald-800">{scorePredicate(average) ?? "Nilai belum tersedia"}</p></td>
            <td className="min-w-40 max-w-52 px-4 py-5"><p className="break-words text-xs font-medium leading-6 text-slate-700">{record.teacher?.full_name ?? "Guru tidak tersedia"}</p>{record.teacher && <p className="mt-1 break-all text-[11px] text-slate-400">@{record.teacher.username}</p>}{record.teacher?.is_active === false && <span className="mt-1 block text-[11px] text-slate-400">Akun nonaktif</span>}</td>
            <td className="px-4 py-5"><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${verified ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{verified ? "Telah Tertasmi" : "Menunggu verifikasi"}</span>{verified && <p className="mt-2 text-[11px] leading-5 text-slate-400">{verificationDate(record.verified_at)} WIB</p>}</td>
            <td className="sticky right-0 z-10 min-w-52 max-w-72 border-l border-slate-100 bg-white px-4 py-5">{verified ? <Link href={`/admin/sertifikat/${record.id}`} aria-label={`Sertifikat ${record.student_name}`} className="inline-block rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Buat sertifikat →</Link> : <details>
              <summary aria-disabled={!ready} tabIndex={ready ? 0 : -1} className={`w-fit rounded text-xs font-semibold text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-700 ${ready ? "cursor-pointer" : "pointer-events-none opacity-50"}`}>{ready ? "Periksa data" : "Menyiapkan tinjauan…"}</summary>
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-6 text-slate-600"><p className="break-words font-semibold text-slate-800">{record.student_name}</p><p>{record.school_class?.name ?? "Kelas tidak tersedia"}</p><p>{displayTasmiDate(record.tasmi_date)} · {record.tasmi_time.slice(0, 5)} WIB</p><p className="mt-2 break-words">{record.is_mutqin ? "Mutqin, " : ""}Juz {record.juz_details.join(", ")}</p>
                <dl className="mt-2">{SCORE_FIELDS.map(({ key, label }) => <div key={key}><dt className="inline">{label}: </dt><dd className="inline">{record[key]} ({scorePredicate(record[key])})</dd></div>)}</dl>
                <VerifyForm record={record} onVerified={setNotice} />
              </div>
            </details>}{!verified && <p aria-disabled="true" className="mt-3 text-[11px] text-slate-400">Sertifikat tersedia setelah verifikasi.</p>}
              <SwapControl record={record} onSwapped={setNotice} />
              <EditNamesControl record={record} onSaved={setNotice} />
              <DeleteControl target={{ kind: "record", id: record.id, updatedAt: record.updated_at, name: record.student_name, date: record.tasmi_date, time: record.tasmi_time }} onDeleted={setNotice} />
            </td>
          </tr>;
        })}</tbody>)}
      </table>
    </div>}
  </>;
}
