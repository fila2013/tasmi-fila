import assert from "node:assert/strict";
import test from "node:test";
import { jakartaDateTime, displayTasmiDate } from "../src/lib/tasmi/presentation.ts";
import { readInputGate } from "../src/lib/tasmi/input-gate.ts";

test("school default date/time crosses UTC midnight correctly and never yields 24:00", () => {
  assert.deepEqual(jakartaDateTime(new Date("2026-10-22T17:00:00Z")), { date: "2026-10-23", time: "00:00" });
  assert.deepEqual(jakartaDateTime(new Date("2024-02-28T17:30:00Z")), { date: "2024-02-29", time: "00:30" });
  assert.deepEqual(jakartaDateTime(new Date("2026-12-31T18:07:00Z")), { date: "2027-01-01", time: "01:07" });
});

test("date display preserves the selected Gregorian day in WIB", () => {
  assert.match(displayTasmiDate("2024-02-29"), /^29 Feb 2024$/);
  assert.match(displayTasmiDate("2026-10-23"), /^23 Okt 2026$/);
  assert.equal(displayTasmiDate("invalid"), "invalid");
});

test("page input gate fails closed for missing, malformed, denied and unavailable settings", async () => {
  for (const [response, expected] of [
    [{ data: { is_input_session_active: true }, error: null }, "open"],
    [{ data: { is_input_session_active: false }, error: null }, "closed"],
    [{ data: null, error: null }, "unavailable"],
    [{ data: { is_input_session_active: "false" }, error: null }, "unavailable"],
    [{ data: { is_input_session_active: true }, error: { code: "42501" } }, "unavailable"],
  ]) {
    const calls = [];
    const query = {
      select(value) { calls.push(["select", value]); return query; },
      eq(key, value) { calls.push(["eq", key, value]); return query; },
      async maybeSingle() { return response; },
    };
    assert.equal(await readInputGate({ from(table) { calls.push(["from", table]); return query; } }), expected);
    assert.deepEqual(calls, [["from", "system_settings"], ["select", "is_input_session_active"], ["eq", "id", 1]]);
  }
  assert.equal(await readInputGate({ from() { throw new Error("private provider error"); } }), "unavailable");
});
