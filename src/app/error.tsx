"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8">
        <h1 className="text-xl font-semibold text-slate-900">Halaman belum dapat ditampilkan</h1>
        <p className="mt-3 text-sm leading-7 text-slate-600">Silakan coba kembali. Jika kendala berlanjut, hubungi administrator sekolah.</p>
        <button onClick={reset} className="mt-6 rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">Coba kembali</button>
      </section>
    </main>
  );
}
