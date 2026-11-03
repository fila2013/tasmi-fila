import { PAPER_SIZES } from "./presentation";
import type { PaperSize } from "@/types/database";

export const CERTIFICATE_DPI = 300;
export function certificatePixels(paper: PaperSize) {
  if (!Object.hasOwn(PAPER_SIZES, paper)) throw new Error("Ukuran kertas tidak valid.");
  const size = PAPER_SIZES[paper];
  if (!size) throw new Error("Ukuran kertas tidak valid.");
  return { width: Math.round(size.widthMm / 25.4 * CERTIFICATE_DPI), height: Math.round(size.heightMm / 25.4 * CERTIFICATE_DPI) };
}

/** Browser-only capture is loaded on demand. No screenshot is sent to a server. */
export async function renderCertificatePdf(sheet: HTMLElement, paper: PaperSize) {
  const size = PAPER_SIZES[paper];
  const pixels = certificatePixels(paper);
  await document.fonts.ready;
  await Promise.all([
    document.fonts.load('43px "Certificate Name"'),
    document.fonts.load('700 116px "Certificate Script"'),
    ...Array.from(sheet.querySelectorAll("img")).map(async (image) => {
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 4096 || image.naturalHeight > 4096 || image.naturalWidth * image.naturalHeight > 8_000_000) {
        throw new Error("Gambar sertifikat tidak dapat dimuat atau ukurannya terlalu besar.");
      }
    }),
  ]);
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const targetCanvas = document.createElement("canvas");
  targetCanvas.width = pixels.width; targetCanvas.height = pixels.height;
  const canvas = await html2canvas(sheet, {
    canvas: targetCanvas,
    backgroundColor: "#ffffff", scale: CERTIFICATE_DPI / 96,
    width: size.widthMm / 25.4 * 96, height: size.heightMm / 25.4 * 96,
    scrollX: 0, scrollY: 0, useCORS: true, allowTaint: false,
    logging: false, imageTimeout: 15000,
    onclone: (doc, element) => {
      // Move only the cloned sheet outside responsive scaling/overflow containers.
      doc.body.appendChild(element);
      Object.assign(element.style, { position: "fixed", left: "0", top: "0", margin: "0", transform: "none" });
      // Tailwind's block img reset breaks html2canvas's inline-image font baseline probe.
      const baselineStyle = doc.createElement("style");
      baselineStyle.textContent = "img { display: inline-block !important; }";
      doc.head.appendChild(baselineStyle);
    },
  });
  try {
    if (Math.abs(canvas.width - pixels.width) > 1 || Math.abs(canvas.height - pixels.height) > 1) throw new Error("Resolusi PDF belum sesuai. Muat ulang preview.");
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [size.widthMm, size.heightMm], compress: true });
    pdf.setProperties({ title: "Sertifikat Tasmi’", subject: `Sertifikat ${paper}`, creator: "Tasmi Fila" });
    pdf.addImage(canvas, "PNG", 0, 0, size.widthMm, size.heightMm, undefined, "FAST");
    return pdf.output("blob");
  } finally { canvas.width = 0; canvas.height = 0; }
}

/** Returns the too-long fields instead of silently clipping them in a certificate. */
export function fitCertificateText(sheet: HTMLElement): boolean {
  let fits = true;
  sheet.querySelectorAll<HTMLElement>("[data-fit-text]").forEach((element) => {
    const original = Number(element.dataset.originalFont || parseFloat(getComputedStyle(element).fontSize));
    element.dataset.originalFont = String(original);
    element.style.fontSize = `${original}px`;
    const name = element.dataset.fitMode === "name";
    const box = element.dataset.fitMode === "box";
    if (name) element.style.whiteSpace = "normal";
    let current = original;
    const overflows = () => element.scrollWidth > element.clientWidth + 1 || (name && element.scrollHeight > 56) || (box && element.scrollHeight > element.clientHeight + 1);
    while (overflows() && current > (name ? 12 : box ? 11 : 8)) {
      current -= .5; element.style.fontSize = `${current}px`;
    }
    if (overflows()) fits = false;
  });
  return fits;
}
