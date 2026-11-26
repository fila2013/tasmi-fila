import assert from "node:assert/strict";
import test from "node:test";
import { monitoringNamesSchema, updateMonitoringNames } from "../src/lib/admin/monitoring-names.ts";

const actor = { id: "10000000-0000-4000-8000-000000000001", role: "admin", is_active: true };
const id = "20000000-0000-4000-8000-000000000001";
const revision = "2026-11-25T09:00:00.123456+07:00";
const input = { id, expected_updated_at: revision, student_name: "  Ahmad Hafizh  ", father_name: "  Hasan  " };
function fixture(response = { data: { id }, error: null }) {
  const calls = [];
  const query = {
    update(...args) { calls.push(["update", ...args]); return query; },
    eq(...args) { calls.push(["eq", ...args]); return query; },
    select(...args) { calls.push(["select", ...args]); return query; },
    async maybeSingle() { if (response instanceof Error) throw response; return response; },
  };
  return { actor, calls, client: { from(table) { calls.push(["from", table]); return query; } } };
}

test("name edit trims both names and accepts optional/empty father as null", () => {
  assert.deepEqual(monitoringNamesSchema.parse({ student_name: "  Ai  ", father_name: "  Hasan  " }), { student_name: "Ai", father_name: "Hasan" });
  for (const father of [null, undefined, "", " \t\n ", "\u00a0\u3000"]) {
    assert.equal(monitoringNamesSchema.parse({ student_name: "Ahmad", father_name: father }).father_name, null);
  }
  for (const student_name of ["", " ", "a", " a ", null, 12, "A".repeat(151)]) assert.equal(monitoringNamesSchema.safeParse({ student_name }).success, false);
  for (const father_name of [12, {}, "B".repeat(151)]) assert.equal(monitoringNamesSchema.safeParse({ student_name: "Ahmad", father_name }).success, false);
  assert.equal(monitoringNamesSchema.safeParse({ student_name: "A".repeat(150), father_name: "B".repeat(150) }).success, true);
});

test("only an active authenticated Admin profile may use the name edit service", async () => {
  for (const invalid of [null, {}, { ...actor, role: "guru" }, { ...actor, is_active: false }, { ...actor, is_active: "true" }, { ...actor, id: "forged" }]) {
    const setup = fixture();
    assert.match((await updateMonitoringNames(input, { ...setup, actor: invalid })).error, /Admin aktif/);
    assert.deepEqual(setup.calls, []);
  }
});

test("name edit writes exactly two columns with UUID and original microsecond revision checks", async () => {
  const setup = fixture();
  assert.ok((await updateMonitoringNames(input, setup)).success);
  assert.deepEqual(setup.calls, [
    ["from", "tasmi_records"], ["update", { student_name: "Ahmad Hafizh", father_name: "Hasan" }],
    ["eq", "id", id], ["eq", "updated_at", revision], ["select", "id"],
  ]);
  const empty = fixture();
  assert.ok((await updateMonitoringNames({ ...input, father_name: "  " }, empty)).success);
  assert.equal(empty.calls[1][1].father_name, null);
});

test("forged schedule, score, status, class, teacher and audit columns are rejected before mutation", async () => {
  for (const field of ["tasmi_date", "tasmi_time", "class_id", "juz_details", "is_mutqin", "score_fashohah", "score_tajwid", "score_kelancaran", "score_kompilasi", "status", "teacher_id", "verified_by", "verified_at", "role"]) {
    const setup = fixture();
    assert.ok((await updateMonitoringNames({ ...input, [field]: "forged" }, setup)).error);
    assert.deepEqual(setup.calls, []);
  }
  for (const invalid of [null, {}, { ...input, id: "bad" }, { ...input, expected_updated_at: "today" }, { ...input, student_name: " a " }, { ...input, father_name: "B".repeat(151) }]) {
    const setup = fixture();
    assert.ok((await updateMonitoringNames(invalid, setup)).error);
    assert.deepEqual(setup.calls, []);
  }
  const result = await updateMonitoringNames({ ...input, student_name: " " }, fixture());
  assert.match(result.fieldErrors.student_name[0], /minimal 2/);
});

test("stale/deleted/inaccessible rows require reload and never report a successful save", async () => {
  const setup = fixture({ data: null, error: null });
  const result = await updateMonitoringNames(input, setup);
  assert.match(result.error, /Catatan sudah berubah/);
  assert.equal(result.reloadRequired, true);
  assert.equal(result.success, undefined);
  assert.equal(setup.calls.filter(([name]) => name === "update").length, 1);
});

test("RLS errors are denied; ambiguous network/database outcomes never retry automatically", async () => {
  assert.match((await updateMonitoringNames(input, fixture({ data: null, error: { code: "42501" } }))).error, /Admin aktif/);
  for (const response of [new Error("offline"), { data: null, error: { code: "23514" } }, { data: { id: actor.id }, error: null }]) {
    const setup = fixture(response);
    const result = await updateMonitoringNames(input, setup);
    assert.match(result.error, /belum dapat dipastikan/);
    assert.equal(result.reloadRequired, true);
    assert.equal(result.success, undefined);
    assert.equal(setup.calls.filter(([name]) => name === "update").length, 1);
  }
});
