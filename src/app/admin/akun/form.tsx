"use client";

import { useActionState } from "react";
import type { AccountFormState } from "@/lib/admin/account-validation";
import { changePasswordAction } from "./actions";

const initialState: AccountFormState = {};
const inputClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-700 focus:ring-3 focus:ring-emerald-700/10 disabled:bg-slate-50";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, initialState);
  return <form action={action} className="mt-6 space-y-5" aria-busy={pending}>
    <div>
      <label htmlFor="current-password" className="text-sm font-semibold text-slate-700">Kata sandi saat ini</label>
      <input id="current-password" name="current_password" type="password" autoComplete="current-password"
        required maxLength={1024} disabled={pending} className={inputClass}
        aria-invalid={Boolean(state.fieldErrors?.current_password)} aria-describedby="current-password-error" />
      <p id="current-password-error" className="mt-1 text-sm text-red-700">{state.fieldErrors?.current_password?.[0]}</p>
    </div>
    <div>
      <label htmlFor="new-password" className="text-sm font-semibold text-slate-700">Kata sandi baru</label>
      <input id="new-password" name="new_password" type="password" autoComplete="new-password"
        required minLength={8} maxLength={72} disabled={pending} className={inputClass}
        aria-invalid={Boolean(state.fieldErrors?.new_password)} aria-describedby="new-password-help new-password-error" />
      <p id="new-password-help" className="mt-2 text-xs leading-6 text-slate-500">Minimal 8 karakter dan maksimal 72 byte UTF-8. Spasi termasuk bagian kata sandi.</p>
      <p id="new-password-error" className="mt-1 text-sm text-red-700">{state.fieldErrors?.new_password?.[0]}</p>
    </div>
    <div>
      <label htmlFor="confirm-password" className="text-sm font-semibold text-slate-700">Konfirmasi kata sandi baru</label>
      <input id="confirm-password" name="confirm_password" type="password" autoComplete="new-password"
        required minLength={8} maxLength={72} disabled={pending} className={inputClass}
        aria-invalid={Boolean(state.fieldErrors?.confirm_password)} aria-describedby="confirm-password-error" />
      <p id="confirm-password-error" className="mt-1 text-sm text-red-700">{state.fieldErrors?.confirm_password?.[0]}</p>
    </div>
    {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800">{state.error}</p>}
    {state.success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">{state.success}</p>}
    <button type="submit" disabled={pending} className="w-full rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-60 sm:w-auto">
      {pending ? "Memperbarui kata sandi…" : "Simpan kata sandi baru"}
    </button>
  </form>;
}
