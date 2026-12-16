import { PAPER_SIZES } from "./presentation";
import type { PaperSize } from "@/types/database";

export const CERTIFICATE_DPI = 300;
export function certificatePixels(paper: PaperSize) {
  if (!Object.hasOwn(PAPER_SIZES, paper)) throw new Error("Ukuran kertas tidak valid.");
  const size = PAPER_SIZES[paper];
  return { width: Math.round(size.widthMm / 25.4 * CERTIFICATE_DPI), height: Math.round(size.heightMm / 25.4 * CERTIFICATE_DPI) };
}
