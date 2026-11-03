"use client";

import { useActionState, useId, useState } from "react";
import type { Database } from "@/types/database";
import type { MasterFormState } from "@/lib/admin/master-validation";
import { createClassAction, updateClassAction, deleteClassAction } from "./actions";

type ClassRow = Database["public"]["Tables"]["classes"]["Row"];
const initialState: MasterFormState = {};
const inputClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-700 focus:ring-3 focus:ring-emerald-700/10 disabled:bg-slate-50";
const buttonClass = "rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-60";

function Feedback({ state }: { state: MasterFormState }) {
  return <>
    {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-800">{state.error}</p>}
    {state.success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm leading-6 text-emerald-900">{state.success}</p>}
  </>;
}

export function ClassForm({ existing }: { existing?: ClassRow }) {
  const prefix = useId();
  const [name, setName] = useState(existing?.name ?? "");
  const [color, setColor] = useState(existing?.color_code ?? "#0e7b28");
  const [isActive, setIsActive] = useState(existing?.is_active ?? true);
  const [state, action, pending] = useActionState(async (previous: MasterFormState, formData: FormData) => {
    const result = await (existing ? updateClassAction : createClassAction)(previous, formData);
    if (result.success && !existing) {
      setName("");
      setColor("#0e7b28");
      setIsActive(true);
    }
    return result;
  }, initialState);

  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      {existing && <input type="hidden" name="id" value={existing.id} />}
      <div>
        <label htmlFor={`${prefix}-name`} className="text-sm font-semibold text-slate-700">Nama kelas</label>
        <input id={`${prefix}-name`} name="name" required maxLength={100} placeholder="Contoh: Kelas 1"
          className={inputClass} disabled={pending} value={name} onChange={(event) => setName(event.target.value)}
          aria-invalid={Boolean(state.fieldErrors?.name)} aria-describedby={`${prefix}-name-error`} />
        <p id={`${prefix}-name-error`} className="mt-1 text-sm text-red-700">{state.fieldErrors?.name?.[0]}</p>
      </div>
      <div>
        <label htmlFor={`${prefix}-color`} className="text-sm font-semibold text-slate-700">Warna sertifikat</label>
        <div className="mt-2 flex items-center gap-3">
          <input type="color" id={`${prefix}-color-picker`} aria-label="Pilih warna kelas" value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#0e7b28"}
            disabled={pending} onChange={(event) => setColor(event.target.value)} className="h-11 w-12 cursor-pointer rounded-lg border border-slate-300 bg-white p-1 disabled:cursor-wait" />
          <input id={`${prefix}-color`} name="color_code" required maxLength={7} pattern="#[0-9a-fA-F]{6}"
            title="Kode HEX enam digit, misalnya #0e7b28" className={`${inputClass} mt-0 font-mono`} disabled={pending}
            value={color} onChange={(event) => setColor(event.target.value)} aria-invalid={Boolean(state.fieldErrors?.color_code)}
            aria-describedby={`${prefix}-color-error`} />
        </div>
        <p id={`${prefix}-color-error`} className="mt-1 text-sm text-red-700">{state.fieldErrors?.color_code?.[0]}</p>
      </div>
      <div>
        <label htmlFor={`${prefix}-active`} className="text-sm font-semibold text-slate-700">Status kelas</label>
        <select id={`${prefix}-active`} name="is_active" value={isActive ? "true" : "false"} disabled={pending}
          onChange={(event) => setIsActive(event.target.value === "true")} className={inputClass}
          aria-invalid={Boolean(state.fieldErrors?.is_active)} aria-describedby={`${prefix}-active-error`}>
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </select>
        <p id={`${prefix}-active-error`} className="mt-1 text-sm text-red-700">{state.fieldErrors?.is_active?.[0]}</p>
      </div>
      <Feedback state={state} />
      <button type="submit" disabled={pending} className={`${buttonClass} w-full`}>
        {pending ? "Menyimpan…" : existing ? "Simpan perubahan" : "Tambah kelas"}
      </button>
    </form>
  );
}

export function DeleteClassForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(deleteClassAction, initialState);
  return (
    <form action={action} aria-busy={pending} className="space-y-3"
      onSubmit={(event) => {
        if (!window.confirm(`Hapus ${name}? Kelas yang sudah digunakan pada data Tasmi’ tidak dapat dihapus.`)) event.preventDefault();
      }}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-700 disabled:cursor-wait disabled:opacity-60">
        {pending ? "Menghapus…" : "Hapus kelas"}
      </button>
      <Feedback state={state} />
    </form>
  );
}
