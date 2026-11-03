"use client";

import { useActionState, useState } from "react";
import { signIn } from "./actions";
import type { LoginState } from "@/lib/auth/validation";

const initialState: LoginState = { error: "" };
const inputClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-3 focus:ring-emerald-700/10 disabled:bg-slate-50";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initialState);
  const [identifier, setIdentifier] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={action} className="mt-8 space-y-5" aria-busy={pending}>
      <div>
        <label htmlFor="identifier" className="text-sm font-semibold text-slate-700">Email atau username</label>
        <input
          id="identifier" name="identifier" type="text" autoComplete="username"
          autoCapitalize="none" spellCheck={false} required maxLength={254}
          value={identifier} onChange={(event) => setIdentifier(event.target.value)}
          placeholder="Masukkan akun Anda" className={inputClass} disabled={pending}
          aria-invalid={Boolean(state.fieldErrors?.identifier)} aria-describedby="identifier-error"
        />
        <p id="identifier-error" className="mt-1 text-sm text-red-700">{state.fieldErrors?.identifier?.[0]}</p>
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-semibold text-slate-700">Kata sandi</label>
        <div className="relative">
          <input
            id="password" name="password" type={showPassword ? "text" : "password"}
            autoComplete="current-password" required maxLength={1024} disabled={pending}
            placeholder="Masukkan kata sandi" className={`${inputClass} pr-24`}
            aria-invalid={Boolean(state.fieldErrors?.password)} aria-describedby="password-error"
          />
          <button
            type="button" onClick={() => setShowPassword((value) => !value)} disabled={pending}
            aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
            aria-pressed={showPassword} className="absolute right-3 top-5 rounded px-1 py-1 text-xs font-semibold text-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >{showPassword ? "Sembunyikan" : "Tampilkan"}</button>
        </div>
        <p id="password-error" className="mt-1 text-sm text-red-700">{state.fieldErrors?.password?.[0]}</p>
      </div>
      {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{state.error}</p>}
      <button type="submit" disabled={pending} className="w-full rounded-xl bg-emerald-900 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-70">
        {pending ? "Memeriksa akun…" : "Masuk ke Tasmi Fila"}
      </button>
      <p className="text-center text-xs leading-6 text-slate-500">Belum memiliki akun atau lupa kata sandi?<br />Hubungi administrator sekolah.</p>
    </form>
  );
}
