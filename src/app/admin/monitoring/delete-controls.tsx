"use client";

import { useActionState, useEffect, useId, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { deleteDateAction, deleteRecordAction } from "./actions";
import { truncateTasmiAction } from "../pengaturan/actions";
import { displayTasmiDate } from "@/lib/tasmi/presentation";

type Target = { kind: "record"; id: string; updatedAt: string; name: string; date: string; time: string } | { kind: "date"; date: string } | { kind: "all" };
type DeleteState = { error?: string; success?: string; deletedCount?: number };
const subscribe = () => () => undefined;

function DeleteForm({ target, close, onDeleted, busyRef }: { target: Target; close: () => void; onDeleted: (message: string) => void; busyRef: RefObject<boolean> }) {
  const [confirmation, setConfirmation] = useState("");
  const inputId = useId();
  const [state, action, pending] = useActionState(async (_previous: DeleteState, formData: FormData) => {
    busyRef.current = true;
    try {
      const result = target.kind === "record" ? await deleteRecordAction({}, formData) : target.kind === "date" ? await deleteDateAction({}, formData) : await truncateTasmiAction({}, formData);
      if (result.success) { onDeleted(result.success); close(); }
      return result;
    } catch {
      return { error: "Hasil penghapusan belum dapat dipastikan. Tutup dialog dan muat ulang monitoring sebelum mencoba kembali." };
    } finally { busyRef.current = false; }
  }, {});
  return <form action={action} aria-busy={pending} className="mt-4 space-y-4">
    {target.kind === "record" ? <>
      <input type="hidden" name="id" value={target.id} /><input type="hidden" name="expected_updated_at" value={target.updatedAt} />
      <p className="break-words text-sm font-semibold text-slate-900">{target.name}</p>
      <p className="text-sm leading-7 text-slate-600">{displayTasmiDate(target.date)} · {target.time.slice(0, 5)} WIB. Catatan beserta nilainya akan dihapus dan sertifikatnya tidak lagi tersedia di aplikasi.</p>
    </> : target.kind === "date" ? <>
      <input type="hidden" name="date" value={target.date} />
      <p className="text-sm leading-7 text-slate-600">Seluruh catatan pada <strong>{displayTasmiDate(target.date)}</strong> akan dihapus, termasuk data yang sudah diverifikasi dan yang tidak tampil karena filter Guru, kelas, status, atau halaman.</p>
      <div><label htmlFor={inputId} className="text-sm font-semibold text-slate-800">Ketik tanggal <span className="font-mono">{target.date}</span> untuk mengonfirmasi</label>
        <input id={inputId} name="confirmation" type="text" autoComplete="off" spellCheck={false} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={pending} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm focus:outline-2 focus:outline-red-700" /></div>
    </> : <>
      <p className="text-sm leading-7 text-slate-600">Seluruh catatan Tasmi’ dari semua tanggal, Guru, kelas, dan status akan dihapus. Sertifikat yang bersumber dari catatan tersebut tidak lagi tersedia di aplikasi.</p>
      <p className="text-sm leading-7 text-slate-600">Akun Guru, master kelas, dan pengaturan sistem tetap tersimpan.</p>
      <div><label htmlFor={inputId} className="text-sm font-semibold text-slate-800">Ketik <span className="font-mono">HAPUS SEMUA</span> untuk mengonfirmasi</label>
        <input id={inputId} name="confirmation" type="text" autoComplete="off" spellCheck={false} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={pending} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm focus:outline-2 focus:outline-red-700" /></div>
    </>}
    <p className="text-xs leading-6 text-red-800">Penghapusan tidak dapat dibatalkan melalui aplikasi.</p>
    {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm leading-6 text-red-800">{state.error}</p>}
    <div className="flex flex-wrap justify-end gap-3 pt-2">
      <button type="button" onClick={close} disabled={pending} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">Batal</button>
      <button type="submit" disabled={pending || (target.kind === "date" && confirmation !== target.date) || (target.kind === "all" && confirmation !== "HAPUS SEMUA")} className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50">{pending ? "Menghapus…" : target.kind === "record" ? "Hapus catatan" : target.kind === "date" ? "Hapus semua pada tanggal ini" : "Hapus seluruh data sekarang"}</button>
    </div>
  </form>;
}

export function DeleteControl({ target, disabled = false, onDeleted }: { target: Target; disabled?: boolean; onDeleted?: (message: string) => void }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(false);
  const cancelFocus = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const titleId = useId();
  useEffect(() => {
    if (open) { dialog.current?.showModal(); cancelFocus.current?.focus(); }
    else dialog.current?.close();
  }, [open]);
  const close = () => setOpen(false);
  return <>
    <button type="button" disabled={!ready || disabled} onClick={() => { setNotice(""); setOpen(true); }} aria-label={target.kind === "record" ? `Hapus ${target.name}` : undefined} className={`${target.kind === "record" ? "mt-4 inline-flex items-center gap-2 px-3 py-2 text-xs" : "inline-flex items-center gap-2 px-4 py-3 text-sm"} rounded-lg border border-red-200 bg-white font-semibold text-red-800 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-40`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" /></svg>
      {target.kind === "record" ? "Hapus" : target.kind === "date" ? "Hapus Semua Data di Tanggal Ini" : "Hapus Seluruh Data Tasmi’"}
    </button>
    {notice && <p role="status" className="mt-3 text-sm leading-7 text-emerald-800">{notice}</p>}
    <dialog ref={dialog} aria-labelledby={titleId} onClose={close} onCancel={(event) => { if (busyRef.current) event.preventDefault(); }} className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/50 sm:p-7">
      <div className="flex items-start justify-between gap-3"><h2 id={titleId} className="text-xl font-bold text-slate-900">{target.kind === "record" ? "Hapus catatan Tasmi’?" : target.kind === "date" ? "Hapus data per tanggal?" : "Hapus seluruh data Tasmi’?"}</h2>
        <button ref={cancelFocus} type="button" aria-label="Tutup dialog penghapusan" onClick={() => { if (!busyRef.current) close(); }} className="rounded p-1 text-slate-500 focus:outline-2 focus:outline-red-700">✕</button>
      </div>
      {open && <DeleteForm target={target} busyRef={busyRef} close={close} onDeleted={(message) => { if (onDeleted) onDeleted(message); else setNotice(message); router.refresh(); }} />}
    </dialog>
  </>;
}
