import { PAPER_SIZES } from "./presentation";
import type { PaperSize } from "@/types/database";
import { CERTIFICATE_DPI, certificatePixels } from "./raster";
import { certificateColorModeSchema, type CertificateColorMode } from "./color-mode";
export { CERTIFICATE_DPI, certificatePixels } from "./raster";

/** Embed the raster unchanged: decoding CMYK through a browser canvas would turn it back into RGB. */
export async function buildCertificatePdf(raster: HTMLCanvasElement | Uint8Array, paper: PaperSize, mode: CertificateColorMode = "rgb") {
  const validMode = certificateColorModeSchema.parse(mode);
  const pixels = certificatePixels(paper);
  const size = PAPER_SIZES[paper];
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [size.widthMm, size.heightMm], compress: true });
  if (validMode === "cmyk") {
    const image = pdf.getImageProperties(raster);
    if (image.fileType !== "JPEG" || image.colorSpace !== "DeviceCMYK" || image.width !== pixels.width || image.height !== pixels.height) {
      throw new Error("Hasil konversi belum berupa CMYK 300 dpi yang valid. PDF belum dibuat.");
    }
  }
  pdf.setProperties({ title: "Sertifikat Tasmi’", subject: `Sertifikat ${paper} ${validMode.toUpperCase()}`, creator: "Tasmi Fila" });
  pdf.addImage(raster, validMode === "cmyk" ? "JPEG" : "PNG", 0, 0, size.widthMm, size.heightMm, undefined, "FAST");
  return pdf.output("blob");
}

/** RGB stays in the browser; CMYK uses the authenticated application's converter. */
export async function renderCertificatePdf(sheet: HTMLElement, paper: PaperSize, options?: {
  colorMode: CertificateColorMode; convertCmyk: (png: Blob) => Promise<Uint8Array>;
}) {
  const mode = certificateColorModeSchema.parse(options?.colorMode ?? "rgb");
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
  const { default: html2canvas } = await import("html2canvas");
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
    if (mode === "cmyk") {
      if (!options?.convertCmyk) throw new Error("Konversi CMYK belum tersedia.");
      const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Gambar sertifikat belum dapat disiapkan.")), "image/png"));
      return await buildCertificatePdf(await options.convertCmyk(png), paper, mode);
    }
    return await buildCertificatePdf(canvas, paper, mode);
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
