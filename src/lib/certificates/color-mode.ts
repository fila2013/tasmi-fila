import { z } from "zod";

export const certificateColorModeSchema = z.enum(["rgb", "cmyk"], { error: "Pilih mode warna RGB atau CMYK." });
export type CertificateColorMode = z.infer<typeof certificateColorModeSchema>;
export const CERTIFICATE_COLOR_MODES = [
  { value: "rgb", label: "RGB · digital / layar" },
  { value: "cmyk", label: "CMYK · cetak (profil umum)" },
] as const;
