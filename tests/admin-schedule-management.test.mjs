import assert from "node:assert/strict";
import test from "node:test";
import { swapTasmiSchedules, truncateTasmiRecords, listSwapCandidates, SWAP_PAGE_SIZE, SWAP_CANDIDATE_SELECT } from "../src/lib/admin/schedule-management.ts";

const actor = { id: "10000000-0000-4000-8000-000000000001", role: "admin", is_active: true };
const first = "20000000-0000-4000-8000-000000000001";
const second = "20000000-0000-4000-8000-000000000002";
const revision = "2026-10-30T10:20:30.123456+07:00";
const secondRevision = "2026-10-30T03:20:30.654321Z";
const date = "2026-10-30";
const swapInput = { first_id: first, second_id: second, first_updated_at: revision, second_updated_at: secondRevision };
const truncateInput = { confirmation: "HAPUS SEMUA" };
const candidateInput = { date, exclude_id: first };
const row = { id: second, student_name: "Siswa Kedua", tasmi_date: date, tasmi_time: "10:02:03.123456", updated_at: revision, school_class: { name: "Kelas Arsip" } };
function fixture(response = { data: 2, error: null }) {
  const calls = [];
  function result() { if (response instanceof Error) throw response; return response; }
  const query = {
    select(...args) { calls.push(["select", ...args]); return query; },
    eq(...args) { calls.push(["eq", ...args]); return query; },
    neq(...args) { calls.push(["neq", ...args]); return query; },
    order(...args) { calls.push(["order", ...args]); return query; },
    async range(...args) { calls.push(["range", ...args]); return result(); },
  };
  return { calls, actor, client: {
    async rpc(...args) { calls.push(["rpc", ...args]); return result(); },
    from(...args) { calls.push(["from", ...args]); return query; },
  } };
}

test("all schedule management operations reject unauthorized actors before any request", async () => {
  for (const invalid of [null, {}, { ...actor, id: "bad" }, { ...actor, role: "guru" }, { ...actor, is_active: false }, { ...actor, is_active: "true" }]) {
    for (const [operation, input] of [[swapTasmiSchedules, swapInput], [truncateTasmiRecords, truncateInput], [listSwapCandidates, candidateInput]]) {
      const setup = fixture();
      assert.match((await operation(input, { ...setup, actor: invalid })).error, /Admin aktif/);
      assert.deepEqual(setup.calls, []);
    }
  }
});

test("swap requires two distinct records and both original valid revisions", async () => {
  for (const input of [null, [], {}, { ...swapInput, first_id: "bad" }, { ...swapInput, second_id: first },
    { ...swapInput, first_updated_at: "today" }, { ...swapInput, second_updated_at: null }, { ...swapInput, role: "admin" }]) {
    const setup = fixture();
    assert.ok((await swapTasmiSchedules(input, setup)).error);
    assert.deepEqual(setup.calls, []);
  }
  const mixedCase = { ...swapInput, first_id: "aaaaaaaa-0000-4000-8000-000000000001", second_id: "AAAAAAAA-0000-4000-8000-000000000001" };
  const setup = fixture();
  assert.ok((await swapTasmiSchedules(mixedCase, setup)).error);
  assert.deepEqual(setup.calls, []);
});

test("swap calls exactly one RPC and preserves original timestamp microseconds and offsets", async () => {
  const setup = fixture();
  assert.deepEqual(await swapTasmiSchedules(swapInput, setup), { success: "Tanggal dan waktu kedua siswa berhasil ditukar.", affectedCount: 2 });
  assert.deepEqual(setup.calls, [["rpc", "swap_tasmi_schedule", {
    p_first_id: first, p_second_id: second, p_first_updated_at: revision, p_second_updated_at: secondRevision,
  }]]);
});

test("mutation errors are explicit and no error or malformed result causes an automatic retry", async () => {
  for (const [code, pattern] of [["42501", /Admin aktif/], ["40001", /Muat ulang monitoring/], ["40P01", /Muat ulang monitoring/], ["23P01", /40 menit/], ["22023", /tidak valid/], ["23514", /tidak valid/], ["PGRST202", /belum dapat dipastikan/]]) {
    const setup = fixture({ data: null, error: { code } });
    assert.match((await swapTasmiSchedules(swapInput, setup)).error, pattern);
    assert.equal(setup.calls.length, 1);
  }
  for (const response of [new Error("network"), { data: null, error: null }, { data: 1, error: null }, { data: "2", error: null }, { data: [2], error: null }]) {
    const setup = fixture(response);
    assert.match((await swapTasmiSchedules(swapInput, setup)).error, /belum dapat dipastikan/);
    assert.equal(setup.calls.length, 1);
  }
});

