"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import type { MonitoringRecord } from "@/lib/admin/monitoring-types";
import type { CertificateModel } from "@/lib/certificates/model";
import type { PaperSize } from "@/types/database";
import { CertificateSheet } from "@/components/certificates/sheet";
import { PAPER_SIZES, certificateFilename } from "@/lib/certificates/presentation";
import { fitCertificateText, renderCertificatePdf } from "@/lib/certificates/pdf";
import { prepareCertificateExport, completeCertificateExport } from "../actions";
import type { CompleteCertificateRequest } from "@/lib/certificates/export";
import { CERTIFICATE_COLOR_MODES, certificateColorModeSchema, type CertificateColorMode } from "@/lib/certificates/color-mode";

const subscribeToHydration = () => () => undefined;
export function CertificatePreview({ model, record, settingsRevision, contentRevision, initialPaper, initialColorMode, initialLogoUrl, logoError }: {
  model: CertificateModel; record: Pick<MonitoringRecord, "id" | "student_name" | "tasmi_date" | "is_mutqin" | "updated_at">;
  settingsRevision: string; contentRevision: string; initialPaper: PaperSize; initialColorMode: CertificateColorMode; initialLogoUrl: string | null; logoError?: string;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const draft = useRef<{ request: CompleteCertificateRequest; url: string; filename: string; number: string } | null>(null);
  const [paper, setPaper] = useState<PaperSize>(initialPaper);
  const [colorMode, setColorMode] = useState<CertificateColorMode>(initialColorMode);
  const [scale, setScale] = useState(.7);
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
  const [pending, setPending] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [downloadFile, setDownloadFile] = useState<{ url: string; filename: string } | null>(null);
  const [layoutReady, setLayoutReady] = useState(false);
  const [issuance, setIssuance] = useState<{ contentRevision: string; number: string } | null>(null);
  const printModel = useMemo(() => ({ ...model, number: issuance?.contentRevision === contentRevision ? issuance.number : model.number }), [model, issuance, contentRevision]);
  const ready = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const size = PAPER_SIZES[paper];
  const widthPx = size.widthMm / 25.4 * 96;
  const heightPx = size.heightMm / 25.4 * 96;

  useEffect(() => {
    const target = viewport.current;
    if (!target) return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(1, Math.max(.15, entry.contentRect.width / widthPx))));
    observer.observe(target);
    return () => observer.disconnect();
  }, [widthPx]);

  useEffect(() => {
    let cancelled = false;
    const fit = async () => {
      await document.fonts.ready;
      await Promise.all([document.fonts.load('43px "Certificate Name"'), document.fonts.load('700 116px "Certificate Script"')]);
      if (cancelled || !sheet.current) return;
      const fits = fitCertificateText(sheet.current);
      setLayoutReady(fits);
      if (!fits) setError("Ada teks yang terlalu panjang. Periksa data siswa dan pengaturan sertifikat sebelum mengunduh.");
    };
    fit().catch(() => { if (!cancelled) setError("Font sertifikat belum dapat dimuat. Muat ulang halaman."); });
    return () => { cancelled = true; };
  }, [printModel, paper]);

  async function download() {
    if (inFlight.current || !sheet.current || !layoutReady) return;
    inFlight.current = true; setPending(true); setError(""); setNotice(""); setDownloadFile(null);
    try {
      if (!draft.current) {
        const checked = await prepareCertificateExport({ id: record.id, recordRevision: record.updated_at, settingsRevision, contentRevision });
        if (!checked.ready) throw new Error(checked.error ?? "Sesi tidak tersedia. Masuk kembali.");
        flushSync(() => {
          setLogoUrl(checked.logoUrl);
          setIssuance({ contentRevision, number: checked.number });
        });
        if (!fitCertificateText(sheet.current)) throw new Error("Teks sertifikat terlalu panjang. Periksa pengaturan.");
        const blob = await renderCertificatePdf(sheet.current, paper, { colorMode, convertCmyk: async (png) => {
          const response = await fetch(`/admin/sertifikat/${record.id}/warna-cmyk?paper=${paper}`, {
            method: "POST", headers: { "Content-Type": "image/png", "X-Certificate-Revision": record.updated_at },
            body: png, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(60_000),
          });
          if (!response.ok || !response.headers.get("content-type")?.startsWith("image/jpeg")) {
            const details = await response.json().catch(() => null);
            throw new Error(typeof details?.error === "string" ? details.error : "Konversi CMYK belum berhasil. Muat ulang preview dan coba kembali.");
          }
          return new Uint8Array(await response.arrayBuffer());
        } });
        const url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("PDF belum dapat dibaca."));
          reader.onerror = () => reject(new Error("PDF belum dapat dibaca."));
          reader.readAsDataURL(blob);
        });
        draft.current = { request: { id: record.id, recordRevision: record.updated_at, settingsRevision, contentRevision,
          requestId: crypto.randomUUID(), expectedSequence: checked.expectedSequence, sequenceEpoch: checked.sequenceEpoch },
          url, filename: certificateFilename(record, paper).replace(/\.pdf$/, `-${colorMode.toUpperCase()}.pdf`), number: checked.number };
        setAwaitingConfirmation(true);
      }
      const candidate = draft.current;
      const confirmed = await completeCertificateExport(candidate.request);
      if (!confirmed.committed) {
        if (!confirmed.retryable) { draft.current = null; setAwaitingConfirmation(false); setIssuance(null); }
        throw new Error(confirmed.error ?? "Nomor belum dikonfirmasi.");
      }
      setDownloadFile({ url: candidate.url, filename: candidate.filename });
      setNotice(`PDF ${paper} ${colorMode.toUpperCase()} siap. Nomor: ${candidate.number}. Penghitung berhasil diperbarui. Klik Unduh PDF untuk menyimpan.`);
      draft.current = null;
      setAwaitingConfirmation(false);
    } catch (caught) { if (!draft.current) setIssuance(null); setError(caught instanceof Error ? caught.message : "PDF belum berhasil dibuat. Muat ulang dan coba kembali."); }
    finally { inFlight.current = false; setPending(false); }
  }

  return <>
    <section className="mt-7 flex flex-wrap items-end justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-5" aria-label="Kontrol cetak">
      <div><label htmlFor="paper-size" className="block text-xs font-semibold text-slate-700">Ukuran kertas</label><select id="paper-size" value={paper} disabled={!ready || pending || awaitingConfirmation} onChange={(event) => { setPaper(event.target.value as PaperSize); setNotice(""); setDownloadFile(null); }} className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="A4">A4 · 210 × 297 mm</option><option value="F4">F4 · 210 × 330 mm</option></select></div>
      <div><label htmlFor="pdf-color-mode" className="block text-xs font-semibold text-slate-700">Mode warna PDF</label><select id="pdf-color-mode" value={colorMode} disabled={!ready || pending || awaitingConfirmation} onChange={(event) => { setColorMode(certificateColorModeSchema.parse(event.target.value)); if (layoutReady) setError(""); setNotice(""); setDownloadFile(null); }} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">{CERTIFICATE_COLOR_MODES.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}</select></div>
      <div className="flex flex-wrap items-center gap-4"><Link href="/admin/sertifikat/pengaturan" className="text-sm font-semibold text-emerald-800 underline underline-offset-4">Pengaturan sertifikat</Link><button type="button" onClick={download} disabled={!ready || !layoutReady || pending || Boolean(logoError)} className="rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-50">{pending ? "Menyiapkan PDF…" : "Buat PDF · 300 dpi"}</button></div>
    </section>
    <p className="mt-3 text-xs leading-6 text-slate-500">Penghitung naik setelah PDF berhasil dibuat. Setiap pembuatan ulang memakai nomor berikutnya; bulan Romawi dan tahun mengikuti waktu pembuatan PDF dalam WIB.</p>
    <p className="mt-2 text-xs leading-6 text-slate-500">Preview layar tetap RGB. Mode CMYK memakai profil cetak umum; hasil warna dapat berbeda sesuai printer, tinta, dan kertas. Untuk percetakan, ikuti profil yang diminta operator.</p>
    {logoError && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-900">{logoError} Perbaiki logo sebelum mengunduh PDF.</p>}
    {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm leading-7 text-red-800">{error}</p>}
    {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">{notice}</p>}
    {downloadFile && <a href={downloadFile.url} download={downloadFile.filename} className="mt-4 inline-block rounded-xl border border-emerald-700 bg-white px-5 py-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-50">Unduh PDF {paper} · {colorMode.toUpperCase()}</a>}
    <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-[#e7e9e2] p-3 sm:p-6"><div ref={viewport} className="mx-auto w-full max-w-[794px] overflow-hidden" style={{ height: heightPx * scale }}><div style={{ width: widthPx, height: heightPx, transform: `scale(${scale})`, transformOrigin: "top left" }}><CertificateSheet model={printModel} paper={paper} logoUrl={logoUrl} sheetRef={sheet} /></div></div></div>
    <p className="mt-4 text-xs leading-6 text-slate-500">Preview disesuaikan dengan layar. PDF tetap satu halaman berukuran {paper}, dengan tanggal Hijriyah kalender Umm al-Qura. {initialLogoUrl ? "Logo memakai aset sekolah yang diunggah." : "Logo bawaan memakai file logo sekolah yang disediakan."}</p>
  </>;
}

