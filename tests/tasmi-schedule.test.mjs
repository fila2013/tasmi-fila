import assert from "node:assert/strict";
import test from "node:test";
import { listGlobalSchedule, parseScheduleDate, parseSchedulePage, shiftScheduleDate, scheduleHref, SCHEDULE_PAGE_SIZE } from "../src/lib/tasmi/schedule.ts";

const actor = { id: "10000000-0000-4000-8000-000000000001", role: "guru", is_active: true };
const date = "2026-10-29";
const row = { id: "20000000-0000-4000-8000-000000000001", tasmi_date: date, tasmi_time: "08:00:00", student_name: "Siswa A", class_name: "Kelas 1", class_color: "#008000", teacher_name: "Guru Lain" };
function fixture(response = { data: [row], count: 1, error: null }) {
  const calls = [];
  const query = {
    order(...args) { calls.push(["order", ...args]); return query; },
    async range(...args) { calls.push(["range", ...args]); if (response instanceof Error) throw response; return response; },
  };
  return { calls, client: { rpc(...args) { calls.push(["rpc", ...args]); return query; } }, actor };
}

test("schedule defaults to the current WIB date rather than the UTC date", () => {
  assert.equal(parseScheduleDate(undefined, new Date("2026-10-28T18:00:00Z")).data, date);
  assert.equal(parseScheduleDate("2028-02-29").success, true);
  for (const input of ["2026-02-29", "2026-13-01", "2026-04-31", "0999-12-31", "10000-01-01", "", [date], null, 1]) {
    assert.equal(parseScheduleDate(input).success, false);
  }
});

test("day navigation handles month/year/leap boundaries and preserves selected date in pagination", () => {
  assert.equal(shiftScheduleDate("2028-02-28", 1), "2028-02-29");
  assert.equal(shiftScheduleDate("2027-01-01", -1), "2026-12-31");
  assert.equal(shiftScheduleDate("1000-01-01", -1), null);
  assert.equal(shiftScheduleDate("9999-12-31", 1), null);
  assert.equal(shiftScheduleDate("invalid", 1), null);
  assert.equal(scheduleHref(date), `/guru/jadwal?date=${date}`);
  assert.equal(scheduleHref(date, 2), `/guru/jadwal?date=${date}&page=2`);
  for (const value of [undefined, [], "-1", "1.5", "01", "Infinity", "9".repeat(30)]) assert.equal(parseSchedulePage(value), 1);
  assert.equal(parseSchedulePage("2"), 2);
  assert.equal(parseSchedulePage("100001"), 100000);
});

test("active Guru requests a limited RPC projection with chronological ordering and pagination", async () => {
  const setup = fixture();
  const result = await listGlobalSchedule(date, undefined, setup);
  assert.deepEqual(result, { records: [row], total: 1, page: 1 });
  assert.deepEqual(setup.calls, [
    ["rpc", "get_global_tasmi_schedule", { p_date: date }, { count: "exact" }],
    ["order", "tasmi_date", { ascending: true }], ["order", "tasmi_time", { ascending: true }],
    ["order", "id", { ascending: true }], ["range", 0, SCHEDULE_PAGE_SIZE - 1],
  ]);
  const second = fixture({ data: [row], count: 51, error: null });
  assert.equal((await listGlobalSchedule(date, "2", second)).records.length, 1);
  assert.deepEqual(second.calls.at(-1), ["range", 50, 99]);
});

test("wrong roles, inactive and invalid actors never reach the database", async () => {
  for (const invalid of [null, {}, { ...actor, id: "fake" }, { ...actor, role: "admin" }, { ...actor, is_active: false }, { ...actor, is_active: "true" }]) {
    const setup = fixture();
    assert.match((await listGlobalSchedule(date, undefined, { ...setup, actor: invalid })).error, /Guru aktif/);
    assert.deepEqual(setup.calls, []);
  }
});

test("malformed dates fail closed without substituting today or querying all records", async () => {
  for (const input of [undefined, "", [date], "2026-02-30", "date.eq.*", null]) {
    const setup = fixture();
    const result = await listGlobalSchedule(input, undefined, setup);
    assert.match(result.error, /tanggal/);
    assert.deepEqual(setup.calls, []);
  }
});

test("empty and out-of-range pages stay distinct from service failures", async () => {
  assert.deepEqual(await listGlobalSchedule(date, undefined, fixture({ data: [], count: 0, error: null })), { records: [], total: 0, page: 1 });
  assert.deepEqual(await listGlobalSchedule(date, "3", fixture({ data: [], count: 51, error: null })), { records: [], total: 51, page: 3 });
  for (const response of [new Error("network"), { data: null, count: null, error: { code: "PGRST202" } },
    { data: [row], count: 2, error: null }, { data: [row], count: null, error: null },
    { data: [{ ...row, tasmi_date: "2026-10-30" }], count: 1, error: null },
    { data: [{ ...row, class_color: "url(evil)" }], count: 1, error: null },
    { data: [row, row], count: 2, error: null }]) {
    const result = await listGlobalSchedule(date, undefined, fixture(response));
    assert.match(result.error, /belum dapat dimuat/);
    assert.deepEqual(result.records, []);
  }
});

test("the schedule service only passes approved display fields to the UI", async () => {
  const result = await listGlobalSchedule(date, undefined, fixture({ data: [{ ...row, score_tajwid: 90, username: "private", teacher_id: actor.id }], count: 1, error: null }));
  assert.deepEqual(result.records, [row]);
});

test("global schedule retains optional father names for display without changing student names", async () => {
  for (const father_name of ["Abdullah", null, ""]) {
    const result = await listGlobalSchedule(date, undefined, fixture({ data: [{ ...row, father_name }], count: 1, error: null }));
    assert.equal(result.records[0].father_name, father_name);
    assert.equal(result.records[0].student_name, row.student_name);
  }
  const invalid = await listGlobalSchedule(date, undefined, fixture({ data: [{ ...row, father_name: 12 }], count: 1, error: null }));
  assert.ok(invalid.error);
  assert.deepEqual(invalid.records, []);
});
