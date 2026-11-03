import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { ClassForm, DeleteClassForm } from "./forms";

type ClassRow = Database["public"]["Tables"]["classes"]["Row"];

export default async function ClassesPage() {
  await requireRole("admin");
  let classes: ClassRow[] = [];
  let loadError = false;
  try {
    const client = await createClient();
    const { data, error } = await client.from("classes").select("*").order("name");
    loadError = Boolean(error);
    classes = data ?? [];
  } catch {
    loadError = true;
  }

  return <>
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Master Data</p>
    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Data kelas</h1>
    <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-500">Kelola nama kelas dan warna bingkai sertifikat. Warna sertifikat Mutqin menggunakan hijau zaitun sesuai ketentuan sekolah.</p>
    <div className="mt-8 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-labelledby="classes-title">
        <div className="flex items-center justify-between border-b border-slate-100 p-5 sm:px-6">
          <h2 id="classes-title" className="text-base font-semibold text-slate-900">Daftar kelas</h2>
          {!loadError && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{classes.length} kelas</span>}
        </div>
        {loadError ? <p role="alert" className="m-5 rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-800">Data kelas belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.</p> :
          classes.length === 0 ? <p className="p-6 text-sm leading-7 text-slate-500">Belum ada kelas. Tambahkan kelas pertama melalui formulir di samping.</p> :
            <ul className="divide-y divide-slate-100">{classes.map((item) => <li key={item.id} className="p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="h-11 w-11 shrink-0 rounded-xl border border-black/5" style={{ backgroundColor: item.color_code }} />
                  <div>
                    <h3 className="font-semibold text-slate-900">{item.name}</h3>
                    <p className="mt-1 font-mono text-xs text-slate-500">{item.color_code}</p>
                  </div>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${item.is_active ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{item.is_active ? "Aktif" : "Nonaktif"}</span>
              </div>
              <details className="mt-4 rounded-xl border border-slate-200 p-3">
                <summary className="cursor-pointer rounded text-sm font-semibold text-emerald-900 focus-visible:outline-2 focus-visible:outline-emerald-700">Ubah kelas</summary>
                <div className="mt-4"><ClassForm existing={item} /></div>
              </details>
              <div className="mt-3"><DeleteClassForm id={item.id} name={item.name} /></div>
            </li>)}</ul>}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="add-class-title">
        <h2 id="add-class-title" className="text-base font-semibold text-slate-900">Tambah kelas</h2>
        <p className="mb-5 mt-2 text-xs leading-6 text-slate-500">Gunakan nama unik dan warna yang membedakan setiap kelas.</p>
        <ClassForm />
        <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-6 text-slate-500">Kelas yang sudah dipakai pada data Tasmi’ tetap disimpan. Pilih status Nonaktif untuk menghentikan penggunaannya.</p>
      </section>
    </div>
  </>;
}
