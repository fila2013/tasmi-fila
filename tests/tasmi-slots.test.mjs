import assert from "node:assert/strict";
import test from "node:test";
import { createTasmiBookingSchema, hasSlotConflict, SLOT_CONFLICT_MESSAGE, TASMI_TIME_OPTIONS, initialSlotTime, slotTimeSeconds } from "../src/lib/tasmi/slots.ts";
const input = { student_name: "Siswa", class_id: "20000000-0000-4000-8000-000000000001", tasmi_date: "2026-11-02", tasmi_time: "10:00", is_mutqin: false, juz_details: [30], score_fashohah: 90, score_tajwid: 90, score_kelancaran: 90, score_kompilasi: 90 };

test("40 minute sessions use symmetric half-open intervals with exact boundaries", () => {
  for (const time of ["09:25", "09:55", "10:00", "10:35"]) {
    assert.equal(hasSlotConflict(time, ["10:00:00"]), true);
    const result = createTasmiBookingSchema(["10:00:00"]).safeParse({ ...input, tasmi_time: time });
    assert.deepEqual(result.error.flatten().fieldErrors.tasmi_time, [SLOT_CONFLICT_MESSAGE]);
  }
  for (const time of ["00:00", "09:20", "10:40", "23:55"]) assert.equal(createTasmiBookingSchema(["10:00:00"]).safeParse({ ...input, tasmi_time: time }).success, true);
});

test("legacy occupied slots keep seconds and fractions; all existing sessions participate", () => {
  assert.equal(hasSlotConflict("09:20", ["10:00:00.000001"]), false);
  assert.equal(hasSlotConflict("10:40", ["10:00:00.000001"]), true);
  assert.equal(hasSlotConflict("10:40", ["10:02:00"]), true);
  assert.equal(hasSlotConflict("08:00", ["10:00:00", "08:30:00"]), true);
  assert.equal(hasSlotConflict("00:00", ["00:35:00"]), true);
  assert.equal(slotTimeSeconds("24:00"), null);
});

test("booking rejects off-grid minutes and malformed times while preserving score and Juz checks", () => {
  const incomplete = createTasmiBookingSchema(["10:00:00"]).safeParse({ ...input, score_fashohah: undefined });
  assert.deepEqual(incomplete.error.flatten().fieldErrors.tasmi_time, [SLOT_CONFLICT_MESSAGE]);
  for (const time of ["10:01", "10:39", "23:59", "10:00:00", "24:00", "", "10:0"]) assert.equal(createTasmiBookingSchema([]).safeParse({ ...input, tasmi_time: time }).success, false);
  for (const patch of [{ score_fashohah: 85 }, { score_tajwid: 95.5 }, { juz_details: [1, 2] }, { tasmi_date: "2026-02-30" }]) assert.equal(createTasmiBookingSchema([]).safeParse({ ...input, ...patch }).success, false);
  assert.equal(createTasmiBookingSchema([]).safeParse({ ...input, is_mutqin: true, juz_details: [28, 29, 30] }).success, true);
});

test("time picker provides exactly every five-minute start and rounds its initial value down", () => {
  assert.equal(TASMI_TIME_OPTIONS.length, 288);
  assert.equal(new Set(TASMI_TIME_OPTIONS).size, 288);
  assert.equal(TASMI_TIME_OPTIONS[0], "00:00");
  assert.equal(TASMI_TIME_OPTIONS.at(-1), "23:55");
  assert.equal(initialSlotTime("10:02"), "10:00");
  assert.equal(initialSlotTime("23:59"), "23:55");
  for (const time of TASMI_TIME_OPTIONS) assert.equal(createTasmiBookingSchema([]).safeParse({ ...input, tasmi_time: time }).success, true);
});
