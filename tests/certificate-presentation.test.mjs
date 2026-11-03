import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import {
  certificateAchievement, certificateColor, certificateDates, certificateFilename,
  certificateScores, MUTQIN_COLOR, PAPER_SIZES,
} from "../src/lib/certificates/presentation.ts";
import { scoreAverage, scorePredicate } from "../src/lib/tasmi/validation.ts";

test("paper sizes have explicit portrait dimensions in millimetres", () => {
  assert.deepEqual(PAPER_SIZES, { A4: { widthMm: 210, heightMm: 297 }, F4: { widthMm: 210, heightMm: 330 } });
});

test("class frame uses strict hex, normalized case; Mutqin always overrides all class colors", () => {
  for (const color of ["#0e7b28", "#2c389a", "#b63333", "#1fa6a9", "#ff6c03", "#8815a8"]) {
    assert.equal(certificateColor({ is_mutqin: false, school_class: { color_code: color } }), color);
    assert.equal(certificateColor({ is_mutqin: true, school_class: { color_code: color } }), MUTQIN_COLOR);
  }
  assert.equal(MUTQIN_COLOR, "#49501f");
  assert.equal(certificateColor({ is_mutqin: false, school_class: { color_code: "#AABBCC" } }), "#aabbcc");
  for (const color of ["#abc", "red", "#ff0000;background:url(evil)", "#12345678", null, undefined]) {
    assert.throws(() => certificateColor({ is_mutqin: false, school_class: { color_code: color } }), /Warna kelas/);
  }
  assert.throws(() => certificateColor({ is_mutqin: false, school_class: null }));
});

test("certificate dates use Umm al-Qura with Indonesian month names and padded days", () => {
  assert.deepEqual(certificateDates("2026-06-20"), {
    gregorian: "20 Juni 2026", hijri: "05 Muharram 1448 Hijriyah", hijriParts: { day: 5, month: 1, year: 1448 },
  });
  assert.deepEqual(certificateDates("2026-10-07"), {
    gregorian: "07 Oktober 2026", hijri: "26 Rabiul Akhir 1448 Hijriyah", hijriParts: { day: 26, month: 4, year: 1448 },
  });
  assert.equal(certificateDates("2024-02-29").gregorian, "29 Februari 2024");
  assert.equal(certificateDates("2024-02-29").hijri, "19 Syakban 1445 Hijriyah");
});

test("Hijri month/year boundary advances correctly without inheriting the PRD's sample year typo", () => {
  assert.equal(certificateDates("2026-06-15").hijri, "29 Zulhijah 1447 Hijriyah");
  assert.equal(certificateDates("2026-06-16").hijri, "01 Muharram 1448 Hijriyah");
  assert.equal(certificateDates("2025-06-26").hijri, "01 Muharram 1447 Hijriyah");
});

test("date-only conversion is independent of the server or viewer time zone", () => {
  const expected = certificateDates("2026-06-16");
  for (const TZ of ["Pacific/Honolulu", "Pacific/Kiritimati", "Asia/Jakarta"]) {
    const script = "const { certificateDates } = require('./src/lib/certificates/presentation.ts'); console.log(JSON.stringify(certificateDates('2026-06-16')));";
    const result = spawnSync(process.execPath, ["--import", "tsx", "-e", script], {
      cwd: process.cwd(), env: { ...process.env, TZ }, encoding: "utf8", timeout: 20_000,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), expected);
  }
});

test("date conversion rejects malformed dates, rollover and invalid Gregorian century leap days", () => {
  for (const date of ["", null, undefined, "2026-2-01", "2026-01-01T00:00:00Z", "2026-02-29", "2026-02-30", "1900-02-29", "2026-13-01", "2026-00-10", "2026-01-00", "2026-04-31", "0999-12-31", "10000-01-01"]) {
    assert.throws(() => certificateDates(date), /Tanggal sertifikat tidak valid/);
  }
  assert.equal(certificateDates("2000-02-29").gregorian, "29 Februari 2000");
});

test("single and Mutqin achievement sentences reflect the stored Juz rather than score or class", () => {
  assert.equal(certificateAchievement({ is_mutqin: false, juz_details: [30] }), "Telah menyelesaikan hafalan juz 30 dan tertasmi’ dengan capaian:");
  const juz = [30, 28, 29];
  assert.equal(certificateAchievement({ is_mutqin: true, juz_details: juz }), "Telah tertasmi’ 3 juz (28, 29, 30) dengan capaian:");
  assert.deepEqual(juz, [30, 28, 29]);
  assert.match(certificateAchievement({ is_mutqin: true, juz_details: [30] }), /1 juz \(30\)/);
  assert.match(certificateAchievement({ is_mutqin: true, juz_details: Array.from({ length: 30 }, (_, i) => i + 1) }), /30 juz/);
  for (const item of [{ is_mutqin: false, juz_details: [29, 30] }, { is_mutqin: true, juz_details: [30, 30] },
    { is_mutqin: true, juz_details: [] }, { is_mutqin: true, juz_details: [31] }, { is_mutqin: true, juz_details: [1.5] },
    { is_mutqin: "true", juz_details: [30] }, { is_mutqin: true, juz_details: ["30"] }]) {
    assert.throws(() => certificateAchievement(item), /Capaian Juz/);
  }
});

test("four score rows use shared inclusive thresholds, never rounded average predicates", () => {
  const scores = { score_fashohah: 86, score_tajwid: 89, score_kelancaran: 90, score_kompilasi: 95 };
  assert.deepEqual(certificateScores(scores), [
    { label: "Fashohah", value: 86, predicate: "Jayyid" }, { label: "Tajwid", value: 89, predicate: "Jayyid" },
    { label: "Kelancaran", value: 90, predicate: "Jayyid Jiddan" }, { label: "Kompilasi", value: 95, predicate: "Mumtaz" },
  ]);
  const average = scoreAverage([92, 93, 93, 93]);
  assert.equal(average, 92.75);
  assert.equal(scorePredicate(average), "Jayyid Jiddan");
  assert.deepEqual(certificateScores({ ...scores, score_fashohah: 92, score_tajwid: 93 }).slice(0, 2), [
    { label: "Fashohah", value: 92, predicate: "Jayyid Jiddan" }, { label: "Tajwid", value: 93, predicate: "Mumtaz" },
  ]);
  for (const value of [85, 96, 90.5, NaN, Infinity, "90", null]) assert.throws(() => certificateScores({ ...scores, score_fashohah: value }));
});

test("PDF names cannot contain paths, control characters, Windows punctuation or unbounded names", () => {
  const data = { student_name: 'Nájwa / ..\\<>:"|?*\nPutri', is_mutqin: true, tasmi_date: "2026-06-20" };
  assert.equal(certificateFilename(data, "F4"), "sertifikat-mutqin-Najwa-Putri-2026-06-20-F4.pdf");
  assert.equal(certificateFilename({ ...data, student_name: "محمد", is_mutqin: false }, "A4"), "sertifikat-tasmi-siswa-2026-06-20-A4.pdf");
  assert.equal(certificateFilename({ ...data, student_name: "A".repeat(200) }, "A4").length < 140, true);
  for (const paper of ["A3", "constructor", "toString", "__proto__", "a4"]) assert.throws(() => certificateFilename(data, paper), /Ukuran kertas/);
});
