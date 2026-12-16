"use client";

import { useActionState, useRef } from "react";
import type { CertificateSettings, CertificateSettingsState } from "@/lib/certificates/settings-validation";
import { saveCertificateSettingsAction } from "../actions";
import { ResetCounter } from "./reset-counter";
import { CERTIFICATE_COLOR_MODES } from "@/lib/certificates/color-mode";

const fields = [
  { key: "school_name", label: "Nama sekolah", max: 150 },
  { key: "school_tagline", label: "Slogan sekolah (opsional)", max: 150 },
  { key: "certificate_number_prefix", label: "Nomor surat (bagian tengah)", max: 100 },
  { key: "certificate_city", label: "Kota penerbitan", max: 100 },
  { key: "headmaster_name", label: "Nama kepala sekolah", max: 150 },
  { key: "headmaster_nik", label: "NIK kepala sekolah", max: 50 },
  { key: "quran_coordinator_name", label: "Nama koordinator Al-Qur’an", max: 150 },
  { key: "quran_coordinator_nik", label: "NIK koordinator Al-Qur’an", max: 50 },
] as const;

export function CertificateSettingsForm({ settings, hasLogo, canSaveColorMode }: { settings: CertificateSettings; hasLogo: boolean; canSaveColorMode: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (previous: CertificateSettingsState, form: FormData) => {
    // Omit the browser's empty multipart File placeholder when no image is selected.
    const selectedLogo = formRef.current?.querySelector<HTMLInputElement>('input[name="logo"]');
    if (!selectedLogo?.files?.length) form.delete("logo");
    const result = await saveCertificateSettingsAction(previous, form);
    if (result.success && formRef.current) {
      const logo = formRef.current.elements.namedItem("logo");
      const remove = formRef.current.elements.namedItem("remove_logo");
      if (logo instanceof HTMLInputElement) logo.value = "";
      if (remove instanceof HTMLInputElement) remove.checked = false;
    }
    return result;
  }, {});
  return <form ref={formRef} action={action} aria-busy={pending} className="mt-7 space-y-7">
    <input type="hidden" name="expected_updated_at" value={settings.updated_at} />
    {state.error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm leading-7 text-red-800">{state.error}</p>}
    {state.success && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">{state.success}</p>}
    {state.fieldErrors?.expected_updated_at && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Muat ulang untuk memperoleh revisi pengaturan terbaru.</p>}
    <fieldset disabled={pending} className="space-y-6"><legend className="mb-5 text-lg font-semibold text-slate-900">Identitas & penandatangan</legend>
      <div className="grid gap-5 sm:grid-cols-2">{fields.map(({ key, label, max }) => <div key={key}><label htmlFor={key} className="block text-sm font-medium text-slate-700">{label}</label><input id={key} name={key} defaultValue={settings[key]} placeholder={key === "certificate_number_prefix" ? "/STT/421.2-SDIT FILA/" : undefined} required={key !== "school_tagline"} maxLength={max} aria-invalid={Boolean(state.fieldErrors?.[key])} aria-describedby={[key === "certificate_number_prefix" ? "certificate-number-help" : "", state.fieldErrors?.[key] ? `${key}-error` : ""].filter(Boolean).join(" ") || undefined} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-emerald-700" />{state.fieldErrors?.[key] && <p id={`${key}-error`} role="alert" className="mt-2 text-xs leading-6 text-red-700">{state.fieldErrors[key]?.join(" ")}</p>}{key === "certificate_number_prefix" && <ResetCounter sequence={settings.current_certificate_sequence} epoch={settings.certificate_sequence_epoch} />}</div>)}</div>
      <p id="certificate-number-help" className="text-xs leading-6 text-slate-500">Isi hanya bagian tengah, misalnya /STT/421.2-SDIT FILA/. Penghitung bertambah setelah PDF berhasil dibuat, termasuk setiap pembuatan ulang. Bulan Romawi dan tahun mengikuti waktu klik dalam WIB. Contoh hasil: 1/STT/421.2-SDIT FILA/VI/2026.</p>
    </fieldset>
    <fieldset disabled={pending} className="rounded-xl border border-slate-200 bg-slate-50 p-5"><legend className="px-1 text-sm font-semibold text-slate-800">Logo & ukuran cetak</legend>
      <label htmlFor="logo" className="block text-sm font-medium text-slate-700">Unggah logo sekolah atau gabungan tiga logo</label><input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="logo-help logo-error" className="mt-3 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-100 file:px-4 file:py-2 file:font-semibold file:text-emerald-900" />
      <p id="logo-help" className="mt-3 text-xs leading-6 text-slate-500">PNG transparan dianjurkan. PNG/JPEG/WebP maksimal 2 MiB, 4096 piksel per sisi, dan 8 juta piksel. Logo akan disimpan privat di Supabase Storage. Kosongkan untuk mempertahankan logo saat ini.</p>
      {state.fieldErrors?.logo && <p id="logo-error" role="alert" className="mt-3 text-xs leading-6 text-red-700">{state.fieldErrors.logo.join(" ")}</p>}
      {hasLogo && <label className="mt-4 flex items-start gap-3 text-sm leading-6 text-slate-700"><input type="checkbox" name="remove_logo" className="mt-1 accent-emerald-800" />Gunakan kembali logo bawaan sekolah</label>}
      <label htmlFor="default-paper" className="mt-6 block text-sm font-medium text-slate-700">Ukuran kertas bawaan</label><select id="default-paper" name="paper_size" defaultValue={settings.paper_size} className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="A4">A4 · 210 × 297 mm</option><option value="F4">F4 · 210 × 330 mm</option></select>
      {state.fieldErrors?.paper_size && <p role="alert" className="mt-2 text-xs text-red-700">{state.fieldErrors.paper_size.join(" ")}</p>}
      <label htmlFor="default-color-mode" className="mt-6 block text-sm font-medium text-slate-700">Mode warna PDF bawaan</label>
      <select id="default-color-mode" name="certificate_color_mode" defaultValue={settings.certificate_color_mode} disabled={!canSaveColorMode} aria-describedby="color-mode-help" className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm disabled:bg-slate-100 sm:w-auto">{CERTIFICATE_COLOR_MODES.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}</select>
      <p id="color-mode-help" className="mt-2 text-xs leading-6 text-slate-500">{canSaveColorMode
        ? "Bisa diganti lagi sebelum membuat PDF di halaman preview. Untuk percetakan, sesuaikan dengan profil yang diminta operator. Preview layar tetap RGB."
        : "PDF memakai RGB sebagai bawaan. Anda tetap bisa memilih RGB atau CMYK di preview. Untuk menyimpan mode bawaan sekolah, jalankan migrasi 20261214000100_certificate_color_mode.sql."}</p>
      {state.fieldErrors?.certificate_color_mode && <p role="alert" className="mt-2 text-xs text-red-700">{state.fieldErrors.certificate_color_mode.join(" ")}</p>}
    </fieldset>
    <button type="submit" disabled={pending} className="rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-50">{pending ? "Menyimpan pengaturan…" : "Simpan pengaturan sertifikat"}</button>
  </form>;
}

