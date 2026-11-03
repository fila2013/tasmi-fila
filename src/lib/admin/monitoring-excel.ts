import ExcelJS from "exceljs";
import { scoreAverage, scorePredicate } from "../tasmi/validation";
import type { MonitoringFilters, MonitoringRecord } from "./monitoring-types";

const HEADERS = [
  "No", "Nama Siswa", "Kelas", "Tanggal Tasmi’", "Waktu", "Juz",
  "Mutqin (Ya/Tidak)", "Nilai Fashohah", "Nilai Tajwid", "Nilai Kelancaran",
  "Nilai Kompilasi", "Predikat Rata-rata", "Status Verifikasi", "Nama Guru Penginput",
] as const;
const HEADER_ROW = 5;
const EMERALD = "FF065F46";
const BORDER = "FFD1DED8";
const WIDTHS = [
  [6, 6], [28, 38], [16, 24], [17, 17], [10, 10], [18, 30], [18, 22],
  [14, 16], [14, 16], [16, 18], [16, 18], [22, 26], [24, 28], [28, 38],
];

function excelDate(value: string): Date {
  // DATE columns have no timezone. UTC midnight preserves the same Excel calendar day.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Tanggal laporan tidak valid.");
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("Tanggal laporan tidak valid.");
  }
  return parsed;
}

function excelTime(value: string): number {
  const parts = /^(\d{2}):(\d{2})(?::[0-5]\d(?:\.\d+)?)?$/.exec(value);
  if (!parts || Number(parts[1]) > 23 || Number(parts[2]) > 59) {
    throw new Error("Waktu laporan tidak valid.");
  }
  return (Number(parts[1]) * 60 + Number(parts[2])) / (24 * 60);
}

function verificationLabel(status: MonitoringFilters["status"]): string {
  if (status === "pending") return "Menunggu verifikasi";
  if (status === "telah_tertasmi") return "Telah Tertasmi";
  return "Semua status";
}

function filterDescription(records: MonitoringRecord[], filters: MonitoringFilters): string {
  const teacher = filters.teacher_id
    ? records.find((record) => record.teacher_id === filters.teacher_id)?.teacher?.full_name || "Guru terpilih"
    : "Semua Guru";
  const schoolClass = filters.class_id
    ? records.find((record) => record.class_id === filters.class_id)?.school_class?.name || "Kelas terpilih"
    : "Semua kelas";
  return `Status: ${verificationLabel(filters.status)}. Kelas: ${schoolClass}. Guru: ${teacher}.${filters.date ? ` Tanggal: ${filters.date}.` : ""}`;
}

