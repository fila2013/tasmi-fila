"use client";

import { useActionState, useEffect, useId, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useRouter } from "next/navigation";
import type { MonitoringRecord } from "@/lib/admin/monitoring-types";
import type { ScheduleManagementState, SwapCandidate } from "@/lib/admin/schedule-management";
import { SWAP_PAGE_SIZE } from "@/lib/admin/schedule-management";
import { tasmiInputSchema } from "@/lib/tasmi/validation";
import { displayTasmiDate } from "@/lib/tasmi/presentation";
import { loadSwapCandidatesAction, swapSchedulesAction } from "./actions";

type FirstRecord = Pick<MonitoringRecord, "id" | "student_name" | "tasmi_date" | "tasmi_time" | "updated_at">;
type Candidates = { date: string; page: number; requestKey: number; records: SwapCandidate[]; total: number; error?: string };
const subscribe = () => () => undefined;
const fieldStyle = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-800 focus:outline-2 focus:outline-emerald-700 disabled:bg-slate-50";

function SwapForm({ first, close, busyRef, onSwapped }: { first: FirstRecord; close: () => void; busyRef: RefObject<boolean>; onSwapped: (message: string) => void }) {
  const router = useRouter();
  const [date, setDate] = useState(first.tasmi_date);
  const [page, setPage] = useState(1);
  const [requestKey, setRequestKey] = useState(0);
  const [loaded, setLoaded] = useState<Candidates | null>(null);
  const [chosen, setChosen] = useState("");
  const dateId = useId();
  const choiceId = useId();
  const validDate = tasmiInputSchema.shape.tasmi_date.safeParse(date).success;
  const current = loaded?.date === date && loaded.page === page && loaded.requestKey === requestKey;
  const selected = current && !loaded.error ? loaded.records.find((row) => row.id === chosen) : undefined;
  useEffect(() => {
    if (!tasmiInputSchema.shape.tasmi_date.safeParse(date).success) return;
    let active = true;
    void loadSwapCandidatesAction({ date, page, exclude_id: first.id }).then((result) => {
      if (active) setLoaded({ ...result, date, page, requestKey });
    }).catch(() => {
      if (active) setLoaded({ date, page, requestKey, total: 0, records: [], error: "Daftar siswa belum dapat dimuat. Coba muat ulang daftar." });
    });
    return () => { active = false; };
  }, [date, page, requestKey, first.id]);
  const [state, action, pending] = useActionState(async (_previous: ScheduleManagementState, formData: FormData) => {
    busyRef.current = true;
    try {
      const result = await swapSchedulesAction({}, formData);
      if (result.success) { onSwapped(result.success); close(); }
      return result;
    } catch { return { error: "Hasil pertukaran belum dapat dipastikan. Tutup dialog dan muat ulang monitoring sebelum mencoba kembali." }; }
    finally { busyRef.current = false; }
  }, {});
  function changePage(next: number) { setChosen(""); setLoaded(null); setPage(next); }
  return <form action={action} aria-busy={pending} className="mt-4 space-y-4">
    <input type="hidden" name="first_id" value={first.id} /><input type="hidden" name="first_updated_at" value={first.updated_at} />
    <input type="hidden" name="second_id" value={selected?.id ?? ""} /><input type="hidden" name="second_updated_at" value={selected?.updated_at ?? ""} />
    <p className="break-words text-sm leading-7 text-slate-700"><strong>{first.student_name}</strong><br />{displayTasmiDate(first.tasmi_date)} · {first.tasmi_time.slice(0, 5)} WIB</p>
    <fieldset disabled={pending} className="min-w-0 space-y-4">
      <legend className="sr-only">Pilih siswa pasangan pertukaran</legend>
      <div><label htmlFor={dateId} className="text-sm font-semibold text-slate-800">Tanggal jadwal siswa kedua</label><input id={dateId} type="date" min="1000-01-01" max="9999-12-31" value={date} onChange={(event) => { setLoaded(null); setChosen(""); setPage(1); setDate(event.target.value); }} className={fieldStyle} /></div>
      {!validDate ? <p className="text-sm text-slate-600">Pilih tanggal yang valid.</p> : !current ? <p role="status" className="text-sm text-slate-600">Memuat pilihan siswa…</p> : loaded.error ? <div><p role="alert" className="text-sm leading-6 text-red-800">{loaded.error}</p><button type="button" onClick={() => setRequestKey((key) => key + 1)} className="mt-2 text-sm font-semibold text-emerald-800 underline">Muat ulang daftar</button></div> : <>
        <div><label htmlFor={choiceId} className="text-sm font-semibold text-slate-800">Siswa kedua</label><select id={choiceId} value={chosen} onChange={(event) => setChosen(event.target.value)} className={fieldStyle}><option value="">Pilih siswa untuk bertukar jadwal</option>{loaded.records.map((row) => <option key={row.id} value={row.id}>{row.tasmi_time.slice(0, 5)} · {row.student_name} · {row.school_class?.name ?? "Kelas tidak tersedia"}</option>)}</select>
          {!loaded.records.length && <p className="mt-2 text-xs leading-6 text-slate-500">Tidak ada siswa lain pada halaman/tanggal ini. Pilih tanggal lain atau halaman sebelumnya.</p>}</div>
        {(page > 1 || loaded.total > SWAP_PAGE_SIZE) && <nav aria-label="Halaman pilihan siswa" className="flex items-center justify-between gap-2 text-xs">
          <button type="button" disabled={page === 1} onClick={() => changePage(page - 1)} className="rounded border border-slate-200 px-3 py-2 disabled:opacity-40">Sebelumnya</button>
          <span>Halaman {page} dari {Math.max(1, Math.ceil(loaded.total / SWAP_PAGE_SIZE))}</span>
          <button type="button" disabled={page * SWAP_PAGE_SIZE >= loaded.total} onClick={() => changePage(page + 1)} className="rounded border border-slate-200 px-3 py-2 disabled:opacity-40">Berikutnya</button>
        </nav>}
      </>}
    </fieldset>
    {selected && <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm leading-7 text-emerald-950">
      <p className="break-words"><strong>{first.student_name}</strong> → {displayTasmiDate(selected.tasmi_date)} · {selected.tasmi_time.slice(0, 5)} WIB</p>
      <p className="mt-2 break-words"><strong>{selected.student_name}</strong> → {displayTasmiDate(first.tasmi_date)} · {first.tasmi_time.slice(0, 5)} WIB</p>
    </div>}
    <p className="text-xs leading-6 text-slate-500">Tanggal dan jam kedua siswa ditukar bersama. Identitas siswa, Guru penginput, nilai, dan status verifikasi tetap tersimpan pada catatan masing-masing.</p>
    {state.error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm leading-6 text-red-800"><p>{state.error}</p><button type="button" onClick={() => { close(); router.refresh(); }} className="mt-2 font-semibold underline">Tutup dan muat ulang</button></div>}
    <div className="flex flex-wrap justify-end gap-3"><button type="button" disabled={pending} onClick={close} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">Batal</button><button type="submit" disabled={pending || !selected} className="rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50">{pending ? "Menukar jadwal…" : "Tukar kedua jadwal"}</button></div>
  </form>;
}

export function SwapControl({ record, onSwapped }: { record: FirstRecord; onSwapped: (message: string) => void }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<FirstRecord | null>(null);
  const titleId = useId();
  useEffect(() => { if (open) { dialog.current?.showModal(); closeButton.current?.focus(); } else dialog.current?.close(); }, [open]);
  const close = () => setOpen(false);
  return <>
    <button type="button" disabled={!ready} onClick={() => { setSnapshot({ ...record }); setOpen(true); }} aria-label={`Tukar jadwal ${record.student_name}`} className="mt-3 block rounded-lg border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-40">⇄ Tukar jadwal</button>
    <dialog ref={dialog} aria-labelledby={titleId} onClose={close} onCancel={(event) => { if (busyRef.current) event.preventDefault(); }} className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/50 sm:p-7">
      <div className="flex items-start justify-between gap-3"><h2 id={titleId} className="text-xl font-bold text-slate-900">Tukar jadwal Tasmi’</h2><button type="button" ref={closeButton} aria-label="Tutup dialog pertukaran" onClick={() => { if (!busyRef.current) close(); }} className="rounded p-1 text-slate-500 focus:outline-2 focus:outline-emerald-700">✕</button></div>
      {open && snapshot && <SwapForm first={snapshot} close={close} busyRef={busyRef} onSwapped={(message) => { onSwapped(message); router.refresh(); }} />}
    </dialog>
  </>;
}
