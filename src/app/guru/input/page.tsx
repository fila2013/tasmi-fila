import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { readInputGate } from "@/lib/tasmi/input-gate";
import { jakartaDateTime } from "@/lib/tasmi/presentation";
import { InputAccessNotice } from "@/components/guru/input-access";
import { TasmiInputForm } from "./form";
import { TasmiInputConfirmation } from "./confirmation";

export const metadata: Metadata = { title: "Input Tasmi’ | Tasmi Fila" };

export default async function TasmiInputPage() {
  await requireRole("guru");
  const client = await createClient();
  const gate = await readInputGate(client);
  const heading = <>
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Ruang Guru</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Input data Tasmi’</h1>
    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Catat capaian hafalan dan penilaian siswa. Data yang dikirim akan menunggu verifikasi Admin.</p>
  </>;
  if (gate !== "open") return <>{heading}<InputAccessNotice gate={gate} /></>;

  let classes: { id: string; name: string; color_code: string }[] = [];
  let loadError = false;
  try {
    const result = await client.from("classes").select("id, name, color_code").eq("is_active", true).order("name");
    loadError = Boolean(result.error);
    classes = result.data ?? [];
  } catch { loadError = true; }
  if (loadError) return <>{heading}<section role="alert" className="mt-8 max-w-3xl rounded-2xl border border-red-100 bg-red-50 p-7 text-sm leading-7 text-red-900">Daftar kelas belum dapat dimuat. Muat ulang halaman sebelum mengisi formulir.</section></>;
  if (!classes.length) return <>{heading}<section className="mt-8 max-w-3xl rounded-2xl border border-slate-200 bg-white p-7">
      <h2 className="text-lg font-semibold text-slate-900">Belum ada kelas aktif</h2>
      <p className="mt-3 text-sm leading-7 text-slate-500">Hubungi Admin untuk menambahkan atau mengaktifkan kelas sebelum mengisi data Tasmi’.</p>
      <Link href="/guru" className="mt-5 inline-block text-sm font-semibold text-emerald-800 underline underline-offset-4">Kembali ke dashboard</Link>
    </section></>;
  return <>{heading}<TasmiInputConfirmation><TasmiInputForm classes={classes} initialDateTime={jakartaDateTime()} /></TasmiInputConfirmation></>;
}
