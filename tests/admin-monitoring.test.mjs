import assert from "node:assert/strict";
import test from "node:test";
import {
  listMonitoringRecords, loadMonitoringExport, verifyTasmiRecord,
  parseMonitoringFilters, parseMonitoringPage, MONITORING_PAGE_SIZE, MONITORING_SELECT,
} from "../src/lib/admin/monitoring.ts";
import { monitoringHref, monitoringExportHref } from "../src/lib/admin/monitoring-links.ts";

const adminId = "a0000000-0000-4000-8000-000000000001";
const teacherId = "b0000000-0000-4000-8000-000000000001";
const classId = "c0000000-0000-4000-8000-000000000001";
const recordId = "d0000000-0000-4000-8000-000000000001";
const token = "2026-10-24T09:31:12.123456+07:00";
const actor = { id: adminId, role: "admin", is_active: true };
const filters = { status: "all", teacher_id: "", class_id: "" };
const verified = { id: recordId, status: "telah_tertasmi", verified_by: adminId, verified_at: "2026-10-24T09:35:00.123456+07:00" };

function record(index = 1) {
  return {
    id: `d0000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    student_name: `Siswa ${index}`, class_id: classId, teacher_id: teacherId,
    tasmi_date: "2026-10-24", tasmi_time: "09:00:00", juz_details: [28, 29, 30], is_mutqin: true,
    score_fashohah: 91, score_tajwid: 90, score_kelancaran: 92, score_kompilasi: 90,
    status: "pending", verified_at: null, verified_by: null, created_at: token, updated_at: token,
    school_class: { name: "Kelas lama", color_code: "#008800", is_active: false },
    teacher: { full_name: "Guru lama", username: "guru.lama", is_active: false },
  };
}

function fixture({ responses = [{ data: [], count: 0, error: null }], admin = actor } = {}) {
  const calls = [];
  let responseIndex = 0;
  const client = {
    from(table) {
      calls.push(["from", table]);
      const query = {
        select(...args) { calls.push(["select", ...args]); return query; },
        update(input) { calls.push(["update", input]); return query; },
        eq(...args) { calls.push(["eq", ...args]); return query; },
        order(...args) { calls.push(["order", ...args]); return query; },
        async range(...args) { calls.push(["range", ...args]); return response(); },
        async maybeSingle() { calls.push(["maybeSingle"]); return response(); },
      };
      function response() {
        const result = responses[responseIndex++];
        assert.ok(result, "Unexpected extra database request");
        if (result instanceof Error) throw result;
        return result;
      }
      return query;
    },
  };
  return { calls, dependencies: { client, actor: admin } };
}

test("monitoring filters default safely and accept only known enum values and UUIDs", () => {
  assert.deepEqual(parseMonitoringFilters(undefined), { success: true, filters });
  assert.deepEqual(parseMonitoringFilters({}), { success: true, filters });
  for (const status of ["pending", "telah_tertasmi", "all"]) {
    const input = { status, teacher_id: teacherId, class_id: classId };
    assert.deepEqual(parseMonitoringFilters(input), { success: true, filters: input });
  }
  for (const input of [null, [], "all", { status: "verified" }, { status: [] }, { teacher_id: null }, { teacher_id: "*" },
    { class_id: "id),status.eq.pending" }, { class_id: 12 }, { status: "all", role: "admin" }]) {
    assert.equal(parseMonitoringFilters(input).success, false);
  }
});

test("date filters preserve optional compatibility and validate complete Gregorian dates", () => {
  assert.deepEqual(parseMonitoringFilters(undefined), { success: true, filters });
  for (const date of ["", "2026-10-30", "2028-02-29", "1000-01-01", "9999-12-31"]) {
    assert.deepEqual(parseMonitoringFilters({ date }), { success: true, filters: { ...filters, date } });
  }
  for (const date of [null, [], ["2026-10-30"], ["2026-10-30", "2026-10-31"], 20261030,
    "2026-02-29", "2026-04-31", "2026-13-01", "0999-12-31", "10000-01-01", "2026-1-01", "2026-10-30 ", "eq.*"]) {
    assert.equal(parseMonitoringFilters({ date }).success, false);
  }
});

test("pagination and Excel links retain the selected date with all other filters", () => {
  const selected = { status: "pending", teacher_id: teacherId, class_id: classId, date: "2026-10-30" };
  const pageUrl = new URL(monitoringHref(selected, 3), "https://example.test");
  assert.equal(pageUrl.pathname, "/admin/monitoring");
  assert.equal(pageUrl.searchParams.get("date"), selected.date);
  assert.equal(pageUrl.searchParams.get("page"), "3");
  for (const key of ["status", "teacher_id", "class_id"]) assert.equal(pageUrl.searchParams.get(key), selected[key]);
  const exportUrl = new URL(monitoringExportHref(selected), "https://example.test");
  assert.equal(exportUrl.pathname, "/admin/monitoring/export");
  assert.equal(exportUrl.searchParams.get("date"), selected.date);
  assert.equal(exportUrl.searchParams.has("page"), false);
  assert.equal(monitoringHref({ ...filters, date: "" }), "/admin/monitoring");
  assert.equal(monitoringExportHref(filters), "/admin/monitoring/export");
});

test("pagination rejects malformed values and bounds expensive offsets", () => {
  for (const input of [undefined, null, false, 0, -1, 1.5, NaN, Infinity, "", "0", "-1", "1.5", "1e3", "01", " 2 ", ["2"], "9".repeat(30)]) {
    assert.equal(parseMonitoringPage(input), 1);
  }
  assert.equal(parseMonitoringPage(2), 2);
  assert.equal(parseMonitoringPage("23"), 23);
  assert.equal(parseMonitoringPage("100001"), 100000);
  assert.equal(parseMonitoringPage(100001), 100000);
});

test("all monitoring operations deny invalid, nonadmin, inactive and forged actors before any query", async () => {
  for (const admin of [null, undefined, {}, { ...actor, id: undefined }, { ...actor, id: "spoofed" },
    { ...actor, role: "guru" }, { ...actor, is_active: false }, { ...actor, is_active: "true" }]) {
    for (const operation of [
      (deps) => listMonitoringRecords(filters, 1, deps),
      (deps) => loadMonitoringExport(filters, deps),
      (deps) => verifyTasmiRecord({ id: recordId, expected_updated_at: token }, deps),
    ]) {
      // fixture's default argument deliberately accepts null but undefined needs explicit override.
      const setup = fixture({ admin });
      setup.dependencies.actor = admin;
      const result = await operation(setup.dependencies);
      assert.match(result.error, /tidak memiliki akses/);
      assert.equal(result.success, undefined);
      assert.deepEqual(setup.calls, []);
    }
  }
});

test("invalid filters fail closed for both listing and export without returning all rows", async () => {
  for (const operation of [
    (deps) => listMonitoringRecords({ teacher_id: "bad" }, 1, deps),
    (deps) => loadMonitoringExport({ status: "bad" }, deps),
  ]) {
    const { dependencies, calls } = fixture();
    assert.match((await operation(dependencies)).error, /Filter monitoring/);
    assert.deepEqual(calls, []);
  }
});

test("invalid or repeated dates fail closed before list/export can access all dates", async () => {
  for (const date of ["2026-02-30", ["2026-10-30"], ["2026-10-30", "2026-10-31"], null]) {
    for (const operation of [
      (deps) => listMonitoringRecords({ ...filters, date }, 1, deps),
      (deps) => loadMonitoringExport({ ...filters, date }, deps),
    ]) {
      const setup = fixture();
      assert.match((await operation(setup.dependencies)).error, /Filter monitoring/);
      assert.deepEqual(setup.calls, []);
    }
  }
});

test("date selection is an exact database predicate before chronological pagination", async () => {
  const rows = [record()];
  const setup = fixture({ responses: [{ data: rows, count: 1, error: null }] });
  assert.deepEqual(await listMonitoringRecords({ ...filters, date: "2026-10-24" }, 1, setup.dependencies), { records: rows, total: 1, page: 1 });
  assert.deepEqual(setup.calls, [
    ["from", "tasmi_records"], ["select", MONITORING_SELECT, { count: "exact" }],
    ["eq", "tasmi_date", "2026-10-24"], ["order", "tasmi_date", { ascending: false }],
    ["order", "tasmi_time", { ascending: true }], ["order", "id", { ascending: true }], ["range", 0, 19],
  ]);
  const noDate = fixture();
  await listMonitoringRecords({ ...filters, date: "" }, 1, noDate.dependencies);
  assert.equal(noDate.calls.some(([method, field]) => method === "eq" && field === "tasmi_date"), false);
});

test("listing uses exact GET count, explicit teacher/class foreign keys, deterministic order and inclusive ranges", async () => {
  const selectedFilters = { status: "pending", teacher_id: teacherId, class_id: classId };
  const rows = Array.from({ length: 5 }, (_, i) => record(i + 21));
  const { dependencies, calls } = fixture({ responses: [{ data: rows, count: 25, error: null }] });
  assert.deepEqual(await listMonitoringRecords(selectedFilters, "2", dependencies), { records: rows, total: 25, page: 2 });
  assert.equal(MONITORING_PAGE_SIZE, 20);
  assert.ok(MONITORING_SELECT.includes("teacher:users_profiles!tasmi_records_teacher_id_fkey"));
  assert.ok(MONITORING_SELECT.includes("school_class:classes!tasmi_records_class_id_fkey"));
  assert.ok(!MONITORING_SELECT.includes("!inner"));
  assert.deepEqual(calls, [
    ["from", "tasmi_records"], ["select", MONITORING_SELECT, { count: "exact" }],
    ["eq", "status", "pending"], ["eq", "teacher_id", teacherId], ["eq", "class_id", classId],
    ["order", "tasmi_date", { ascending: false }], ["order", "tasmi_time", { ascending: true }],
    ["order", "id", { ascending: true }], ["range", 20, 39],
  ]);
});

test("listing retains inactive historical relationships and nullable joins without activity filters", async () => {
  const rows = [record(), { ...record(2), school_class: null, teacher: null }];
  const { dependencies, calls } = fixture({ responses: [{ data: rows, count: 2, error: null }] });
  const result = await listMonitoringRecords(filters, 1, dependencies);
  assert.deepEqual(result.records, rows);
  assert.equal(result.error, undefined);
  assert.equal(calls.some(([method]) => method === "eq"), false);
});

test("listing distinguishes a legitimate empty page from missing counts, errors and truncated pages", async () => {
  const empty = await listMonitoringRecords(filters, 5, fixture().dependencies);
  assert.deepEqual(empty, { records: [], total: 0, page: 5 });
  for (const response of [
    { data: null, count: 0, error: null }, { data: [], count: null, error: null },
    { data: [], count: -1, error: null }, { data: [], count: 1.5, error: null },
    { data: [], count: 1, error: null }, { data: [record()], count: 0, error: null },
    { data: [], count: 0, error: { message: "private-provider-secret" } }, new Error("private-provider-secret"),
  ]) {
    const result = await listMonitoringRecords(filters, 1, fixture({ responses: [response] }).dependencies);
    assert.ok(result.error);
    assert.deepEqual(result.records, []);
    assert.equal(JSON.stringify(result).includes("private-provider-secret"), false);
  }
});

test("export fetches every filtered row beyond the API default 1000 row limit", async () => {
  const rows = Array.from({ length: 1201 }, (_, i) => record(i + 1));
  const responses = [
    { data: rows.slice(0, 500), count: 1201, error: null },
    { data: rows.slice(500, 1000), count: 1201, error: null },
    { data: rows.slice(1000), count: 1201, error: null },
    { data: rows.slice(0, 1), count: 1201, error: null },
  ];
  const { dependencies, calls } = fixture({ responses });
  const result = await loadMonitoringExport({ status: "telah_tertasmi", teacher_id: teacherId, class_id: classId, date: "2026-10-24" }, dependencies);
  assert.deepEqual(result, { records: rows });
  assert.deepEqual(calls.filter(([method]) => method === "range"), [
    ["range", 0, 499], ["range", 500, 999], ["range", 1000, 1499], ["range", 0, 0],
  ]);
  for (const column of ["status", "teacher_id", "class_id", "tasmi_date"]) {
    assert.equal(calls.filter(([method, field]) => method === "eq" && field === column).length, 4);
  }
  assert.ok(calls.filter(([method, field]) => method === "eq" && field === "tasmi_date").every(([, , value]) => value === "2026-10-24"));
  assert.equal(calls.filter(([method, field, order]) => method === "order" && field === "tasmi_time" && order.ascending === true).length, 4);
  assert.equal(calls.filter(([method, field, order]) => method === "order" && field === "id" && order.ascending === true).length, 4);
});

test("export handles zero records and a full 500-row boundary without extra empty batches", async () => {
  const none = fixture({ responses: [{ data: [], count: 0, error: null }, { data: [], count: 0, error: null }] });
  assert.deepEqual(await loadMonitoringExport(filters, none.dependencies), { records: [] });
  const rows = Array.from({ length: 500 }, (_, i) => record(i + 1));
  const full = fixture({ responses: [
    { data: rows, count: 500, error: null }, { data: [rows[0]], count: 500, error: null },
  ] });
  assert.equal((await loadMonitoringExport(filters, full.dependencies)).records.length, 500);
  assert.deepEqual(full.calls.filter(([method]) => method === "range"), [["range", 0, 499], ["range", 0, 0]]);
});

test("export refuses excessive totals rather than silently truncating", async () => {
  const { dependencies, calls } = fixture({ responses: [{ data: [], count: 10001, error: null }] });
  const result = await loadMonitoringExport(filters, dependencies);
  assert.match(result.error, /10\.000/);
  assert.deepEqual(result.records, []);
  assert.equal(calls.filter(([method]) => method === "range").length, 1);
});

test("export detects short batches, duplicate IDs and invalid returned IDs", async () => {
  for (const response of [
    { data: [record()], count: 2, error: null },
    { data: [record(), record()], count: 2, error: null },
    { data: [{ ...record(), id: "not-a-uuid" }], count: 1, error: null },
  ]) {
    const result = await loadMonitoringExport(filters, fixture({ responses: [response] }).dependencies);
    assert.match(result.error, /berubah|lengkap/);
    assert.deepEqual(result.records, []);
  }
  const first = Array.from({ length: 500 }, (_, i) => record(i + 1));
  const result = await loadMonitoringExport(filters, fixture({ responses: [
    { data: first, count: 501, error: null }, { data: [record()], count: 501, error: null },
  ] }).dependencies);
  assert.ok(result.error);
  assert.deepEqual(result.records, []);
});

test("export detects count changes between pages and during the final check", async () => {
  const first = Array.from({ length: 500 }, (_, i) => record(i + 1));
  const changedPages = await loadMonitoringExport(filters, fixture({ responses: [
    { data: first, count: 501, error: null }, { data: [], count: 500, error: null },
  ] }).dependencies);
  assert.match(changedPages.error, /berubah/);
  for (const final of [
    { data: [record()], count: 2, error: null }, { data: [], count: 1, error: null },
  ]) {
    const result = await loadMonitoringExport(filters, fixture({ responses: [
      { data: [record()], count: 1, error: null }, final,
    ] }).dependencies);
    assert.match(result.error, /berubah/);
    assert.deepEqual(result.records, []);
  }
});

test("export fails closed on errors in later pages or final count requests", async () => {
  for (const failure of [new Error("private-provider-secret"), { data: null, count: null, error: { message: "private-provider-secret" } },
    { data: [], count: undefined, error: null }]) {
    const result = await loadMonitoringExport(filters, fixture({ responses: [
      { data: [record()], count: 1, error: null }, failure,
    ] }).dependencies);
    assert.ok(result.error);
    assert.deepEqual(result.records, []);
    assert.equal(JSON.stringify(result).includes("private-provider-secret"), false);
  }
});

test("verification is an atomic conditional status update and preserves the precise timestamp token", async () => {
  const { dependencies, calls } = fixture({ responses: [{ data: verified, error: null }] });
  const result = await verifyTasmiRecord({ id: recordId, expected_updated_at: token }, dependencies);
  assert.match(result.success, /berhasil diverifikasi/);
  assert.deepEqual(calls, [
    ["from", "tasmi_records"], ["update", { status: "telah_tertasmi" }],
    ["eq", "id", recordId], ["eq", "status", "pending"], ["eq", "updated_at", token],
    ["select", "id,status,verified_at,verified_by"], ["maybeSingle"],
  ]);
});

test("verification rejects malformed IDs/timestamps and injected audit fields before any query", async () => {
  for (const input of [
    null, {}, { id: "spoofed", expected_updated_at: token }, { id: recordId, expected_updated_at: "2026-10-24" },
    { id: recordId, expected_updated_at: "2026-10-24T09:31:12" }, { id: recordId, expected_updated_at: " 2026-10-24T09:31:12Z" },
    { id: recordId, expected_updated_at: "2026-02-30T09:31:12Z" }, { id: recordId, expected_updated_at: [token] },
    { id: recordId, expected_updated_at: "2026-10-24T09:31:12.1234567890123456789012345+07:00" },
    { id: recordId, expected_updated_at: token, status: "pending" },
    { id: recordId, expected_updated_at: token, verified_by: teacherId },
    { id: recordId, expected_updated_at: token, verified_at: token },
  ]) {
    const { dependencies, calls } = fixture();
    assert.ok((await verifyTasmiRecord(input, dependencies)).error);
    assert.deepEqual(calls, []);
  }
});

test("verification allows original UTC and offset timestamps without normalizing away microseconds", async () => {
  for (const expected_updated_at of ["2026-10-24T09:31:12Z", "2026-10-24T09:31:12.123456Z", token, "2026-10-24T09:31:12.123456-05:00"]) {
    const { dependencies, calls } = fixture({ responses: [{ data: verified, error: null }] });
    assert.ok((await verifyTasmiRecord({ id: recordId, expected_updated_at }, dependencies)).success);
    assert.ok(calls.some(([method, column, value]) => method === "eq" && column === "updated_at" && value === expected_updated_at));
  }
});

test("stale, concurrent, already verified and inaccessible records cannot report success", async () => {
  const { dependencies, calls } = fixture({ responses: [{ data: null, error: null }] });
  const result = await verifyTasmiRecord({ id: recordId, expected_updated_at: token }, dependencies);
  assert.match(result.error, /sudah berubah|sudah diverifikasi/);
  assert.equal(result.success, undefined);
  assert.equal(calls.filter(([method]) => method === "update").length, 1);
});

test("verification checks returned status, target and database-owned audit metadata", async () => {
  for (const data of [
    { ...verified, id: teacherId }, { ...verified, status: "pending" }, { ...verified, verified_by: teacherId },
    { ...verified, verified_by: null }, { ...verified, verified_at: null }, { ...verified, verified_at: "bad" },
  ]) {
    const result = await verifyTasmiRecord({ id: recordId, expected_updated_at: token }, fixture({ responses: [{ data, error: null }] }).dependencies);
    assert.match(result.error, /belum dapat dipastikan/);
    assert.equal(result.success, undefined);
  }
});

test("verification sanitizes provider/network errors and never retries uncertain mutations", async () => {
  for (const response of [{ data: verified, error: { message: "private-provider-secret", code: "42501" } }, new Error("private-provider-secret")]) {
    const { dependencies, calls } = fixture({ responses: [response] });
    const result = await verifyTasmiRecord({ id: recordId, expected_updated_at: token }, dependencies);
    assert.ok(result.error);
    assert.equal(result.success, undefined);
    assert.equal(JSON.stringify(result).includes("private-provider-secret"), false);
    assert.equal(calls.filter(([method]) => method === "update").length, 1);
  }
});
