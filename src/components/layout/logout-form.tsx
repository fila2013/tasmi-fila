"use client";

import { useActionState } from "react";
import { signOut } from "@/app/login/actions";

export function LogoutForm() {
  const [state, action, pending] = useActionState(signOut, { error: "" });
  return (
    <form action={action} className="mt-4">
      <button type="submit" disabled={pending} className="w-full rounded-xl border border-white/20 px-4 py-2.5 text-left text-sm font-medium text-white/90 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 disabled:opacity-60">{pending ? "Keluar…" : "Keluar dari akun"}</button>
      {state.error && <p role="alert" className="mt-2 text-xs leading-5 text-amber-200">{state.error}</p>}
    </form>
  );
}
