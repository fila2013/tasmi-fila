"use client";

import { useActionState, useEffect, useId, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useRouter } from "next/navigation";
import type { MonitoringRecord } from "@/lib/admin/monitoring-types";
import { monitoringNamesSchema, type MonitoringNamesState } from "@/lib/admin/monitoring-names";
import { updateNamesAction } from "./actions";

type NameRecord = Pick<MonitoringRecord, "id" | "student_name" | "father_name" | "updated_at">;
const subscribe = () => () => undefined;
const fieldStyle = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-800 focus:outline-2 focus:outline-emerald-700 disabled:bg-slate-50";

function EditNamesForm({ record, busyRef, inputRef, close, onSaved }: {
  record: NameRecord; busyRef: RefObject<boolean>; inputRef: RefObject<HTMLInputElement | null>;
  close: () => void; onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const studentId = useId();
  const fatherId = useId();
  const [studentName, setStudentName] = useState(record.student_name);
  const [fatherName, setFatherName] = useState(record.father_name ?? "");
  const [state, action, pending] = useActionState(async (_previous: MonitoringNamesState, formData: FormData): Promise<MonitoringNamesState> => {
    const parsed = monitoringNamesSchema.safeParse({ student_name: formData.get("student_name"), father_name: formData.get("father_name") });
    if (!parsed.success) {
      const errors: MonitoringNamesState["fieldErrors"] = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "student_name" || issue.path[0] === "father_name") (errors[issue.path[0]] ??= []).push(issue.message);
      }
      return { error: "Periksa isian nama.", fieldErrors: errors };
    }
    busyRef.current = true;
    try {
      const result = await updateNamesAction({}, formData);
      if (result.success) { onSaved(result.success); close(); router.refresh(); }
      return result;
    } catch {
      return { error: "Hasil penyimpanan belum dapat dipastikan. Muat ulang monitoring untuk memeriksa nama sebelum mencoba kembali.", reloadRequired: true };
    } finally { busyRef.current = false; }
  }, {});
  return <form action={action} noValidate aria-busy={pending} className="mt-5 space-y-4">
    <input type="hidden" name="id" value={record.id} />
    <input type="hidden" name="expected_updated_at" value={record.updated_at} />
    <fieldset disabled={pending || state.reloadRequired} className="min-w-0 space-y-4">
      <legend className="sr-only">Nama siswa dan nama ayah</legend>
      <div>
        <label htmlFor={studentId} className="text-sm font-semibold text-slate-800">Nama Lengkap Siswa</label>
        <input ref={inputRef} id={studentId} name="student_name" type="text" required minLength={2} maxLength={150} value={studentName} onChange={(event) => setStudentName(event.target.value)} autoComplete="off" aria-invalid={Boolean(state.fieldErrors?.student_name)} aria-describedby={state.fieldErrors?.student_name ? `${studentId}-error` : undefined} className={fieldStyle} />
        {state.fieldErrors?.student_name && <p id={`${studentId}-error`} className="mt-2 text-xs leading-6 text-red-800">{state.fieldErrors.student_name.join(" ")}</p>}
      </div>
      <div>
        <label htmlFor={fatherId} className="text-sm font-semibold text-slate-800">Nama Ayah (Opsional)</label>
        <input id={fatherId} name="father_name" type="text" maxLength={150} value={fatherName} onChange={(event) => setFatherName(event.target.value)} autoComplete="off" aria-invalid={Boolean(state.fieldErrors?.father_name)} aria-describedby={`${fatherId}-help${state.fieldErrors?.father_name ? ` ${fatherId}-error` : ""}`} className={fieldStyle} />
        <p id={`${fatherId}-help`} className="mt-2 text-xs leading-6 text-slate-500">Kosongkan jika nama ayah tidak ingin dicantumkan.</p>
        {state.fieldErrors?.father_name && <p id={`${fatherId}-error`} className="mt-2 text-xs leading-6 text-red-800">{state.fieldErrors.father_name.join(" ")}</p>}
      </div>
    </fieldset>
    {state.error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-800">
      <p>{state.error}</p>{state.reloadRequired && <button type="button" onClick={() => { close(); router.refresh(); }} className="mt-2 font-semibold underline">Tutup dan muat ulang</button>}
    </div>}
    <div className="flex flex-wrap justify-end gap-3">
      <button type="button" disabled={pending} onClick={close} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">Batal</button>
      <button type="submit" disabled={pending || state.reloadRequired} className="rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50">{pending ? "Menyimpan…" : "Simpan Nama"}</button>
    </div>
  </form>;
}

export function EditNamesControl({ record, onSaved }: { record: NameRecord; onSaved: (message: string) => void }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const dialog = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [snapshot, setSnapshot] = useState<NameRecord | null>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    if (open) { dialog.current?.showModal(); inputRef.current?.focus(); }
    else dialog.current?.close();
  }, [open]);
  const close = () => setOpen(false);
  return <>
    <button type="button" disabled={!ready} aria-label={`Edit Nama ${record.student_name}`} onClick={() => { setSnapshot({ ...record }); setOpen(true); }} className="mt-3 flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-40">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="m16 4 4 4M4 20l4-1 12-12a2.83 2.83 0 0 0-4-4L4 15l-1 6 5-2" /></svg>Edit Nama
    </button>
    <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId} onClose={close} onCancel={(event) => { if (busyRef.current) event.preventDefault(); }} className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/50 sm:p-7">
      <div className="flex items-start justify-between gap-3"><h2 id={titleId} className="text-xl font-bold text-slate-900">Edit Nama</h2><button type="button" aria-label="Tutup dialog edit nama" onClick={() => { if (!busyRef.current) close(); }} className="rounded p-1 text-slate-500 focus:outline-2 focus:outline-emerald-700">✕</button></div>
      <p id={descriptionId} className="mt-2 text-sm leading-7 text-slate-500">Perbaiki penulisan nama siswa dan nama ayah.</p>
      {open && snapshot && <EditNamesForm record={snapshot} busyRef={busyRef} inputRef={inputRef} close={close} onSaved={onSaved} />}
    </dialog>
  </>;
}
