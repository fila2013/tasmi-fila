import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { InputSessionForm } from "./forms";
import { DeleteControl } from "../monitoring/delete-controls";

export default async function SettingsPage() {
  await requireRole("admin");
  let isActive: boolean | null = null;
  let loadError = false;
  try {
    const client = await createClient();
    const { data, error } = await client.from("system_settings").select("id, is_input_session_active")
      .eq("id", 1).maybeSingle();
    loadError = Boolean(error);
    isActive = data?.is_input_session_active ?? null;
  } catch {
    loadError = true;
  }

  return <>
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Kontrol Sistem</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Pengaturan sesi</h1>
    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Tentukan kapan Guru dapat menambah dan memperbarui data Tasmi’ yang belum diverifikasi.</p>
    <section className="mt-8 max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8" aria-labelledby="session-title">
      <h2 id="session-title" className="text-lg font-semibold text-slate-900">Sesi pengisian data Guru</h2>
      {loadError ? <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-800">Pengaturan belum dapat dimuat. Muat ulang halaman sebelum mengubah status sesi.</p> :
        isActive === null ? <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">Pengaturan sistem tidak ditemukan. Jalankan seed database terlebih dahulu.</p> : <>
          <div className={`mt-5 rounded-xl border p-5 ${isActive ? "border-emerald-100 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${isActive ? "bg-emerald-600" : "bg-slate-400"}`} />
              <p className={`text-sm font-semibold ${isActive ? "text-emerald-900" : "text-slate-800"}`}>{isActive ? "Sesi input sedang dibuka" : "Sesi input sedang ditutup"}</p>
            </div>
            <p className="mt-2 text-sm leading-7 text-slate-600">{isActive ? "Guru dengan akun aktif dapat menambah data dan mengubah data miliknya yang masih berstatus pending." : "Guru tidak dapat menambah atau mengubah data Tasmi’. Data yang sudah tersimpan tetap tersedia untuk ditinjau."}</p>
          </div>
          <InputSessionForm isActive={isActive} />
          <p className="mt-5 text-xs leading-6 text-slate-500">Perubahan berlaku untuk seluruh Guru. Menutup sesi tidak menghapus data yang sudah masuk.</p>
        </>}
    </section>
    <section className="mt-6 max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8"><h2 className="text-lg font-semibold text-slate-900">Identitas sertifikat</h2><p className="mt-2 text-sm leading-7 text-slate-500">Kelola logo sekolah, nomor surat, penandatangan, dan ukuran kertas.</p><Link href="/admin/sertifikat/pengaturan" className="mt-4 inline-block text-sm font-semibold text-emerald-800 underline underline-offset-4">Buka pengaturan sertifikat →</Link></section>
    <section aria-labelledby="danger-title" className="mt-8 max-w-3xl rounded-2xl border border-red-200 bg-red-50/40 p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-red-700">Zona bahaya</p><h2 id="danger-title" className="mt-2 text-lg font-semibold text-red-950">Kosongkan seluruh data Tasmi’</h2>
      <p className="my-4 text-sm leading-7 text-slate-600">Menghapus semua catatan siswa dan nilainya, termasuk yang sudah terverifikasi. Konfirmasi HAPUS SEMUA wajib diketik sebelum tindakan dijalankan.</p>
      <DeleteControl target={{ kind: "all" }} />
    </section>
  </>;
}
