import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { buildMonitoringWorkbook } from "../src/lib/admin/monitoring-excel.ts";

const filters = { status: "all", teacher_id: "", class_id: "" };
const teacherId = "10000000-0000-4000-8000-000000000002";
const classId = "10000000-0000-4000-8000-000000000003";
const base = {
  id: "10000000-0000-4000-8000-000000000004", student_name: "Siswa Contoh", class_id: classId,
  tasmi_date: "2024-02-29", tasmi_time: "07:05:00", juz_details: [30], is_mutqin: false,
  score_fashohah: 89, score_tajwid: 90, score_kelancaran: 91, score_kompilasi: 90,
  teacher_id: teacherId, status: "pending", verified_at: null, verified_by: null,
  created_at: "2026-10-24T00:00:00Z", updated_at: "2026-10-24T00:00:00Z",
  school_class: { name: "Kelas 6", color_code: "#8815a8", is_active: true },
  teacher: { full_name: "Ustazah Contoh", username: "guru.contoh", is_active: true },
};
const headers = [
  "No", "Nama Siswa", "Kelas", "Tanggal Tasmi’", "Waktu", "Juz", "Mutqin (Ya/Tidak)",
  "Nilai Fashohah", "Nilai Tajwid", "Nilai Kelancaran", "Nilai Kompilasi",
  "Predikat Rata-rata", "Status Verifikasi", "Nama Guru Penginput",
];

async function load(records = [base], selectedFilters = filters) {
  const bytes = await buildMonitoringWorkbook(records, selectedFilters);
  assert.ok(bytes instanceof Uint8Array);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes));
  assert.equal(workbook.worksheets.length, 1);
  return { sheet: workbook.worksheets[0], workbook };
}

test("Excel export has exactly the 14 PRD columns, typed values and teacher relation", async () => {
  const { sheet } = await load();
  assert.equal(sheet.columnCount, 14);
  assert.deepEqual(sheet.getRow(5).values.slice(1), headers);
  assert.equal(sheet.getCell("A6").value, 1);
  assert.equal(sheet.getCell("B6").value, "Siswa Contoh");
  assert.equal(sheet.getCell("C6").value, "Kelas 6");
  assert.equal(sheet.getCell("F6").value, "30");
  assert.equal(sheet.getCell("G6").value, "Tidak");
  for (const [index, score] of [89, 90, 91, 90].entries()) {
    assert.equal(sheet.getRow(6).getCell(index + 8).value, score);
    assert.equal(sheet.getRow(6).getCell(index + 8).type, ExcelJS.ValueType.Number);
  }
  assert.equal(sheet.getCell("L6").value, "Jayyid Jiddan");
  assert.equal(sheet.getCell("M6").value, "Menunggu verifikasi");
  assert.equal(sheet.getCell("N6").value, "Ustazah Contoh");
});

test("Excel predicates follow every threshold and keep 92.75 below Mumtaz", async () => {
  const scores = [86, 89, 90, 92, 93, 95];
  const records = scores.map((score) => ({
    ...base, score_fashohah: score, score_tajwid: score, score_kelancaran: score, score_kompilasi: score,
  }));
  records.push({ ...base, score_fashohah: 93, score_tajwid: 93, score_kelancaran: 93, score_kompilasi: 92 });
  const { sheet } = await load(records);
  assert.deepEqual(records.map((_, index) => sheet.getCell(`L${index + 6}`).value), [
    "Jayyid", "Jayyid", "Jayyid Jiddan", "Jayyid Jiddan", "Mumtaz", "Mumtaz", "Jayyid Jiddan",
  ]);
  for (const [index, score] of scores.entries()) {
    for (const column of [8, 9, 10, 11]) assert.equal(sheet.getRow(index + 6).getCell(column).value, score);
  }
});

test("Excel exports sorted Mutqin Juz and both statuses without changing caller records", async () => {
  const input = { ...base, juz_details: [30, 28, 29], is_mutqin: true, status: "telah_tertasmi" };
  const snapshot = structuredClone(input);
  const { sheet } = await load([input, base]);
  assert.equal(sheet.getCell("F6").value, "28, 29, 30");
  assert.equal(sheet.getCell("G6").value, "Ya");
  assert.equal(sheet.getCell("M6").value, "Telah Tertasmi");
  assert.equal(sheet.getCell("M7").value, "Menunggu verifikasi");
  assert.equal(sheet.getCell("A7").value, 2);
  assert.deepEqual(input, snapshot);
});

test("Excel date cells preserve leap day UTC and time cells preserve HH:mm", async () => {
  const { sheet } = await load([
    base, { ...base, tasmi_date: "2026-12-31", tasmi_time: "23:59:00" },
    { ...base, tasmi_date: "2027-01-01", tasmi_time: "00:00" },
  ]);
  for (const [index, date] of ["2024-02-29", "2026-12-31", "2027-01-01"].entries()) {
    const cell = sheet.getCell(`D${index + 6}`);
    assert.equal(cell.type, ExcelJS.ValueType.Date);
    assert.equal(cell.value.toISOString(), `${date}T00:00:00.000Z`);
    assert.equal(cell.numFmt, "dd mmm yyyy");
  }
  // ExcelJS reads numeric cells with a time format as Date values, matching Excel's serial-time model.
  assert.equal(sheet.getCell("E6").value.toISOString().slice(11, 16), "07:05");
  assert.equal(sheet.getCell("E7").value.toISOString().slice(11, 16), "23:59");
  assert.equal(sheet.getCell("E8").value.toISOString().slice(11, 16), "00:00");
  assert.equal(sheet.getCell("E6").type, ExcelJS.ValueType.Date);
  assert.equal(sheet.getCell("E6").numFmt, "hh:mm");
});

