import assert from "node:assert/strict";
import test from "node:test";
import { createTasmiRecord } from "../src/lib/tasmi/records.ts";
import { SLOT_CONFLICT_MESSAGE } from "../src/lib/tasmi/slots.ts";

const classId = "10000000-0000-4000-8000-000000000001";
const teacherId = "20000000-0000-4000-8000-000000000001";
const recordId = "30000000-0000-4000-8000-000000000001";
const valid = {
  student_name: "  Nama Siswa  ", class_id: classId, tasmi_date: "2026-10-23", tasmi_time: "09:30",
  is_mutqin: true, juz_details: [30, 28, 29], score_fashohah: 86, score_tajwid: 89, score_kelancaran: 92, score_kompilasi: 95,
};

function fixture({
  actor = { id: teacherId, role: "guru", is_active: true },
  settings = { data: { is_input_session_active: true }, error: null },
  schoolClass = { data: { id: classId, is_active: true }, error: null },
  availability = { data: [], count: 0, error: null },
  record = { data: { id: recordId }, error: null }, throwAt,
} = {}) {
  const calls = [];
  const results = { system_settings: settings, classes: schoolClass, tasmi_records: record };
  return {
    calls,
    dependencies: {
      actor,
      client: {
        rpc(...args) {
          calls.push(["rpc", ...args]);
          const query = {
            select(...args) { calls.push(["rpc-select", ...args]); return query; },
            order(...args) { calls.push(["rpc-order", ...args]); return query; },
            async range(...args) {
              calls.push(["rpc-range", ...args]);
              if (throwAt === "schedule") throw new Error("private secret provider text");
              return availability;
            },
          };
          return query;
        },
        from(table) {
          calls.push(["from", table]);
          const query = {
            select(value) { calls.push(["select", table, value]); return query; },
            eq(key, value) { calls.push(["eq", table, key, value]); return query; },
            insert(value) { calls.push(["insert", table, value]); return query; },
            async maybeSingle() {
              if (throwAt === table) throw new Error("private secret provider text");
              return results[table];
            },
          };
          return query;
        },
      },
    },
  };
}

function assertNoInsert(calls) { assert.equal(calls.some(([operation]) => operation === "insert"), false); }

test("only a verified active Guru with UUID identity reaches the database", async () => {
  for (const actor of [null, undefined, {}, { id: teacherId, role: "admin", is_active: true }, { id: teacherId, role: "guru", is_active: false }, { id: teacherId, role: "guru", is_active: "true" }, { id: "bad", role: "guru", is_active: true }, { id: null, role: "guru", is_active: true }, { id: teacherId, role: "Guru", is_active: true }]) {
    const f = fixture({ actor });
    // Explicit undefined is a malformed dependency, rather than fixture's default actor.
    if (actor === undefined) f.dependencies.actor = undefined;
    assert.match((await createTasmiRecord(valid, f.dependencies)).error, /Guru aktif/);
    assert.deepEqual(f.calls, []);
  }
});

test("invalid input, missing fields, string scores, and role attribution extras cannot trigger reads or writes", async () => {
  for (const input of [null, {}, { ...valid, score_tajwid: "90" }, { ...valid, score_tajwid: 96 }, { ...valid, tasmi_date: "2026-02-30" }, { ...valid, tasmi_time: "09:31" }, { ...valid, teacher_id: classId }, { ...valid, status: "telah_tertasmi" }, { ...valid, verified_by: teacherId }]) {
    const f = fixture();
    const result = await createTasmiRecord(input, f.dependencies);
    assert.match(result.error, /Periksa kembali/);
    assert.equal(result.success, undefined);
    assert.deepEqual(f.calls, []);
  }
});

test("closed, unavailable, missing, or nonboolean session state fails closed before class lookup", async () => {
  for (const settings of [
    { data: { is_input_session_active: false }, error: null }, { data: { is_input_session_active: "true" }, error: null },
    { data: { is_input_session_active: 1 }, error: null }, { data: {}, error: null }, { data: null, error: null },
    { data: null, error: { code: "42501", message: "private" } },
    { data: { is_input_session_active: true }, error: { code: "bad", message: "private" } },
  ]) {
    const f = fixture({ settings });
    const result = await createTasmiRecord(valid, f.dependencies);
    assert.ok(result.error);
    assert.equal(result.success, undefined);
    assert.equal(f.calls.some(([operation, table]) => operation === "from" && table !== "system_settings"), false);
    assertNoInsert(f.calls);
    assert.ok(!JSON.stringify(result).includes("private"));
  }
});

