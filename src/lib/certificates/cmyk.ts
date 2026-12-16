import sharp from "sharp";
import { z } from "zod";
import type { PaperSize } from "@/types/database";
import { certificatePixels } from "./raster";
import { certificateRevisionSchema } from "./settings-validation";

// Below common hosting request limits; bounded again while streaming, not just by a header.
export const MAX_CERTIFICATE_PNG_BYTES = 4 * 1024 * 1024;
const MAX_CERTIFICATE_PIXELS = 10_000_000;
const privateHeaders = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", Vary: "Cookie" };
class ImageRequestError extends Error {
  constructor(message: string, readonly status = 422) { super(message); }
}

export async function convertCertificatePngToCmyk(bytes: Uint8Array, paper: PaperSize): Promise<Uint8Array> {
  const pixels = certificatePixels(paper);
  if (!bytes.length || bytes.length > MAX_CERTIFICATE_PNG_BYTES) throw new ImageRequestError("Gambar sertifikat harus lebih dari 0 dan maksimal 4 MiB.", 413);
  if (![137,80,78,71,13,10,26,10].every((v, i) => bytes[i] === v)) throw new ImageRequestError("Gunakan gambar PNG sertifikat yang valid.");
  try {
    const image = sharp(bytes, { limitInputPixels: MAX_CERTIFICATE_PIXELS, failOn: "warning" }).timeout({ seconds: 20 });
    const metadata = await image.metadata();
    if (metadata.format !== "png" || (metadata.pages ?? 1) !== 1 || metadata.width !== pixels.width || metadata.height !== pixels.height) {
      throw new ImageRequestError("Ukuran gambar harus sesuai kertas A4/F4 pada 300 dpi.");
    }
    // LittleCMS applies libvips' bundled generic CMYK ICC profile to all pixels,
    // including the logo. No CSS filter or naive per-channel subtraction.
    const output = await image.flatten({ background: "#ffffff" }).withIccProfile("cmyk")
      .jpeg({ quality: 100, chromaSubsampling: "4:4:4" }).toBuffer();
    const result = await sharp(output).metadata();
    if (result.space !== "cmyk" || result.channels !== 4 || !result.icc?.length || result.width !== pixels.width || result.height !== pixels.height) throw new Error("Invalid CMYK output");
    return new Uint8Array(output);
  } catch (error) {
    if (error instanceof ImageRequestError) throw error;
    throw new ImageRequestError("Konversi CMYK belum berhasil. Periksa gambar/logo atau coba kembali.");
  }
}

async function readBoundedPng(request: Request) {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_CERTIFICATE_PNG_BYTES)) throw new ImageRequestError("Gambar sertifikat maksimal 4 MiB.", 413);
  if (!request.body) throw new ImageRequestError("Gambar sertifikat belum tersedia.", 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_CERTIFICATE_PNG_BYTES) { await reader.cancel(); throw new ImageRequestError("Gambar sertifikat maksimal 4 MiB.", 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

type Dependencies = {
  actor: { id?: unknown; role?: unknown; is_active?: unknown } | null;
  loadRecord: (id: string) => Promise<{ record: { status: string; updated_at: string } | null; error?: string }>;
  convert?: typeof convertCertificatePngToCmyk;
};
export async function certificateCmykResponse(request: Request, id: unknown, { actor, loadRecord, convert = convertCertificatePngToCmyk }: Dependencies): Promise<Response> {
  const fail = (error: string, status: number) => Response.json({ error }, { status, headers: privateHeaders });
  if (!actor) return fail("Sesi berakhir. Masuk kembali.", 401);
  if (actor.role !== "admin" || actor.is_active !== true || !z.uuid().safeParse(actor.id).success) return fail("Hanya Admin aktif yang dapat membuat PDF CMYK.", 403);
  const origin = request.headers.get("origin");
  if (origin !== new URL(request.url).origin) return fail("Permintaan harus berasal dari aplikasi Tasmi Fila.", 403);
  const params = new URL(request.url).searchParams;
  const paper = z.enum(["A4", "F4"]).safeParse(params.get("paper"));
  const revision = certificateRevisionSchema.safeParse(request.headers.get("x-certificate-revision"));
  if (!z.uuid().safeParse(id).success || !paper.success || params.getAll("paper").length !== 1 || !revision.success || request.headers.get("content-type") !== "image/png") return fail("Permintaan gambar sertifikat tidak valid.", 400);
  try {
    const result = await loadRecord(id as string);
    if (!result.record || result.error || result.record.status !== "telah_tertasmi") return fail("Sertifikat harus sudah diverifikasi sebelum dibuat.", 409);
    if (result.record.updated_at !== revision.data) return fail("Data sertifikat berubah. Muat ulang preview sebelum membuat PDF.", 409);
    const output = await convert(await readBoundedPng(request), paper.data);
    return new Response(new Uint8Array(output), { headers: { ...privateHeaders, "Content-Type": "image/jpeg" } });
  } catch (error) {
    return error instanceof ImageRequestError ? fail(error.message, error.status) : fail("Konversi CMYK belum tersedia. Coba kembali setelah memuat ulang preview.", 503);
  }
}
