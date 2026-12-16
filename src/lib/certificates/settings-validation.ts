import { z } from "zod";
import type { Database } from "@/types/database";
import { certificateNumberMiddleSchema } from "./numbering";
import { certificateColorModeSchema } from "./color-mode";

export type CertificateSettings = Database["public"]["Tables"]["system_settings"]["Row"];
export type CertificateSettingsState = {
  success?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export const CERTIFICATE_ASSETS_BUCKET = "certificate-assets";
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const MAX_LOGO_DIMENSION = 4096;
export const MAX_LOGO_PIXELS = 8_000_000;
export const LOGO_SIGNED_URL_SECONDS = 3600;

// A Storage object path is persisted, never a client-supplied URL or signed token.
export const certificateLogoPathSchema = z.string().regex(
  /^logos\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$/,
);
export const certificateRevisionSchema = z.string().max(40).pipe(z.iso.datetime({ offset: true }));

function textField(label: string, maximum: number, optional = false) {
  return z.string({ error: `${label} harus berupa teks.` }).trim()
    .min(optional ? 0 : 1, `${label} wajib diisi.`)
    .max(maximum, `${label} maksimal ${maximum} karakter.`)
    .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), `${label} tidak boleh mengandung baris baru atau karakter kontrol.`);
}

export const certificateStaticSettingsSchema = z.object({
  school_name: textField("Nama sekolah", 150),
  school_tagline: textField("Slogan sekolah", 150, true),
  certificate_number_prefix: certificateNumberMiddleSchema,
  headmaster_name: textField("Nama kepala sekolah", 150),
  headmaster_nik: textField("NIK kepala sekolah", 50),
  quran_coordinator_name: textField("Nama koordinator Al-Qur’an", 150),
  quran_coordinator_nik: textField("NIK koordinator Al-Qur’an", 50),
  certificate_city: textField("Kota penerbitan", 100),
  paper_size: z.enum(["A4", "F4"], { error: "Pilih ukuran A4 atau F4." }),
  certificate_color_mode: certificateColorModeSchema,
});

export const certificateSettingsSchema = certificateStaticSettingsSchema.extend({
  certificate_color_mode: certificateColorModeSchema.optional(),
  expected_updated_at: certificateRevisionSchema,
  remove_logo: z.boolean({ error: "Status penghapusan logo tidak valid." }),
}).strict();

type LogoType = { contentType: "image/png" | "image/jpeg" | "image/webp"; extension: "png" | "jpg" | "webp" };
export type ValidatedLogo = LogoType & { bytes: Uint8Array };

function matches(bytes: Uint8Array, offset: number, expected: number[]) {
  return expected.every((value, index) => bytes[offset + index] === value);
}

function imageType(bytes: Uint8Array): LogoType | null {
  // Read magic bytes rather than trusting filename or the multipart Content-Type.
  if (bytes.length >= 33 && matches(bytes, 0, [137, 80, 78, 71, 13, 10, 26, 10])
    && matches(bytes, 8, [0, 0, 0, 13, 73, 72, 68, 82])) {
    return { contentType: "image/png", extension: "png" };
  }
  if (bytes.length >= 4 && matches(bytes, 0, [255, 216, 255])
    && matches(bytes, bytes.length - 2, [255, 217])) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (bytes.length >= 30 && matches(bytes, 0, [82, 73, 70, 70]) && matches(bytes, 8, [87, 69, 66, 80])) {
    const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true);
    if (size === bytes.length - 8 && (matches(bytes, 12, [86, 80, 56, 32])
      || matches(bytes, 12, [86, 80, 56, 76]) || matches(bytes, 12, [86, 80, 56, 88]))) {
      return { contentType: "image/webp", extension: "webp" };
    }
  }
  return null;
}

/** Validate on the server before the image ever reaches Storage. No SVG or remote fetch. */
export async function readCertificateLogo(file: unknown): Promise<
  { success: true; logo: ValidatedLogo | null } | { success: false; error: string }
> {
  if (file === null || file === undefined) return { success: true, logo: null };
  if (!(file instanceof File)) return { success: false, error: "Logo harus berupa berkas gambar." };
  // Browsers submit an empty File when no file was selected.
  if (file.size === 0 && file.name === "") return { success: true, logo: null };
  if (file.size === 0 || file.size > MAX_LOGO_BYTES) return { success: false, error: "Ukuran logo harus lebih dari 0 dan maksimal 2 MiB." };
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    return { success: false, error: "Gunakan logo PNG, JPEG, atau WebP. SVG tidak didukung." };
  }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = imageType(bytes);
    if (bytes.byteLength !== file.size || !type || type.contentType !== file.type) {
      return { success: false, error: "Isi berkas tidak sesuai format PNG, JPEG, atau WebP yang dipilih." };
    }
    return { success: true, logo: { bytes, ...type } };
  } catch {
    return { success: false, error: "Berkas logo belum dapat dibaca. Pilih ulang gambar." };
  }
}