test("the selected class must still exist and have explicit active state", async () => {
  for (const schoolClass of [
    { data: null, error: null }, { data: { id: classId, is_active: false }, error: null },
    { data: { id: classId, is_active: "true" }, error: null }, { data: { id: teacherId, is_active: true }, error: null },
    { data: { id: classId }, error: null }, { data: null, error: { message: "private" } },
  ]) {
    const f = fixture({ schoolClass });
    const result = await createTasmiRecord(valid, f.dependencies);
    assert.ok(result.error);
    assertNoInsert(f.calls);
    assert.ok(!JSON.stringify(result).includes("private"));
  }
});

test("success checks singleton session and active class before a single RLS-bound pending insert", async () => {
  const f = fixture();
  const result = await createTasmiRecord(valid, f.dependencies);
  assert.equal(result.recordId, recordId);
  assert.match(result.success, /menunggu verifikasi Admin/);
  assert.deepEqual(f.calls, [
    ["from", "system_settings"], ["select", "system_settings", "is_input_session_active"], ["eq", "system_settings", "id", 1],
    ["from", "classes"], ["select", "classes", "id, is_active"], ["eq", "classes", "id", classId], ["eq", "classes", "is_active", true],
    ["rpc", "get_global_tasmi_schedule", { p_date: valid.tasmi_date }, { count: "exact" }],
    ["rpc-select", "id, tasmi_date, tasmi_time"], ["rpc-order", "tasmi_date", { ascending: true }],
    ["rpc-order", "tasmi_time", { ascending: true }], ["rpc-order", "id", { ascending: true }], ["rpc-range", 0, 499],
    ["from", "tasmi_records"], ["insert", "tasmi_records", {
      student_name: "Nama Siswa", father_name: null, class_id: classId, tasmi_date: "2026-10-23", tasmi_time: "09:30",
      is_mutqin: true, juz_details: [28, 29, 30], score_fashohah: 86, score_tajwid: 89, score_kelancaran: 92, score_kompilasi: 95,
      teacher_id: teacherId, status: "pending",
    }], ["select", "tasmi_records", "id"],
  ]);
  const payload = f.calls.find(([operation]) => operation === "insert")[2];
  for (const key of ["id", "verified_at", "verified_by", "created_at", "updated_at", "role"]) assert.equal(Object.hasOwn(payload, key), false);
  assert.deepEqual(valid.juz_details, [30, 28, 29]);
});

test("non-Mutqin single-Juz data is submitted with its original explicit false flag", async () => {
  const f = fixture();
  assert.ok((await createTasmiRecord({ ...valid, is_mutqin: false, juz_details: [30] }, f.dependencies)).success);
  const payload = f.calls.find(([operation]) => operation === "insert")[2];
  assert.equal(payload.is_mutqin, false);
  assert.deepEqual(payload.juz_details, [30]);
});

test("father name is persisted as trimmed text or null without changing attribution", async () => {
  for (const [father_name, expected] of [["  Ahmad  ", "Ahmad"], [null, null], ["", null], ["\t \n", null]]) {
    const f = fixture();
    assert.ok((await createTasmiRecord({ ...valid, father_name }, f.dependencies)).success);
    const payload = f.calls.find(([operation]) => operation === "insert")[2];
    assert.equal(payload.father_name, expected);
    assert.equal(payload.student_name, "Nama Siswa");
    assert.equal(payload.teacher_id, teacherId);
    assert.equal(payload.status, "pending");
  }
});

test("invalid father names fail validation before any database access", async () => {
  for (const father_name of ["a".repeat(151), 123, false, {}, []]) {
    const f = fixture();
    const result = await createTasmiRecord({ ...valid, father_name }, f.dependencies);
    assert.ok(result.fieldErrors?.father_name);
    assert.deepEqual(f.calls, []);
  }
});

