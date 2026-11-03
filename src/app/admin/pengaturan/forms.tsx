"use client";

import { useActionState } from "react";
import type { MasterFormState } from "@/lib/admin/master-validation";
import { setInputSessionAction } from "./actions";

const initialState: MasterFormState = {};

export function InputSessionForm({ isActive }: { isActive: boolean }) {
  const [state, action, pending] = useActionState(setInputSessionAction, initialState);
  return <form action={action} className="mt-7 space-y-4" aria-busy={pending}>
    <input type="hidden" name="is_input_session_active" value={isActive ? "false" : "true"} />
    <button type="submit" disabled={pending} className={`w-full rounded-xl px-5 py-3 text-sm font-semibold text-white transition focus-visible:outline-2 focus-visible:outline-offset-3 disabled:cursor-wait disabled:opacity-60 sm:w-auto ${isActive ? "bg-rose-700 hover:bg-rose-800 focus-visible:outline-rose-700" : "bg-emerald-900 hover:bg-emerald-800 focus-visible:outline-emerald-700"}`}>
      {pending ? "Menyimpan status sesi…" : isActive ? "Tutup sesi input Guru" : "Buka sesi input Guru"}
    </button>
    {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">{state.error}</p>}
    {state.success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">{state.success}</p>}
  </form>;
}
