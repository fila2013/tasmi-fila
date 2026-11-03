import { z } from "zod";

export type MasterFormState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export const classSchema = z.object({
  name: z.string({ error: "Nama kelas wajib diisi." }).trim()
    .min(1, "Nama kelas wajib diisi.").max(100, "Nama kelas maksimal 100 karakter."),
  color_code: z.string({ error: "Warna kelas wajib diisi." }).trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Gunakan kode warna HEX, misalnya #0e7b28.")
    .transform((value) => value.toLowerCase()),
  is_active: z.boolean({ error: "Status kelas tidak valid." }),
});

export const idSchema = z.string({ error: "ID kelas tidak valid." }).uuid("ID kelas tidak valid.");

export const inputSessionSchema = z.object({
  is_input_session_active: z.boolean({ error: "Status sesi tidak valid. Muat ulang halaman." }),
});

/** FormData is text; never coerce Boolean("false"), which evaluates to true. */
export function readBoolean(value: FormDataEntryValue | null): boolean | undefined {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}