test("a missing or malformed returned record cannot be reported as a successful insert", async () => {
  for (const data of [null, {}, { id: "bad" }, { id: null }]) {
    const f = fixture({ record: { data, error: null } });
    const result = await createTasmiRecord(valid, f.dependencies);
    assert.ok(result.error);
    assert.match(result.error, /Periksa daftar data/);
    assert.equal(result.success, undefined);
    assert.equal(result.recordId, undefined);
    assert.equal(f.calls.filter(([operation]) => operation === "insert").length, 1);
  }
});

test("RLS changes and stale classes are safely reported without bypassing policy or retrying", async () => {
  for (const code of ["42501", "23503", "23001", "23514", "22007", "22008", "22P02", "unknown"]) {
    const f = fixture({ record: { data: null, error: { code, message: "private secret provider text" } } });
    const result = await createTasmiRecord(valid, f.dependencies);
    assert.ok(result.error);
    assert.equal(result.success, undefined);
    assert.equal(result.recordId, undefined);
    assert.ok(!JSON.stringify(result).includes("private"));
    assert.equal(f.calls.filter(([operation]) => operation === "insert").length, 1);
  }
  const stale = await createTasmiRecord(valid, fixture({ record: { data: null, error: { code: "42501" } } }).dependencies);
  assert.match(stale.error, /Sesi input atau akses akun/);
});

test("network failures at each stage are sanitized; uncertain inserts are never retried", async () => {
  for (const throwAt of ["system_settings", "classes", "tasmi_records"]) {
    const f = fixture({ throwAt });
    const result = await createTasmiRecord(valid, f.dependencies);
    assert.ok(result.error);
    assert.equal(result.success, undefined);
    assert.match(result.error, /Periksa daftar data/);
    assert.ok(!JSON.stringify(result).includes("private"));
    assert.equal(f.calls.filter(([operation]) => operation === "insert").length, throwAt === "tasmi_records" ? 1 : 0);
  }
});

test("server fetches other owners' schedules and rejects overlap in either direction before inserting", async () => {
  for (const tasmi_time of ["09:00:00", "09:30:00", "10:00:00", "09:29:59.999999"]) {
    const f = fixture({ availability: { data: [{ id: recordId, tasmi_date: valid.tasmi_date, tasmi_time }], count: 1, error: null } });
    const result = await createTasmiRecord(valid, f.dependencies);
    assert.deepEqual(result.fieldErrors?.tasmi_time, [SLOT_CONFLICT_MESSAGE]);
    assertNoInsert(f.calls);
  }
  for (const tasmi_time of ["08:50:00", "10:10:00"]) {
    const f = fixture({ availability: { data: [{ id: recordId, tasmi_date: valid.tasmi_date, tasmi_time }], count: 1, error: null } });
    assert.ok((await createTasmiRecord(valid, f.dependencies)).success);
  }
});

test("unavailable or incomplete availability fails closed without a pending insert", async () => {
  for (const availability of [
    { data: null, count: null, error: { code: "PGRST202", message: "private" } },
    { data: [], count: 1, error: null }, { data: [], count: null, error: null },
  ]) {
    const f = fixture({ availability });
    const result = await createTasmiRecord(valid, f.dependencies);
    assert.ok(result.error);
    assertNoInsert(f.calls);
    assert.ok(!JSON.stringify(result).includes("private"));
  }
  const f = fixture({ throwAt: "schedule" });
  assert.ok((await createTasmiRecord(valid, f.dependencies)).error);
  assertNoInsert(f.calls);
});

test("atomic database conflict and transaction retry errors are distinguished without automatic resubmission", async () => {
  const conflict = fixture({ record: { data: null, error: { code: "23P01", message: "private" } } });
  const result = await createTasmiRecord(valid, conflict.dependencies);
  assert.deepEqual(result.fieldErrors?.tasmi_time, [SLOT_CONFLICT_MESSAGE]);
  assert.equal(result.error, SLOT_CONFLICT_MESSAGE);
  assert.equal(conflict.calls.filter(([operation]) => operation === "insert").length, 1);
  for (const code of ["40001", "40P01"]) {
    const f = fixture({ record: { data: null, error: { code, message: "private" } } });
    const result = await createTasmiRecord(valid, f.dependencies);
    assert.match(result.error, /Data belum tersimpan/);
    assert.equal(result.success, undefined);
    assert.ok(!JSON.stringify(result).includes("private"));
    assert.equal(f.calls.filter(([operation]) => operation === "insert").length, 1);
  }
});
