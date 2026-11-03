import { z } from "zod";

const ROMAN_MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"] as const;
const BIGINT_MAXIMUM = BigInt("9223372036854775807");

/** Keep PostgreSQL bigint values as strings so long sequences never lose precision. */
export const certificateSequenceNumberSchema = z.string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((value) => /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= BIGINT_MAXIMUM);

export const certificateNumberMiddleSchema = z.string({ error: "Bagian tengah nomor surat harus berupa teks." })
  .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), "Nomor surat tidak boleh mengandung baris baru atau karakter kontrol.")
  .trim()
  .min(3, "Isi bagian tengah nomor surat, misalnya /STT/421.2-SDIT FILA/.")
  .max(100, "Bagian tengah nomor surat maksimal 100 karakter.")
  .regex(/^\/[^()]+\/$/, "Awali dan akhiri dengan /. Nomor urut serta bulan/tahun tidak perlu diisi.")
  .refine((value) => value.replaceAll("/", "").trim().length > 0, "Bagian tengah nomor surat wajib diisi.");

export function certificateRomanMonth(month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new RangeError("Bulan harus berupa bilangan bulat 1–12.");
  return ROMAN_MONTHS[month - 1];
}

/** The issue clock comes from the server/database; local computer timezone is ignored. */
export function certificatePeriod(instant: Date | string): { month: string; year: number } {
  if (!(instant instanceof Date) && !z.iso.datetime({ offset: true }).safeParse(instant).success) {
    throw new RangeError("Waktu penerbitan harus berupa tanggal atau ISO datetime dengan zona waktu.");
  }
  const date = instant instanceof Date ? instant : new Date(instant);
  if (!Number.isFinite(date.getTime())) throw new RangeError("Waktu penerbitan tidak valid.");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "numeric",
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  if (!Number.isInteger(year) || year < 1000 || year > 9999) throw new RangeError("Tahun penerbitan harus antara 1000–9999.");
  return { month: certificateRomanMonth(month), year };
}

export function formatCertificateNumber(sequenceNumber: string, middle: string, instant: Date | string): string {
  const sequence = certificateSequenceNumberSchema.parse(sequenceNumber);
  const staticMiddle = certificateNumberMiddleSchema.parse(middle);
  const period = certificatePeriod(instant);
  return `${sequence}${staticMiddle}${period.month}/${period.year}`;
}
