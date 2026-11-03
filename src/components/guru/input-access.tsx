import Link from "next/link";
import type { InputGate } from "@/lib/tasmi/input-gate";

export function InputAccessNotice({ gate }: { gate: Exclude<InputGate, "open"> }) {
  const closed = gate === "closed";
  return <section className="mt-8 max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6 sm:p-8" aria-labelledby="input-access-title">
    <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-amber-900">{closed ? "Sesi input ditutup" : "Status sesi belum tersedia"}</span>
    <h2 id="input-access-title" className="mt-5 text-xl font-semibold text-slate-900">{closed ? "Sesi pengisian telah ditutup oleh Admin" : "Sesi pengisian belum dapat diperiksa"}</h2>
    <p className="mt-3 text-sm leading-7 text-slate-600">{closed ? "Formulir Tasmi’ dapat digunakan kembali setelah Admin membuka sesi. Data yang telah Anda kirim tetap tersimpan." : "Formulir dikunci sementara sampai status sesi berhasil dimuat. Muat ulang halaman atau hubungi Admin jika kendala berlanjut."}</p>
    <Link href="/guru" prefetch={false} className="mt-5 inline-block rounded-lg text-sm font-semibold text-emerald-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800">Kembali ke dashboard Guru</Link>
  </section>;
}
