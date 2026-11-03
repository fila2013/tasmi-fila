import assert from "node:assert/strict";
import test from "node:test";
import { createClass, updateClass, deleteClass, setInputSession } from "../src/lib/admin/master-data.ts";
import { classSchema, inputSessionSchema, readBoolean } from "../src/lib/admin/master-validation.ts";

const classId = "10000000-0000-4000-8000-000000000001";
const validClass = { name: " Kelas 1 ", color_code: "#0E7B28", is_active: true };

function fixture({ data = { id: classId }, error = null, actor = { role: "admin", is_active: true }, throwQuery = false } = {}) {
  const calls = [];
  const query = {
    insert(value) { calls.push(["insert", value]); return query; },
    update(value) { calls.push(["update", value]); return query; },
    delete() { calls.push(["delete"]); return query; },
    eq(column, value) { calls.push(["eq", column, value]); return query; },
    select(columns) { calls.push(["select", columns]); return query; },
    async maybeSingle() {
      if (throwQuery) throw new Error("private provider secret");
      return { data, error };
    },
  };
  return {
    calls,
    dependencies: {
      actor,
      client: { from(table) { calls.push(["from", table]); return query; } },
    },
  };
}

test("master validation trims names, normalizes HEX, and keeps booleans strict", () => {
  assert.deepEqual(classSchema.parse(validClass), { name: "Kelas 1", color_code: "#0e7b28", is_active: true });
  for (const input of [
    { ...validClass, name: "  " }, { ...validClass, name: "x".repeat(101) },
    { ...validClass, name: new File(["bad"], "bad.txt") },
    { ...validClass, color_code: "red" }, { ...validClass, color_code: "#abc" },
    { ...validClass, color_code: "#12345g" }, { ...validClass, is_active: "false" },
  ]) assert.equal(classSchema.safeParse(input).success, false);
  for (const value of [null, undefined, "true", "false", 1, 0]) {
    assert.equal(inputSessionSchema.safeParse({ is_input_session_active: value }).success, false);
  }
});

test("FormData boolean parsing never opens a session for a false or malformed value", () => {
  assert.equal(readBoolean("false"), false);
  assert.equal(readBoolean("true"), true);
  for (const value of [null, "", "on", "0", "TRUE", new File(["true"], "input.txt")]) {
    assert.equal(readBoolean(value), undefined);
  }
});

test("every master-data mutation denies guru, inactive admin, and forged activity before a DB call", async () => {
  for (const actor of [null, {}, { role: "guru", is_active: true }, { role: "admin", is_active: false }, { role: "admin", is_active: "true" }, { role: "superadmin", is_active: true }]) {
    for (const operation of [
      (deps) => createClass(validClass, deps),
      (deps) => updateClass(classId, validClass, deps),
      (deps) => deleteClass(classId, deps),
      (deps) => setInputSession({ is_input_session_active: true }, deps),
    ]) {
      const { dependencies, calls } = fixture({ actor });
      assert.match((await operation(dependencies)).error, /tidak memiliki akses/);
      assert.deepEqual(calls, []);
    }
  }
});

test("create class writes only validated fields and requires a returned row", async () => {
  const { dependencies, calls } = fixture();
  const result = await createClass({ ...validClass, id: "spoofed", created_at: "spoofed" }, dependencies);
  assert.match(result.success, /ditambahkan/);
  assert.deepEqual(calls, [
    ["from", "classes"], ["insert", { name: "Kelas 1", color_code: "#0e7b28", is_active: true }], ["select", "id"],
  ]);
  const missing = fixture({ data: null });
  assert.ok((await createClass(validClass, missing.dependencies)).error);
});

test("update class targets the validated UUID and supports nonactivation without deletion", async () => {
  const { dependencies, calls } = fixture();
  assert.ok((await updateClass(classId, { ...validClass, is_active: false }, dependencies)).success);
  assert.deepEqual(calls, [
    ["from", "classes"], ["update", { name: "Kelas 1", color_code: "#0e7b28", is_active: false }],
    ["eq", "id", classId], ["select", "id"],
  ]);
  assert.ok((await updateClass(classId, validClass, fixture({ data: null }).dependencies)).error);
});

test("invalid fields and UUIDs cannot reach the database", async () => {
  for (const operation of [
    (deps) => createClass({ ...validClass, color_code: "bad" }, deps),
    (deps) => updateClass("not-a-uuid", validClass, deps),
    (deps) => updateClass(classId, { ...validClass, name: "" }, deps),
    (deps) => deleteClass(null, deps),
    (deps) => setInputSession({ is_input_session_active: "false" }, deps),
  ]) {
    const { dependencies, calls } = fixture();
    const result = await operation(dependencies);
    assert.ok(result.error || result.fieldErrors);
    assert.deepEqual(calls, []);
  }
});

test("duplicate class names and referenced class deletion have useful errors without provider details", async () => {
  const duplicate = await createClass(validClass, fixture({ error: { code: "23505", message: "private" }, data: null }).dependencies);
  assert.match(duplicate.error, /sudah digunakan/);
  for (const code of ["23503", "23001"]) {
    const referenced = await deleteClass(classId, fixture({ error: { code, message: "private" }, data: null }).dependencies);
    assert.match(referenced.error, /Nonaktifkan kelas/);
    assert.ok(!JSON.stringify(referenced).includes("private"));
  }
  assert.ok(!JSON.stringify(duplicate).includes("private"));
});

test("delete class filters its target and cannot report success for a zero-row mutation", async () => {
  const { dependencies, calls } = fixture();
  assert.match((await deleteClass(classId, dependencies)).success, /dihapus/);
  assert.deepEqual(calls, [["from", "classes"], ["delete"], ["eq", "id", classId], ["select", "id"]]);
  assert.ok((await deleteClass(classId, fixture({ data: null }).dependencies)).error);
});

test("session updates set the exact desired boolean on singleton id 1 and can be repeated safely", async () => {
  for (const desired of [false, true]) {
    const { dependencies, calls } = fixture({ data: { id: 1, is_input_session_active: desired } });
    for (let repeat = 0; repeat < 2; repeat++) {
      assert.ok((await setInputSession({ is_input_session_active: desired, id: 42 }, dependencies)).success);
    }
    assert.deepEqual(calls.slice(0, 4), [
      ["from", "system_settings"], ["update", { is_input_session_active: desired }],
      ["eq", "id", 1], ["select", "id, is_input_session_active"],
    ]);
    assert.deepEqual(calls.slice(0, 4), calls.slice(4));
  }
});

test("session mutation detects missing seed and mismatched persisted values", async () => {
  const missing = await setInputSession({ is_input_session_active: true }, fixture({ data: null }).dependencies);
  assert.match(missing.error, /seed database/);
  const mismatched = await setInputSession({ is_input_session_active: true }, fixture({ data: { id: 1, is_input_session_active: false } }).dependencies);
  assert.match(mismatched.error, /belum sesuai/);
});

test("network and database failures in every operation are sanitized and never successful", async () => {
  for (const operation of [
    (deps) => createClass(validClass, deps),
    (deps) => updateClass(classId, validClass, deps),
    (deps) => deleteClass(classId, deps),
    (deps) => setInputSession({ is_input_session_active: false }, deps),
  ]) {
    for (const options of [{ throwQuery: true }, { data: null, error: { code: "42501", message: "private provider secret" } }]) {
      const result = await operation(fixture(options).dependencies);
      assert.ok(result.error);
      assert.equal(result.success, undefined);
      assert.ok(!JSON.stringify(result).includes("private"));
    }
  }
});
