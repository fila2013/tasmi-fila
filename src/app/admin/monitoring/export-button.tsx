"use client";

import { useRef, useState, useSyncExternalStore } from "react";
const subscribeToHydration = () => () => undefined;

export function ExportButton({ url, disabled }: { url: string; disabled?: boolean }) {
  const ready = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function download() {
    if (inFlight.current || disabled) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(url, { cache: "no-store", credentials: "same-origin" });
      if (response.redirected || response.status === 401 || response.status === 403) {
        setError("Akses laporan tidak tersedia. Masuk kembali sebagai Admin aktif.");
        return;
      }
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(typeof result?.error === "string" ? result.error : "Unduhan belum berhasil. Silakan coba lagi.");
        return;
      }
      if (!response.headers.get("content-type")?.includes("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) {
        setError("File Excel belum tersedia. Muat ulang halaman dan periksa sesi akun Anda.");
        return;
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = response.headers.get("content-disposition")?.match(/filename="([a-zA-Z0-9_.-]+)"/)?.[1] ?? "tasmi-fila.xlsx";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setNotice("Unduhan Excel dimulai.");
    } catch {
      setError("Koneksi terputus saat menyiapkan laporan. Silakan coba lagi.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return <div className="max-w-xl">
    <button type="button" disabled={!ready || disabled || pending} onClick={download} className="rounded-xl bg-emerald-800 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">{pending ? "Menyiapkan Excel…" : "Ekspor ke Excel"}</button>
    {error && <p role="alert" className="mt-3 text-xs leading-6 text-red-800">{error}</p>}
    {notice && <p role="status" className="mt-3 text-xs leading-6 text-emerald-800">{notice}</p>}
  </div>;
}
