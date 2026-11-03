import assert from "node:assert/strict";
import test from "node:test";
import { loadCertificateRecord } from "../src/lib/certificates/record.ts";

const adminId = "a0000000-0000-4000-8000-000000000001";
const recordId = "d0000000-0000-4000-8000-000000000001";
const actor = { id: adminId, role: "admin", is_active: true };
const stamp = "2026-10-26T09:00:00.123456+07:00";
const record = {
  id: recordId, student_name: "Khayna Najwa Putri Yansyah", class_id: "c0000000-0000-4000-8000-000000000001",
  teacher_id: "b0000000-0000-4000-8000-000000000001", tasmi_date: "2026-06-20", tasmi_time: "09:00:00",
  juz_details: [28, 29, 30], is_mutqin: true, score_fashohah: 91, score_tajwid: 90, score_kelancaran: 90, score_kompilasi: 90,
  status: "telah_tertasmi", verified_at: stamp, verified_by: adminId, updated_at: stamp, created_at: stamp,
  school_class: { name: "Kelas 6", color_code: "#8815a8", is_active: false },
  teacher: { full_name: "Guru historis", username: "guru.lama", is_active: false },
};

function fixture(response = { data: record, error: null }, admin = actor) {
  const calls = [];
  const query = {
    select(value) { calls.push(["select", value]); return query; },
    eq(...args) { calls.push(["eq", ...args]); return query; },
    async maybeSingle() { calls.push(["maybeSingle"]); if (response instanceof Error) throw response; return response; },
  };
  const client = { from(table) { calls.push(["from", table]); return query; } };
  return { calls, dependencies: { client, actor: admin } };
}

test("certificate loader denies missing, forged, inactive and Guru profiles before any database read", async () => {
  for (const badActor of [null, undefined, {}, { ...actor, role: "guru" }, { ...actor, is_active: false },
    { ...actor, is_active: "true" }, { ...actor, id: "forged" }]) {
    const setup = fixture(); setup.dependencies.actor = badActor;
    const result = await loadCertificateRecord(recordId, setup.dependencies);
    assert.equal(result.reason, "denied"); assert.equal(result.record, null); assert.deepEqual(setup.calls, []);
  }
});

test("certificate loader rejects invalid IDs before selecting any row", async () => {
  for (const id of [null, undefined, [recordId], {}, "", "all", `${recordId}),status.eq.pending`]) {
    const setup = fixture();
    assert.equal((await loadCertificateRecord(id, setup.dependencies)).reason, "invalid");
    assert.deepEqual(setup.calls, []);
  }
});

test("certificate loader selects an explicit verified record and FK aliases without excluding historical relations", async () => {
  const setup = fixture();
  assert.deepEqual(await loadCertificateRecord(recordId, setup.dependencies), { record });
  assert.deepEqual(setup.calls.filter(([name]) => name === "eq"), [["eq", "id", recordId], ["eq", "status", "telah_tertasmi"]]);
  const select = setup.calls.find(([name]) => name === "select")[1];
  assert.match(select, /school_class:classes!tasmi_records_class_id_fkey\(name,color_code,is_active\)/);
  assert.match(select, /teacher:users_profiles!tasmi_records_teacher_id_fkey\(full_name,username,is_active\)/);
  assert.equal(setup.calls.some((call) => call.includes("is_active")), false);
});

test("missing and pending certificate records cannot be printed even if a provider ignores the status filter", async () => {
  for (const [data, reason] of [[null, "not_found"], [{ ...record, status: "pending" }, "not_verified"]]) {
    const setup = fixture({ data, error: null });
    const result = await loadCertificateRecord(recordId, setup.dependencies);
    assert.equal(result.reason, reason); assert.equal(result.record, null);
  }
});

test("certificate loader rejects incomplete audits, mismatched rows and corrupt printable data", async () => {
  for (const invalid of [
    { id: adminId }, { verified_by: null }, { verified_at: null }, { updated_at: "yesterday" },
    { student_name: " " }, { class_id: "forged" }, { school_class: null },
    { school_class: { ...record.school_class, name: "" } }, { school_class: { ...record.school_class, color_code: "red" } },
    { tasmi_date: "2026-02-30" }, { tasmi_time: "25:00:00" }, { tasmi_time: "09:00:99" },
    { teacher_id: "forged" }, { score_tajwid: 96 }, { score_tajwid: 90.5 },
    { is_mutqin: false }, { juz_details: [28, 28] }, { juz_details: [31] },
  ]) {
    const setup = fixture({ data: { ...record, ...invalid }, error: null });
    const result = await loadCertificateRecord(recordId, setup.dependencies);
    assert.equal(result.reason, "invalid_data", JSON.stringify(invalid)); assert.equal(result.record, null);
  }
});

test("Postgres time fractions and microsecond audit timestamps remain valid", async () => {
  const row = { ...record, tasmi_time: "09:00:00.123456" };
  const setup = fixture({ data: row, error: null });
  assert.deepEqual(await loadCertificateRecord(recordId, setup.dependencies), { record: row });
});

test("provider failures reveal no internal database details or printable data", async () => {
  for (const response of [{ data: record, error: { message: "secret postgres connection" } }, new Error("private provider value")]) {
    const setup = fixture(response);
    const result = await loadCertificateRecord(recordId, setup.dependencies);
    assert.equal(result.reason, "unavailable"); assert.equal(result.record, null);
    assert.doesNotMatch(result.error, /secret|private|postgres/);
  }
});
