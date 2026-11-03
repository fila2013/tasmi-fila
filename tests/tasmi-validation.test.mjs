import assert from "node:assert/strict";
import test from "node:test";
import { SCORE_FIELDS, tasmiInputSchema, scoreAverage, scorePredicate } from "../src/lib/tasmi/validation.ts";

const valid = {
  student_name: "  Nama Siswa  ", class_id: "10000000-0000-4000-8000-000000000001",
  tasmi_date: "2026-10-23", tasmi_time: "09:30", is_mutqin: false, juz_details: [30],
  score_fashohah: 86, score_tajwid: 89, score_kelancaran: 92, score_kompilasi: 95,
};

test("Tasmi schema trims the student's name and exposes exactly the four PRD score fields", () => {
  assert.equal(tasmiInputSchema.parse(valid).student_name, "Nama Siswa");
  assert.deepEqual(SCORE_FIELDS, [
    { key: "score_fashohah", label: "Fashohah" }, { key: "score_tajwid", label: "Tajwid" },
    { key: "score_kelancaran", label: "Kelancaran" }, { key: "score_kompilasi", label: "Kompilasi" },
  ]);
  for (const student_name of ["", "  ", "a".repeat(151), null, undefined, new File(["name"], "name.txt")]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, student_name }).success, false);
  }
  assert.equal(tasmiInputSchema.safeParse({ ...valid, student_name: "a".repeat(150) }).success, true);
});

test("every score rejects coercions, fractions, nonfinite values, and values beyond 86–95", () => {
  for (const { key } of SCORE_FIELDS) {
    for (const score of [85, 96, 0, -1, 100, 86.5, 94.5, NaN, Infinity, -Infinity, "86", "95", "", true, null, undefined]) {
      const result = tasmiInputSchema.safeParse({ ...valid, [key]: score });
      assert.equal(result.success, false, `${key}: ${String(score)}`);
      assert.ok(result.error.flatten().fieldErrors[key]);
    }
    for (let score = 86; score <= 95; score++) {
      assert.equal(tasmiInputSchema.safeParse({ ...valid, [key]: score }).success, true);
    }
  }
});

test("father name is optional, nullable, trimmed and blank input becomes null", () => {
  assert.equal(tasmiInputSchema.parse(valid).father_name, undefined);
  for (const father_name of [null, "", "  ", "\t\r\n "]) {
    assert.equal(tasmiInputSchema.parse({ ...valid, father_name }).father_name, null);
  }
  assert.equal(tasmiInputSchema.parse({ ...valid, father_name: "  Ahmad  " }).father_name, "Ahmad");
  assert.equal(tasmiInputSchema.parse({ ...valid, father_name: ` ${"a".repeat(150)} ` }).father_name, "a".repeat(150));
  for (const father_name of ["a".repeat(151), 123, true, false, {}, [], new File(["name"], "name.txt")]) {
    const result = tasmiInputSchema.safeParse({ ...valid, father_name });
    assert.equal(result.success, false);
    assert.ok(result.error.flatten().fieldErrors.father_name);
  }
});

test("Gregorian dates reject normalized impossible days and respect century leap rules", () => {
  for (const tasmi_date of [
    "2026-02-29", "2024-02-30", "1900-02-29", "2100-02-29", "2026-04-31", "2026-00-10",
    "2026-13-10", "2026-01-00", "2026-01-32", "0999-01-01", "10000-01-01", "0000-01-01",
    "2026-1-01", "2026-01-1", "2026-10-23T00:00:00Z", " 2026-10-23", "2026/10/23", "", null, 20261023,
  ]) assert.equal(tasmiInputSchema.safeParse({ ...valid, tasmi_date }).success, false, String(tasmi_date));
  for (const tasmi_date of ["1000-01-01", "9999-12-31", "2000-02-29", "2024-02-29", "2026-02-28", "2026-04-30"]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, tasmi_date }).success, true, tasmi_date);
  }
});