/** Server export helper. Values remain typed XLSX cells; user text is never a formula or hyperlink. */
export async function buildMonitoringWorkbook(
  records: MonitoringRecord[],
  filters: MonitoringFilters,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Tasmi Fila";
  workbook.subject = "Monitoring dan verifikasi Tasmi’";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Monitoring Tasmi", {
    properties: { defaultRowHeight: 27, tabColor: { argb: EMERALD } },
    views: [{ state: "frozen", xSplit: 2, ySplit: HEADER_ROW, topLeftCell: "C6", showGridLines: false }],
    pageSetup: {
      paperSize: 9, orientation: "landscape", fitToPage: true,
      fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
      printTitlesRow: `${HEADER_ROW}:${HEADER_ROW}`,
      margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.15, footer: 0.15 },
    },
    headerFooter: { oddFooter: "&LTasmi Fila&RHalaman &P dari &N" },
  });

  for (let index = 1; index <= 4; index += 1) sheet.mergeCells(index, 1, index, HEADERS.length);
  const metadata = [
    "LAPORAN MONITORING TASMI’",
    "SDIT FITRAH INSANI LANGKAPURA",
    filterDescription(records, filters),
    `Jumlah data: ${records.length}. Predikat rata-rata: Jayyid 86–<90; Jayyid Jiddan 90–<93; Mumtaz 93–95. Dihitung tanpa pembulatan.`,
  ];
  metadata.forEach((text, index) => {
    const cell = sheet.getCell(index + 1, 1);
    cell.value = text;
    cell.font = { name: "Calibri", size: index === 0 ? 18 : index === 3 ? 10 : 11, bold: index < 2, color: { argb: EMERALD } };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0F7F3" } };
    sheet.getRow(index + 1).height = index === 0 ? 34 : index === 2 ? 34 : 27;
  });

  const header = sheet.getRow(HEADER_ROW);
  header.values = [...HEADERS];
  header.height = 42;
  header.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: EMERALD } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = { top: { style: "thin", color: { argb: BORDER } }, bottom: { style: "thin", color: { argb: BORDER } }, left: { style: "thin", color: { argb: BORDER } }, right: { style: "thin", color: { argb: BORDER } } };
  });

  records.forEach((record, index) => {
    const average = scoreAverage([
      record.score_fashohah, record.score_tajwid, record.score_kelancaran, record.score_kompilasi,
    ]);
    const predicate = scorePredicate(average);
    if (!predicate) throw new Error("Nilai laporan tidak valid.");
    const row = sheet.addRow([
      index + 1,
      String(record.student_name),
      String(record.school_class?.name ?? "Kelas tidak tersedia"),
      excelDate(record.tasmi_date),
      excelTime(record.tasmi_time),
      [...record.juz_details].sort((left, right) => left - right).join(", "),
      record.is_mutqin ? "Ya" : "Tidak",
      record.score_fashohah,
      record.score_tajwid,
      record.score_kelancaran,
      record.score_kompilasi,
      predicate,
      verificationLabel(record.status),
      String(record.teacher?.full_name ?? "Guru tidak tersedia"),
    ]);
    row.height = 30;
    row.eachCell((cell, column) => {
      cell.font = { name: "Calibri", size: 11, color: { argb: "FF172E26" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: index % 2 === 0 ? "FFFFFFFF" : "FFF0F7F3" } };
      cell.alignment = { horizontal: [2, 3, 14].includes(column) ? "left" : "center", vertical: "middle", wrapText: true };
      cell.border = { bottom: { style: "thin", color: { argb: BORDER } }, left: { style: "thin", color: { argb: BORDER } }, right: { style: "thin", color: { argb: BORDER } } };
    });
    row.getCell(4).numFmt = "dd mmm yyyy";
    row.getCell(5).numFmt = "hh:mm";
    for (const column of [1, 8, 9, 10, 11]) row.getCell(column).numFmt = "0";
    // XLSX shared strings preserve even formula-like text as literal strings.
    for (const column of [2, 3, 6, 7, 12, 13, 14]) row.getCell(column).numFmt = "@";
  });

  HEADERS.forEach((_, index) => {
    const column = sheet.getColumn(index + 1);
    const [minimum, maximum] = WIDTHS[index];
    let width = minimum;
    column.eachCell({ includeEmpty: false }, (cell, rowNumber) => {
      if (rowNumber <= HEADER_ROW || cell.type !== ExcelJS.ValueType.String) return;
      const longestLine = String(cell.value).split(/\r?\n/).reduce((longest, line) => Math.max(longest, line.length), 0);
      width = Math.max(width, longestLine + 2);
    });
    column.width = Math.min(maximum, width);
  });
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= HEADER_ROW) return;
    let lines = 1;
    row.eachCell((cell, columnNumber) => {
      if (cell.type !== ExcelJS.ValueType.String) return;
      const contentWidth = Math.max(1, (sheet.getColumn(columnNumber).width ?? 15) - 2);
      lines = Math.max(lines, String(cell.value).split(/\r?\n/).reduce((count, line) => count + Math.max(1, Math.ceil(line.length / contentWidth)), 0));
    });
    row.height = Math.max(30, Math.min(160, lines * 14 + 10));
  });
  sheet.autoFilter = `A${HEADER_ROW}:N${Math.max(HEADER_ROW, sheet.rowCount)}`;
  sheet.pageSetup.printArea = `A1:N${sheet.rowCount}`;

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
