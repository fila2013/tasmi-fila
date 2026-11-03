"use client";

import { useActionState, useState } from "react";
import { createTeacherAction, updateTeacherAction, resetTeacherPasswordAction, deleteTeacherAction } from "./actions";
import type { UserFormState } from "@/lib/admin/user-validation";

const initialState: UserFormState = {};
const inputClass = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-700 focus:ring-3 focus:ring-emerald-700/10 disabled:bg-slate-50";
const buttonClass = "rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-60";

function Feedback({ state }: { state: UserFormState }) {
  return <>
    {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{state.error}</p>}
    {state.success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">{state.success}</p>}
  </>;
}

function FieldError({ id, errors }: { id: string; errors?: string[] }) {
  return <p id={id} className="mt-1 text-xs leading-5 text-red-700">{errors?.[0]}</p>;
}

export function CreateTeacherForm() {
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [state, action, pending] = useActionState(async (previous: UserFormState, formData: FormData) => {
    const result = await createTeacherAction(previous, formData);
    if (result.success) { setFullName(""); setUsername(""); }
    return result;
  }, initialState);
  return (
    <form action={action} className="space-y-5" aria-busy={pending}>
      <fieldset disabled={pending} className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="teacher-name" className="text-sm font-medium text-slate-700">Nama lengkap Guru</label>
          <input id="teacher-name" name="full_name" value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={150} autoComplete="off" className={inputClass} aria-invalid={Boolean(state.fieldErrors?.full_name)} aria-describedby="create-name-error" />
          <FieldError id="create-name-error" errors={state.fieldErrors?.full_name} />
        </div>
        <div>
          <label htmlFor="teacher-username" className="text-sm font-medium text-slate-700">Username</label>
          <input id="teacher-username" name="username" value={username} onChange={(event) => setUsername(event.target.value)} required minLength={3} maxLength={50} autoComplete="off" autoCapitalize="none" spellCheck={false} className={inputClass} aria-invalid={Boolean(state.fieldErrors?.username)} aria-describedby="create-username-error username-hint" />
          <p id="username-hint" className="mt-1 text-xs leading-5 text-slate-500">3–50 karakter. Contoh: guru.ahmad</p>
          <FieldError id="create-username-error" errors={state.fieldErrors?.username} />
        </div>
        <div>
          <label htmlFor="teacher-password" className="text-sm font-medium text-slate-700">Kata sandi awal</label>
          <input id="teacher-password" name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" className={inputClass} aria-invalid={Boolean(state.fieldErrors?.password)} aria-describedby="create-password-error password-hint" />
          <p id="password-hint" className="mt-1 text-xs leading-5 text-slate-500">Minimal 8 karakter.</p>
          <FieldError id="create-password-error" errors={state.fieldErrors?.password} />
        </div>
        <div className="sm:col-span-2">
          <p className="text-sm font-medium text-slate-700">Role</p>
          <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600">Guru</p>
        </div>
      </fieldset>
      <Feedback state={state} />
      <button disabled={pending} className={buttonClass}>{pending ? "Membuat akun…" : "Buat akun Guru"}</button>
    </form>
  );
}

export function EditTeacherForm({ teacher }: { teacher: { id: string; full_name: string; username: string; is_active: boolean } }) {
  const [fullName, setFullName] = useState(teacher.full_name);
  const [username, setUsername] = useState(teacher.username);
  const [isActive, setIsActive] = useState(teacher.is_active);
  const [state, action, pending] = useActionState(updateTeacherAction, initialState);
  const prefix = `edit-${teacher.id}`;
  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      <input type="hidden" name="id" value={teacher.id} />
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${prefix}-name`} className="text-sm font-medium text-slate-700">Nama lengkap</label>
          <input id={`${prefix}-name`} name="full_name" value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={150} className={inputClass} aria-invalid={Boolean(state.fieldErrors?.full_name)} aria-describedby={`${prefix}-name-error`} />
          <FieldError id={`${prefix}-name-error`} errors={state.fieldErrors?.full_name} />
        </div>
        <div>
          <label htmlFor={`${prefix}-username`} className="text-sm font-medium text-slate-700">Username</label>
          <input id={`${prefix}-username`} name="username" value={username} onChange={(event) => setUsername(event.target.value)} required minLength={3} maxLength={50} autoCapitalize="none" spellCheck={false} className={inputClass} aria-invalid={Boolean(state.fieldErrors?.username)} aria-describedby={`${prefix}-username-error`} />
          <FieldError id={`${prefix}-username-error`} errors={state.fieldErrors?.username} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${prefix}-active`} className="text-sm font-medium text-slate-700">Status akun</label>
          <select id={`${prefix}-active`} name="is_active" value={String(isActive)} onChange={(event) => setIsActive(event.target.value === "true")} className={inputClass}>
            <option value="true">Aktif</option><option value="false">Nonaktif</option>
          </select>
          <p className="mt-2 text-xs leading-5 text-slate-500">Akun nonaktif tidak dapat mengakses data aplikasi. Riwayat Tasmi’ tetap tersimpan.</p>
        </div>
      </fieldset>
      <Feedback state={state} />
      <button disabled={pending} className={buttonClass}>{pending ? "Menyimpan…" : "Simpan perubahan"}</button>
    </form>
  );
}

export function ResetTeacherPasswordForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(resetTeacherPasswordAction, initialState);
  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      <input type="hidden" name="id" value={id} />
      <div>
        <label htmlFor={`reset-${id}`} className="text-sm font-medium text-slate-700">Kata sandi baru</label>
        <input id={`reset-${id}`} name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" disabled={pending} className={inputClass} aria-invalid={Boolean(state.fieldErrors?.password)} aria-describedby={`reset-error-${id}`} />
        <FieldError id={`reset-error-${id}`} errors={state.fieldErrors?.password} />
      </div>
      <Feedback state={state} />
      <button disabled={pending} className={buttonClass}>{pending ? "Mengubah…" : "Reset kata sandi Guru"}</button>
    </form>
  );
}

export function DeleteTeacherForm({ id, username }: { id: string; username: string }) {
  const [state, action, pending] = useActionState(deleteTeacherAction, initialState);
  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      <input type="hidden" name="id" value={id} />
      <p className="text-sm leading-6 text-slate-600">Penghapusan akun tidak dapat dibatalkan. Guru dengan riwayat Tasmi’ harus dinonaktifkan, agar riwayat tetap tersedia.</p>
      <div>
        <label htmlFor={`delete-${id}`} className="text-sm font-medium text-slate-700">Ketik <span className="font-semibold">{username}</span> untuk menghapus</label>
        <input id={`delete-${id}`} name="confirm_username" required autoComplete="off" disabled={pending} className={inputClass} />
      </div>
      <Feedback state={state} />
      <button disabled={pending} className="rounded-xl border border-red-300 bg-white px-5 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-60">{pending ? "Menghapus…" : "Hapus akun Guru"}</button>
    </form>
  );
}
