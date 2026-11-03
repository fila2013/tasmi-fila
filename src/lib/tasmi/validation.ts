import { z } from "zod";

export const SCORE_FIELDS = [
  { key: "score_fashohah", label: "Fashohah" },
  { key: "score_tajwid", label: "Tajwid" },
  { key: "score_kelancaran", label: "Kelancaran" },
  { key: "score_kompilasi", label: "Kompilasi" },
] as const;

const scoreSchema = z.number({ error: "Nilai wajib berupa angka bulat 86–95." })
  .int("Nilai harus berupa angka bulat.")
  .min(86, "Nilai minimal 86.").max(95, "Nilai maksimal 95.");

export const fatherNameSchema = z.string({ error: "Nama ayah harus berupa teks." }).trim()
  .max(150, "Nama ayah maksimal 150 karakter.").nullable()
  .transform((value) => value === "" ? null : value).optional();

function isGregorianDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

export const tasmiInputSchema = z.strictObject({
  student_name: z.string({ error: "Nama siswa wajib diisi." }).trim()
    .min(1, "Nama siswa wajib diisi.").max(150, "Nama siswa maksimal 150 karakter."),
  father_name: fatherNameSchema,
  class_id: z.string({ error: "Pilih kelas siswa." }).uuid("Pilih kelas yang valid."),
  tasmi_date: z.string({ error: "Tanggal Tasmi’ wajib diisi." })
    .refine(isGregorianDate, "Gunakan tanggal Masehi yang valid (YYYY-MM-DD)."),
  tasmi_time: z.string({ error: "Waktu Tasmi’ wajib diisi." })
    .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Gunakan waktu yang valid (HH:mm)."),
  is_mutqin: z.boolean({ error: "Status Mutqin tidak valid." }),
  juz_details: z.array(z.number({ error: "Pilih Juz berupa angka 1–30." })
    .int("Nomor Juz harus berupa angka bulat.")
    .min(1, "Juz minimal 1.").max(30, "Juz maksimal 30."), { error: "Pilih Juz yang diuji." })
    .min(1, "Pilih minimal satu Juz.").max(30, "Pilih maksimal 30 Juz.")
    .refine((values) => new Set(values).size === values.length, "Pilihan Juz tidak boleh berulang.")
    .transform((values) => [...values].sort((left, right) => left - right)),
  score_fashohah: scoreSchema,
  score_tajwid: scoreSchema,
  score_kelancaran: scoreSchema,
  score_kompilasi: scoreSchema,
}).superRefine((input, context) => {
  if (!input.is_mutqin && input.juz_details.length !== 1) {
    context.addIssue({ code: "custom", path: ["juz_details"], message: "Pilih tepat satu Juz jika Mutqin tidak dicentang." });
  }
});

export type TasmiInput = z.infer<typeof tasmiInputSchema>;

export type TasmiFormState = {
  error?: string;
  success?: string;
  recordId?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

/** Averages stay unrounded so 92.75 is still Jayyid Jiddan. */
export function scorePredicate(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 86 || value > 95) return null;
  if (value >= 93) return "Mumtaz";
  if (value >= 90) return "Jayyid Jiddan";
  return "Jayyid";
}

export function scoreAverage(scores: number[]): number | null {
  if (scores.length !== SCORE_FIELDS.length) return null;
  for (const value of scores) {
    if (!Number.isInteger(value) || value < 86 || value > 95) return null;
  }
  return scores.reduce((total, value) => total + value, 0) / scores.length;
}
