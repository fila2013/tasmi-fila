import assert from "node:assert/strict";
import test from "node:test";
import { timePickerOptions, nextAvailableTime } from "../src/lib/tasmi/time-picker.ts";
import { createTasmiTimeSchema, createTasmiBookingSchema, SLOT_CONFLICT_MESSAGE } from "../src/lib/tasmi/slots.ts";

test("filtered dropdown preserves blocked choices with exact 40-minute boundaries", () => {
  const options = timePickerOptions("10:", ["10:00:00"]);
  assert.equal(options.length, 12);
  assert.deepEqual(options.filter((option) => !option.disabled).map((option) => option.time), ["10:40", "10:45", "10:50", "10:55"]);
  assert.equal(timePickerOptions("10:15", ["10:20:00"])[0].disabled, true);
  assert.deepEqual(timePickerOptions("10:11", []), []);
  assert.equal(timePickerOptions("", []).length, 288);
});

test("arrow navigation skips occupied slots, wraps and handles missing selections/empty lists", () => {
  const options = timePickerOptions("10:", ["10:00:00"]);
  assert.equal(nextAvailableTime(options, null, 1), "10:40");
  assert.equal(nextAvailableTime(options, "10:00", -1), "10:55");
  assert.equal(nextAvailableTime(options, "10:40", -1), "10:55");
  assert.equal(nextAvailableTime(options, "10:55", 1), "10:40");
  assert.equal(nextAvailableTime([], null, 1), null);
  assert.equal(nextAvailableTime(timePickerOptions("10:", ["10:00", "10:40"]), null, 1), null);
  assert.equal(nextAvailableTime(timePickerOptions("", ["10:20"]), "10:55", 1), "11:00");
});

test("manual time validation is the same Zod rule used for the submitted booking", () => {
  const times = ["10:00:00.000001"];
  const field = createTasmiTimeSchema(times);
  const full = createTasmiBookingSchema(times);
  const input = { student_name: "Siswa", class_id: "20000000-0000-4000-8000-000000000001", tasmi_date: "2032-01-02", is_mutqin: false, juz_details: [30], score_fashohah: 90, score_tajwid: 90, score_kelancaran: 90, score_kompilasi: 90 };
  for (const time of ["", "10:11", "10:15", "10:40", "10:45", "09:20", "24:00", "9:20", "10:15:00", " 10:15", "abc"]) {
    const result = field.safeParse(time);
    assert.equal(full.safeParse({ ...input, tasmi_time: time }).success, result.success, time);
  }
  assert.match(field.safeParse("10:11").error.issues[0].message, /kelipatan 5 menit/);
  assert.equal(field.safeParse("10:15").error.issues[0].message, SLOT_CONFLICT_MESSAGE);
  assert.equal(field.safeParse("10:40").success, false);
  assert.equal(field.safeParse("10:45").success, true);
});