test("truncate requires exact typed confirmation and accepts no extra scope or role", async () => {
  for (const input of [null, [], {}, { confirmation: null }, { confirmation: "hapus semua" }, { confirmation: "HAPUS SEMUA " }, { ...truncateInput, date }, { ...truncateInput, role: "admin" }]) {
    const setup = fixture();
    assert.match((await truncateTasmiRecords(input, setup)).error, /Ketik HAPUS SEMUA/);
    assert.deepEqual(setup.calls, []);
  }
  const setup = fixture({ data: 53, error: null });
  assert.deepEqual(await truncateTasmiRecords(truncateInput, setup), { success: "53 catatan Tasmi’ telah dihapus.", affectedCount: 53 });
  assert.deepEqual(setup.calls, [["rpc", "truncate_tasmi_records", { p_confirmation: "HAPUS SEMUA" }]]);
  assert.equal((await truncateTasmiRecords(truncateInput, fixture({ data: 0, error: null }))).affectedCount, 0);
});

test("truncate rejects corrupt counts and preserves uncertain outcomes without reissuing the operation", async () => {
  for (const response of [new Error("offline"), { data: null, error: { code: "PGRST202" } }, { data: null, error: null }, { data: "53", error: null }, { data: -1, error: null }, { data: 1.5, error: null }, { data: Infinity, error: null }]) {
    const setup = fixture(response);
    assert.match((await truncateTasmiRecords(truncateInput, setup)).error, /belum dapat dipastikan/);
    assert.equal(setup.calls.length, 1);
  }
  assert.match((await truncateTasmiRecords(truncateInput, fixture({ data: null, error: { code: "42501" } }))).error, /Admin aktif/);
  assert.match((await truncateTasmiRecords(truncateInput, fixture({ data: null, error: { code: "40P01" } }))).error, /Pengaturan/);
});

test("candidate loading requires valid date, bounded page and excluded record UUID", async () => {
  for (const input of [null, [], {}, { ...candidateInput, date: "2026-02-30" }, { ...candidateInput, date: [date] }, { ...candidateInput, exclude_id: "bad" },
    { ...candidateInput, page: 0 }, { ...candidateInput, page: "01" }, { ...candidateInput, page: [1] }, { ...candidateInput, page: 100001 }, { ...candidateInput, status: "pending" }]) {
    const setup = fixture();
    assert.ok((await listSwapCandidates(input, setup)).error);
    assert.deepEqual(setup.calls, []);
  }
});

test("candidate loading retains every status, preserves legacy times and paginates the selected date", async () => {
  const setup = fixture({ data: [{ ...row, score_tajwid: 90 }], count: 1, error: null });
  assert.deepEqual(await listSwapCandidates(candidateInput, setup), { records: [row], total: 1, page: 1 });
  assert.deepEqual(setup.calls, [["from", "tasmi_records"], ["select", SWAP_CANDIDATE_SELECT, { count: "exact" }], ["eq", "tasmi_date", date], ["neq", "id", first],
    ["order", "tasmi_time", { ascending: true }], ["order", "id", { ascending: true }], ["range", 0, SWAP_PAGE_SIZE - 1]]);
  const next = fixture({ data: [row], count: 21, error: null });
  assert.equal((await listSwapCandidates({ ...candidateInput, page: "2" }, next)).page, 2);
  assert.deepEqual(next.calls.at(-1), ["range", 20, 39]);
});

test("candidate errors, partial lists, wrong dates, duplicates and excluded records fail closed", async () => {
  for (const response of [new Error("offline"), { data: null, count: null, error: { code: "42501" } }, { data: [row], count: null, error: null },
    { data: [row], count: 2, error: null }, { data: [{ ...row, tasmi_date: "2026-10-31" }], count: 1, error: null },
    { data: [{ ...row, id: first }], count: 1, error: null }, { data: [row, row], count: 2, error: null },
    { data: [{ ...row, updated_at: "yesterday" }], count: 1, error: null }]) {
    const setup = fixture(response);
    const result = await listSwapCandidates(candidateInput, setup);
    assert.match(result.error, /belum dapat dimuat/);
    assert.deepEqual(result.records, []);
  }
  assert.deepEqual(await listSwapCandidates(candidateInput, fixture({ data: [], count: 0, error: null })), { records: [], total: 0, page: 1 });
  assert.deepEqual(await listSwapCandidates({ ...candidateInput, page: 2 }, fixture({ data: [], count: 2, error: null })), { records: [], total: 2, page: 2 });
});
