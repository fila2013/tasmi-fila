import type { MonitoringRecord } from "@/lib/admin/monitoring-types";
import { SCORE_FIELDS, scorePredicate } from "@/lib/tasmi/validation";
import type { PaperSize } from "@/types/database";

export const MUTQIN_COLOR = "#49501f";
export const PAPER_SIZES = {
  A4: { widthMm: 210, heightMm: 297 },
  // F4/Folio varies by supplier; this application's explicit print contract is 210 × 330 mm.
  F4: { widthMm: 210, heightMm: 330 },
} as const satisfies Record<PaperSize, { widthMm: number; heightMm: number }>;

const gregorianMonths = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const hijriMonths = ["Muharram", "Safar", "Rabiul Awal", "Rabiul Akhir", "Jumadil Awal", "Jumadil Akhir", "Rajab", "Syakban", "Ramadan", "Syawal", "Zulkaidah", "Zulhijah"];

function gregorianParts(value: string): { year: number; month: number; day: number; date: Date } {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Tanggal sertifikat tidak valid.");
  const [year, month, day] = value.split("-").map(Number);
  // Never accept Date's rollover of e.g. February 30 to March 2.
  const date = new Date(`${value}T12:00:00.000Z`);
  if (year < 1000 || year > 9999 || !Number.isFinite(date.getTime()) || date.getUTCFullYear() !== year
    || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) {
    throw new Error("Tanggal sertifikat tidak valid.");
  }
  return { year, month, day, date };
}

/**
 * Converts the stored calendar date, not the viewing computer's local midnight.
 * Explicit Umm al-Qura avoids runtime locale defaults or the astronomical "islamic" variant.
 * Source: https://unicode-org.github.io/icu/userguide/datetime/calendar/
 */
export function certificateDates(value: string) {
  const { year, month, day, date } = gregorianParts(value);
  const formatter = new Intl.DateTimeFormat("en-US", {
    calendar: "islamic-umalqura", numberingSystem: "latn", timeZone: "UTC",
    year: "numeric", month: "numeric", day: "numeric",
  });
  if (formatter.resolvedOptions().calendar !== "islamic-umalqura") {
    throw new Error("Kalender Umm al-Qura tidak tersedia pada perangkat ini.");
  }
  const parts = formatter.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value);
  const hijriParts = { year: part("year"), month: part("month"), day: part("day") };
  if (!Number.isInteger(hijriParts.year) || hijriParts.year < 1 || !Number.isInteger(hijriParts.month)
    || hijriParts.month < 1 || hijriParts.month > 12 || !Number.isInteger(hijriParts.day) || hijriParts.day < 1 || hijriParts.day > 30) {
    throw new Error("Tanggal Hijriyah belum dapat dihitung.");
  }
  return {
    gregorian: `${String(day).padStart(2, "0")} ${gregorianMonths[month - 1]} ${year}`,
    hijri: `${String(hijriParts.day).padStart(2, "0")} ${hijriMonths[hijriParts.month - 1]} ${hijriParts.year} Hijriyah`,
    hijriParts,
  };
}

export function certificateColor(record: Pick<MonitoringRecord, "is_mutqin" | "school_class">): string {
  if (record.is_mutqin === true) return MUTQIN_COLOR;
  const color = record.school_class?.color_code;
  if (typeof color !== "string" || !/^#[\da-f]{6}$/i.test(color)) throw new Error("Warna kelas tidak valid.");
  return color.toLowerCase();
}

export function certificateAchievement(record: Pick<MonitoringRecord, "is_mutqin" | "juz_details">): string {
  const juz = record.juz_details;
  if (!Array.isArray(juz) || juz.length < 1 || juz.length > 30 || new Set(juz).size !== juz.length
    || juz.some((value) => !Number.isInteger(value) || value < 1 || value > 30)
    || typeof record.is_mutqin !== "boolean" || (!record.is_mutqin && juz.length !== 1)) {
    throw new Error("Capaian Juz tidak valid.");
  }
  const sorted = [...juz].sort((a, b) => a - b);
  return record.is_mutqin
    ? `Telah tertasmi’ ${sorted.length} juz (${sorted.join(", ")}) dengan capaian:`
    : `Telah menyelesaikan hafalan juz ${sorted[0]} dan tertasmi’ dengan capaian:`;
}

export function certificateScores(record: Pick<MonitoringRecord, typeof SCORE_FIELDS[number]["key"]>) {
  return SCORE_FIELDS.map(({ key, label }) => {
    const value = record[key];
    const predicate = scorePredicate(value);
    if (!Number.isInteger(value) || !predicate) throw new Error("Nilai sertifikat tidak valid.");
    return { label, value, predicate };
  });
}

export function certificateFilename(record: Pick<MonitoringRecord, "student_name" | "tasmi_date" | "is_mutqin">, paper: PaperSize): string {
  if (!Object.hasOwn(PAPER_SIZES, paper)) throw new Error("Ukuran kertas tidak valid.");
  gregorianParts(record.tasmi_date);
  // A single filename, with no paths, controls, reserved Windows punctuation or HTML.
  const name = record.student_name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s_-]/g, " ").trim().replace(/[\s_-]+/g, "-").slice(0, 80).replace(/-+$/g, "") || "siswa";
  return `sertifikat-${record.is_mutqin ? "mutqin" : "tasmi"}-${name}-${record.tasmi_date}-${paper}.pdf`;
}
