import assert from "node:assert/strict";
import test from "node:test";
import { deleteMonitoringDate, deleteMonitoringRecord } from "../src/lib/admin/monitoring-delete.ts";

const actor = { id: "10000000-0000-4000-8000-000000000001", role: "admin", is_active: true };
const id = "20000000-0000-4000-8000-000000000001";
const revision = "2026-10-30T09:00:00.123456+07:00";
const date = "2026-10-30";
const singleInput = { id, expected_updated_at: revision };
const bulkInput = { date, confirmation: date };

function fixture(response = { data: { id }, error: null }) {
  const calls = [];
  const query = {
    delete() { calls.push(["delete"]); return query; },
    eq(...args) { calls.push(["eq", ...args]); return query; },
    select(...args) { calls.push(["select", ...args]); return query; },
    async maybeSingle() { calls.push(["maybeSingle"]); return finish(); },
  };
  function finish() { if (response instanceof Error) throw response; return response; }
  const client = {
    from(table) { calls.push(["from", table]); return query; },
    async rpc(...args) { calls.push(["rpc", ...args]); return finish(); },
  };
  return { calls, client, actor };
}

test("delete operations reject inactive, nonadmin, missing and forged actor identities before any request", async () => {
  for (const invalid of [null, {}, { ...actor, id: "fake" }, { ...actor, role: "guru" }, { ...actor, is_active: false }, { ...actor, is_active: "true" }]) {
    for (const [operation, input] of [[deleteMonitoringRecord, singleInput], [deleteMonitoringDate, bulkInput]]) {
      const setup = fixture();
      assert.match((await operation(input, { ...setup, actor: invalid })).error, /Admin aktif/);
      assert.deepEqual(setup.calls, []);
    }
  }
});

test("single deletion requires an exact record and unmodified original timestamp", async () => {
  const setup = fixture();
  assert.deepEqual(await deleteMonitoringRecord(singleInput, setup), { success: "Data Tasmi’ berhasil dihapus.", deletedCount: 1 });
  assert.deepEqual(setup.calls, [["from", "tasmi_records"], ["delete"], ["eq", "id", id], ["eq", "updated_at", revision], ["select", "id"], ["maybeSingle"]]);
  for (const input of [null, [], {}, { id }, { ...singleInput, id: "bad" }, { ...singleInput, expected_updated_at: "today" }, { ...singleInput, status: "all" }]) {
    const invalid = fixture();
    assert.ok((await deleteMonitoringRecord(input, invalid)).error);
    assert.deepEqual(invalid.calls, []);
  }
});

test("stale, missing or already-deleted rows do not get reported as successfully deleted", async () => {
  const result = await deleteMonitoringRecord(singleInput, fixture({ data: null, error: null }));
  assert.match(result.error, /sudah berubah, sudah dihapus/);
  assert.equal(result.deletedCount, undefined);
});

test("single deletion preserves uncertain outcomes and never automatically retries", async () => {
  for (const response of [new Error("offline"), { data: null, error: { code: "23503" } }, { data: { id: actor.id }, error: null }]) {
    const setup = fixture(response);
    const result = await deleteMonitoringRecord(singleInput, setup);
    assert.match(result.error, /belum dapat dipastikan/);
    assert.equal(result.deletedCount, undefined);
    assert.equal(setup.calls.filter(([name]) => name === "delete").length, 1);
  }
  assert.match((await deleteMonitoringRecord(singleInput, fixture({ data: null, error: { code: "42501" } }))).error, /Admin aktif/);
});

test("bulk deletion needs one valid date and exactly matching typed confirmation, without extra filters", async () => {
  for (const input of [null, [], {}, { date }, { date: "2026-02-30", confirmation: "2026-02-30" },
    { date: "0999-12-31", confirmation: "0999-12-31" }, { date: [date], confirmation: date },
    { date, confirmation: "" }, { date, confirmation: null }, { date, confirmation: `${date} ` },
    { date, confirmation: "HAPUS SEMUA" }, { date, confirmation: "2026-10-29" }, { ...bulkInput, teacher_id: actor.id }, { ...bulkInput, status: "pending" }]) {
    const setup = fixture();
    assert.ok((await deleteMonitoringDate(input, setup)).error);
    assert.deepEqual(setup.calls, []);
  }
});

test("bulk deletion performs exactly one date-scoped RPC and reports its actual whole-day count", async () => {
  const setup = fixture({ data: 53, error: null });
  const result = await deleteMonitoringDate(bulkInput, setup);
  assert.equal(result.deletedCount, 53);
  assert.match(result.success, /53.*2026-10-30/);
  assert.deepEqual(setup.calls, [["rpc", "delete_tasmi_records_for_date", { p_date: date, p_confirmation: date }]]);
  const empty = await deleteMonitoringDate(bulkInput, fixture({ data: 0, error: null }));
  assert.equal(empty.deletedCount, 0);
  assert.match(empty.success, /Tidak ada data/);
});

test("bulk deletion rejects malformed results and reports ambiguous errors without another destructive call", async () => {
  for (const response of [new Error("timeout"), { data: null, error: { code: "PGRST202" } },
    { data: null, error: null }, { data: "5", error: null }, { data: -1, error: null }, { data: 1.5, error: null }]) {
    const setup = fixture(response);
    const result = await deleteMonitoringDate(bulkInput, setup);
    assert.match(result.error, /belum dapat dipastikan/);
    assert.equal(result.deletedCount, undefined);
    assert.equal(setup.calls.length, 1);
  }
  assert.match((await deleteMonitoringDate(bulkInput, fixture({ data: null, error: { code: "42501" } }))).error, /Admin aktif/);
});
