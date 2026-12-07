"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

/** A per-visit reminder. The form mounts only after the Guru confirms. */
export function TasmiInputConfirmation({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [leaving, startLeaving] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (confirmed) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    cancelRef.current?.focus();
    return () => dialog.close();
  }, [confirmed]);

  function returnToDashboard() {
    if (!leaving) startLeaving(() => router.replace("/guru"));
  }

  if (confirmed) return children;

  return <>
    <section className="mt-8 max-w-3xl rounded-2xl border border-slate-200 bg-white p-6">
      <p role="status" className="text-sm leading-7 text-slate-600">Konfirmasi pemberitahuan kepada wali kelas sebelum mengisi formulir Tasmi’.</p>
      <Link href="/guru" replace prefetch={false} className="mt-3 inline-block rounded text-sm font-semibold text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-emerald-700">Kembali ke dashboard</Link>
    </section>
    <dialog ref={dialogRef} aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={leaving}
      onCancel={(event) => { event.preventDefault(); returnToDashboard(); }}
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/50 sm:p-7">
      <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4"><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" d="M12 7v6m0 4h.01" /></svg>Sebelum mengisi data
      </span>
      <h2 id={titleId} className="mt-4 text-xl font-bold text-slate-900">Sudah dikabarkan melalui wali kelas?</h2>
      <div id={descriptionId} className="mt-3 space-y-3 text-sm leading-7 text-slate-600">
        <p>Pastikan Anda sudah berkoordinasi dengan wali kelas mengenai siswa yang akan Tasmi’.</p>
        <p>Minta wali kelas mengabarkan kepada orang tua dan memastikan <strong className="font-semibold text-slate-800">nama lengkap anak serta nama ayah</strong> ditulis dengan benar sebelum data diinput.</p>
      </div>
      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button ref={cancelRef} type="button" disabled={leaving} onClick={returnToDashboard} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-50">{leaving ? "Kembali ke dashboard…" : "Belum, kembali ke dashboard"}</button>
        <button type="button" disabled={leaving} onClick={() => setConfirmed(true)} className="rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-50">Sudah dikabarkan</button>
      </div>
    </dialog>
  </>;
}