test("Excel keeps formula-like user input as literal strings without hyperlinks", async () => {
  const malicious = ['=HYPERLINK("https://example.invalid","klik")', "+SUM(1,2)", "-1+1", "@SUM(1,2)", "\t=1+1", "https://example.invalid"];
  const { sheet } = await load(malicious.map((value) => ({
    ...base, student_name: value,
    school_class: { ...base.school_class, name: value },
    teacher: { ...base.teacher, full_name: value },
  })));
  malicious.forEach((value, index) => {
    for (const column of [2, 3, 14]) {
      const cell = sheet.getRow(index + 6).getCell(column);
      assert.equal(cell.type, ExcelJS.ValueType.String);
      assert.equal(cell.value, value);
      assert.equal(cell.formula, undefined);
      assert.equal(cell.hyperlink, undefined);
      assert.equal(cell.numFmt, "@");
    }
  });
  sheet.eachRow((row) => row.eachCell((cell) => assert.notEqual(cell.type, ExcelJS.ValueType.Formula)));
});

test("Excel retains inactive historical relations and supplies safe missing labels", async () => {
  const inactive = {
    ...base, teacher: { ...base.teacher, is_active: false },
    school_class: { ...base.school_class, is_active: false },
  };
  const { sheet } = await load([inactive, { ...base, school_class: null, teacher: null }], {
    status: "pending", teacher_id: teacherId, class_id: classId,
  });
  assert.equal(sheet.getCell("C6").value, "Kelas 6");
  assert.equal(sheet.getCell("N6").value, "Ustazah Contoh");
  assert.equal(sheet.getCell("C7").value, "Kelas tidak tersedia");
  assert.equal(sheet.getCell("N7").value, "Guru tidak tersedia");
  assert.equal(sheet.getCell("A3").value, "Status: Menunggu verifikasi. Kelas: Kelas 6. Guru: Ustazah Contoh.");
});

test("Excel has readable styling, bounded widths, filters, frozen headers and print setup", async () => {
  const { sheet } = await load([
    { ...base, student_name: "Nama siswa panjang ".repeat(8) }, base,
  ]);
  assert.equal(sheet.getCell("A1").value, "LAPORAN MONITORING TASMI’");
  assert.equal(sheet.getCell("A2").value, "SDIT FITRAH INSANI LANGKAPURA");
  assert.equal(sheet.getCell("A3").value, "Status: Semua status. Kelas: Semua kelas. Guru: Semua Guru.");
  assert.match(sheet.getCell("A4").value, /Jumlah data: 2/);
  assert.equal(sheet.getCell("A5").font.bold, true);
  assert.equal(sheet.getCell("A5").fill.fgColor.argb, "FF065F46");
  assert.equal(sheet.getCell("B6").alignment.wrapText, true);
  assert.equal(sheet.getCell("B6").border.bottom.style, "thin");
  assert.notEqual(sheet.getCell("B6").fill.fgColor.argb, sheet.getCell("B7").fill.fgColor.argb);
  assert.ok(sheet.getRow(6).height > 30);
  assert.ok(sheet.getColumn(2).width >= 28 && sheet.getColumn(2).width <= 38);
  assert.equal(sheet.autoFilter, "A5:N7");
  assert.equal(sheet.views[0].state, "frozen");
  assert.equal(sheet.views[0].xSplit, 2);
  assert.equal(sheet.views[0].ySplit, 5);
  assert.equal(sheet.views[0].showGridLines, false);
  assert.equal(sheet.pageSetup.paperSize, 9);
  assert.equal(sheet.pageSetup.orientation, "landscape");
  assert.equal(sheet.pageSetup.fitToWidth, 1);
  assert.equal(sheet.pageSetup.fitToHeight, 0);
  assert.equal(sheet.pageSetup.printTitlesRow, "5:5");
  assert.equal(sheet.pageSetup.printArea, "A1:N7");
});

test("Excel empty export retains metadata and 14 headers without a fabricated data row", async () => {
  const { sheet } = await load([], { status: "telah_tertasmi", teacher_id: teacherId, class_id: classId });
  assert.equal(sheet.rowCount, 5);
  assert.equal(sheet.columnCount, 14);
  assert.deepEqual(sheet.getRow(5).values.slice(1), headers);
  assert.equal(sheet.getCell("A6").value, null);
  assert.equal(sheet.getCell("A3").value, "Status: Telah Tertasmi. Kelas: Kelas terpilih. Guru: Guru terpilih.");
  assert.match(sheet.getCell("A4").value, /Jumlah data: 0/);
  assert.equal(sheet.autoFilter, "A5:N5");
});

test("Excel rejects corrupt scores or dates rather than silently changing their meaning", async () => {
  await assert.rejects(buildMonitoringWorkbook([{ ...base, score_fashohah: 96 }], filters), /Nilai laporan tidak valid/);
  await assert.rejects(buildMonitoringWorkbook([{ ...base, score_tajwid: 89.5 }], filters), /Nilai laporan tidak valid/);
  await assert.rejects(buildMonitoringWorkbook([{ ...base, tasmi_date: "2026-02-29" }], filters), /Tanggal laporan tidak valid/);
  await assert.rejects(buildMonitoringWorkbook([{ ...base, tasmi_time: "24:00:00" }], filters), /Waktu laporan tidak valid/);
});
