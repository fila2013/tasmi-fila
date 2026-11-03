"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { resetCertificateCounterAction } from "../actions";

const subscribe = () => () => undefined;
export function ResetCounter({ sequence, epoch }: { sequence: number; epoch: string }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const available = Number.isInteger(sequence) && sequence >= 0 && typeof epoch === "string";
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId(); const inputId = useId();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (open) { dialog.current?.showModal(); cancel.current?.focus(); }
    else dialog.current?.close();
  }, [open]);
  function close() { if (!busyRef.current) { setOpen(false); trigger.current?.focus(); } }
  async function reset() {
    if (busyRef.current || confirmation !== "RESET NOMOR") return;
    busyRef.current = true; setPending(true); setError("");
    try {
      const result = await resetCertificateCounterAction({ expectedSequence: sequence, sequenceEpoch: epoch, confirmation });
      if (result.success) { setNotice(result.success); setOpen(false); trigger.current?.focus(); router.refresh(); }
      else setError(result.error ?? "Reset belum berhasil.");
    } catch { setError("Konfirmasi reset belum diterima. Muat ulang pengaturan untuk memeriksa hasil."); }
    finally { busyRef.current = false; setPending(false); }
  }
  return <div className="mt-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs leading-6 text-slate-600">{available ? `Nomor terakhir: ${sequence}. Berikutnya: ${sequence < 2147483647 ? sequence + 1 : "batas tercapai"}.` : "Jalankan migrasi penghitung sertifikat terlebih dahulu."}</p>
      <button ref={trigger} type="button" disabled={!ready || !available} onClick={() => { setConfirmation(""); setError(""); setNotice(""); setOpen(true); }} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">Reset Nomor</button>
    </div>
    {notice && <p role="status" className="mt-2 text-xs leading-6 text-emerald-800">{notice}</p>}
    <dialog ref={dialog} aria-labelledby={titleId} onClose={close} onCancel={(event) => { if (busyRef.current) event.preventDefault(); }} className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/50">
      <h2 id={titleId} className="text-xl font-bold text-slate-900">Reset nomor sertifikat?</h2>
      <p className="mt-4 text-sm leading-7 text-slate-600">Penghitung global saat ini <strong>{sequence}</strong> akan menjadi <strong>0</strong>. PDF berikutnya dimulai dari <strong>1</strong>. PDF lama tetap sama, sehingga nomor urut lama dapat terpakai kembali.</p>
      <p className="mt-2 text-sm leading-7 text-slate-600">PDF yang sedang diproses sebelum reset harus dibuat ulang.</p>
      <label htmlFor={inputId} className="mt-4 block text-sm font-semibold text-slate-800">Ketik RESET NOMOR untuk mengonfirmasi</label>
      <input id={inputId} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} autoComplete="off" spellCheck={false} disabled={pending} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm" />
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm leading-6 text-red-800">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <button ref={cancel} type="button" disabled={pending} onClick={close} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Batal</button>
        <button type="button" disabled={pending || confirmation !== "RESET NOMOR"} onClick={() => void reset()} className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Mereset…" : "Ya, reset ke 0"}</button>
      </div>
    </dialog>
  </div>;
}
