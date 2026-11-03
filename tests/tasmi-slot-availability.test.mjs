import assert from "node:assert/strict";
import test from "node:test";
import { loadSlotAvailability, SLOT_FETCH_BATCH_SIZE, SLOT_FETCH_MAX_ROWS } from "../src/lib/tasmi/slot-availability.ts";

const actor = { id: "10000000-0000-4000-8000-000000000001", role: "guru", is_active: true };
const date = "2026-10-29";
const row = (index = 1, time = "08:00:00") => ({ id: `70000000-0000-4000-8000-${String(index).padStart(12, "0")}`, tasmi_date: date, tasmi_time: time });
function fixture(responses = [{ data: [], count: 0, error: null }]) {
  const calls = [];
  let index = 0;
  const query = {
    select(...args) { calls.push(["select", ...args]); return query; },
    order(...args) { calls.push(["order", ...args]); return query; },
    async range(...args) {
      calls.push(["range", ...args]);
      const response = responses[index++];
      assert.ok(response, "Unexpected extra RPC page");
      if (response instanceof Error) throw response;
      return response;
    },
  };
  return { calls, actor, client: { rpc(...args) { calls.push(["rpc", ...args]); return query; } } };
}

test("availability denies invalid actors and invalid or missing dates before database access", async () => {
  for (const invalid of [null, {}, { ...actor, role: "admin" }, { ...actor, is_active: false }, { ...actor, is_active: "true" }, { ...actor, id: "spoofed" }]) {
    const setup = fixture();
    assert.ok((await loadSlotAvailability(date, { ...setup, actor: invalid })).error);
    assert.deepEqual(setup.calls, []);
  }
  for (const invalid of [undefined, null, [date], "", "2026-02-29", "2026-04-31", "date.eq.*"]) {
    const setup = fixture();
    assert.ok((await loadSlotAvailability(invalid, setup)).error);
    assert.deepEqual(setup.calls, []);
  }
});

test("availability returns a minimal times-only response and preserves legacy seconds and duplicate times", async () => {
  const setup = fixture([{ data: [{ ...row(), student_name: "Not returned" }, row(2), row(3, "09:31:00.123456")], count: 3, error: null }]);
  assert.deepEqual(await loadSlotAvailability(date, setup), { date, times: ["08:00:00", "08:00:00", "09:31:00.123456"] });
  assert.deepEqual(setup.calls, [
    ["rpc", "get_global_tasmi_schedule", { p_date: date }, { count: "exact" }],
    ["select", "id, tasmi_date, tasmi_time"],
    ["order", "tasmi_date", { ascending: true }], ["order", "tasmi_time", { ascending: true }],
    ["order", "id", { ascending: true }], ["range", 0, SLOT_FETCH_BATCH_SIZE - 1],
  ]);
});

test("all 1001 slots are read across pages rather than silently truncating at 1000", async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => row(i + 1));
  const setup = fixture([0, 500, 1000].map((start) => ({ data: rows.slice(start, start + 500), count: 1001, error: null })));
  const result = await loadSlotAvailability(date, setup);
  assert.equal(result.error, undefined);
  assert.equal(result.times.length, 1001);
  assert.deepEqual(setup.calls.filter(([operation]) => operation === "range"), [["range", 0, 499], ["range", 500, 999], ["range", 1000, 1499]]);
});

test("zero schedules are a valid success, while excessive schedules fail with no partial data", async () => {
  assert.deepEqual(await loadSlotAvailability(date, fixture()), { date, times: [] });
  const result = await loadSlotAvailability(date, fixture([{ data: [], count: SLOT_FETCH_MAX_ROWS + 1, error: null }]));
  assert.match(result.error, /10.000/);
  assert.deepEqual(result.times, []);
});

test("malformed, mismatched, duplicated or truncated slot pages fail closed and never leak errors", async () => {
  for (const response of [new Error("private secret"), { data: null, count: null, error: { message: "private secret" } },
    { data: [], count: null, error: null }, { data: [], count: -1, error: null },
    { data: [], count: 1, error: null }, { data: [row()], count: 0, error: null },
    { data: [row(), row()], count: 2, error: null },
    { data: [{ ...row(), tasmi_date: "2026-10-30" }], count: 1, error: null },
    { data: [row(1, "24:00:00")], count: 1, error: null },
    { data: [{ ...row(), id: "fake" }], count: 1, error: null }]) {
    const result = await loadSlotAvailability(date, fixture([response]));
    assert.ok(result.error);
    assert.deepEqual(result.times, []);
    assert.ok(!JSON.stringify(result).includes("private"));
  }
});

test("a changed total, duplicate ID across pages, or second-page failure discards already loaded slots", async () => {
  const first = Array.from({ length: 500 }, (_, i) => row(i + 1));
  for (const second of [
    { data: [row(501)], count: 502, error: null },
    { data: [row(1)], count: 501, error: null },
    { data: null, count: null, error: { code: "42501" } }, new Error("private"),
  ]) {
    const result = await loadSlotAvailability(date, fixture([{ data: first, count: 501, error: null }, second]));
    assert.ok(result.error);
    assert.deepEqual(result.times, []);
  }
});