test("time accepts strict 24-hour minute precision without a timezone or seconds", () => {
  for (const tasmi_time of ["00:00", "09:05", "12:30", "23:59"]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, tasmi_time }).success, true);
  }
  for (const tasmi_time of ["24:00", "23:60", "-1:00", "9:00", "09:0", "09:00:00", "09:00Z", " 09:00", "9 AM", "", null, 900]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, tasmi_time }).success, false, String(tasmi_time));
  }
});

test("class identity, Mutqin flag, and allowed payload keys cannot be spoofed or coerced", () => {
  for (const class_id of ["", "Kelas 1", null, undefined, 1]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, class_id }).success, false);
  }
  for (const is_mutqin of ["false", "true", "on", 1, 0, null, undefined]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, is_mutqin }).success, false);
  }
  for (const extra of [{ teacher_id: valid.class_id }, { status: "telah_tertasmi" }, { verified_by: valid.class_id }, { verified_at: "2026-10-23" }, { id: valid.class_id }, { role: "admin" }]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, ...extra }).success, false);
  }
});

test("single-Juz input requires exactly one valid distinct integer while Mutqin permits 1–30", () => {
  for (const juz_details of [[], [29, 30], [30, 30], [0], [31], [1.5], ["30"], [null], null, "30"]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, juz_details }).success, false);
  }
  for (let juz = 1; juz <= 30; juz++) assert.equal(tasmiInputSchema.safeParse({ ...valid, juz_details: [juz] }).success, true);
  for (const juz_details of [[], [30, 30], [0, 30], [30, 31], [29.5], ["29", "30"], Array(31).fill(1)]) {
    assert.equal(tasmiInputSchema.safeParse({ ...valid, is_mutqin: true, juz_details }).success, false);
  }
  assert.equal(tasmiInputSchema.safeParse({ ...valid, is_mutqin: true, juz_details: [30] }).success, true);
  const reversed = Array.from({ length: 30 }, (_, index) => 30 - index);
  const parsed = tasmiInputSchema.parse({ ...valid, is_mutqin: true, juz_details: reversed });
  assert.deepEqual(parsed.juz_details, Array.from({ length: 30 }, (_, index) => index + 1));
  assert.equal(reversed[0], 30, "normalization does not mutate the caller's array");
});

test("missing fields are invalid and errors remain associated with the appropriate field", () => {
  for (const key of Object.keys(valid)) {
    const input = { ...valid };
    delete input[key];
    const result = tasmiInputSchema.safeParse(input);
    assert.equal(result.success, false, key);
    assert.ok(result.error.flatten().fieldErrors[key], key);
  }
  const manyJuz = tasmiInputSchema.safeParse({ ...valid, juz_details: [28, 29, 30] });
  assert.ok(manyJuz.error.flatten().fieldErrors.juz_details);
});

test("predicates use exact unrounded category thresholds and reject invalid score representations", () => {
  for (const [value, expected] of [
    [86, "Jayyid"], [89, "Jayyid"], [89.75, "Jayyid"], [90, "Jayyid Jiddan"], [92, "Jayyid Jiddan"],
    [92.75, "Jayyid Jiddan"], [93, "Mumtaz"], [95, "Mumtaz"],
  ]) assert.equal(scorePredicate(value), expected);
  for (const value of [85.99, 95.01, NaN, Infinity, -Infinity, "90", null, undefined, true, {}]) {
    assert.equal(scorePredicate(value), null);
  }
});

test("average requires four valid integer scores and retains fractional precision for predicates", () => {
  assert.equal(scoreAverage([86, 86, 86, 86]), 86);
  assert.equal(scoreAverage([95, 95, 95, 95]), 95);
  assert.equal(scoreAverage([92, 93, 93, 93]), 92.75);
  assert.equal(scorePredicate(scoreAverage([92, 93, 93, 93])), "Jayyid Jiddan");
  assert.equal(scorePredicate(scoreAverage([89, 90, 90, 90])), "Jayyid");
  for (const scores of [[], [90], [90, 90, 90], [90, 90, 90, 90, 90], [85, 90, 90, 90], [96, 90, 90, 90], [90.5, 90, 90, 90], [NaN, 90, 90, 90], [Infinity, 90, 90, 90], ["90", 90, 90, 90], Array(4)]) {
    assert.equal(scoreAverage(scores), null);
  }
});
