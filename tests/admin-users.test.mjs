import assert from "node:assert/strict";
import test from "node:test";
import { createTeacher, updateTeacher, resetTeacherPassword, deleteTeacher } from "../src/lib/admin/users.ts";

const adminId = "10000000-0000-4000-8000-000000000001";
const teacherId = "10000000-0000-4000-8000-000000000002";
const actor = { id: adminId, role: "admin", is_active: true };
const teacher = { id: teacherId, role: "guru", is_active: true, username: "guru.satu" };
const createInput = { full_name: "Guru Satu", username: "guru.satu", password: " initial-password " };
const updateInput = { id: teacherId, full_name: "Guru Satu Edit", username: "guru.baru", is_active: false };
const resetInput = { id: teacherId, password: " replacement-password " };
const deleteInput = { id: teacherId, confirm_username: teacher.username };
const ok = (data) => ({ data, error: null });

function fixture({ queries = [], createResult = ok({ user: { id: teacherId } }), updateResult = ok({ user: { id: teacherId } }), deleteResult = { error: null } } = {}) {
  const pending = [...queries];
  const calls = { from: [], queries: [], creates: [], updates: [], deletes: [], profileDeletes: [], randomId: 0 };
  const finish = async (query) => {
    calls.queries.push(structuredClone(query));
    assert.ok(pending.length, `Unexpected database query: ${query.operation} ${query.table}`);
    const response = pending.shift();
    if (response instanceof Error) throw response;
    return response;
  };
  const client = {
    from(table) {
      calls.from.push(table);
      const query = { table, operation: "select", filters: [] };
      const builder = {
        select(columns) { query.columns = columns; return builder; },
        eq(column, value) { query.filters.push({ column, value }); return builder; },
        or(filter) { query.or = filter; return builder; },
        limit(value) { query.limit = value; return builder; },
        insert(value) { query.operation = "insert"; query.payload = value; return builder; },
        update(value) { query.operation = "update"; query.payload = value; return builder; },
        delete() { query.operation = "delete"; calls.profileDeletes.push(table); return builder; },
        single() { return finish(query); },
        maybeSingle() { return finish(query); },
      };
      return builder;
    },
    auth: { admin: {
      async createUser(input) {
        calls.creates.push(input);
        if (createResult instanceof Error) throw createResult;
        return createResult;
      },
      async updateUserById(id, input) {
        calls.updates.push({ id, input });
        if (updateResult instanceof Error) throw updateResult;
        return updateResult;
      },
      async deleteUser(...arguments_) {
        calls.deletes.push(arguments_);
        if (deleteResult instanceof Error) throw deleteResult;
        return deleteResult;
      },
    } },
  };
  return {
    calls,
    dependencies: {
      client, actor,
      randomId: () => { calls.randomId += 1; return "20000000-0000-4000-8000-000000000001"; },
    },
    assertConsumed() { assert.equal(pending.length, 0, "Expected queries were not performed"); },
  };
}

function assertDeniedWithoutMutation(result, calls) {
  assert.ok(result.error);
  assert.equal(result.success, undefined);
  assert.equal(calls.creates.length, 0);
  assert.equal(calls.updates.length, 0);
  assert.equal(calls.deletes.length, 0);
  assert.equal(calls.profileDeletes.length, 0);
}

const operations = [
  [createTeacher, createInput], [updateTeacher, updateInput],
  [resetTeacherPassword, resetInput], [deleteTeacher, deleteInput],
];

test("every user-management operation denies unauthorized and malformed actors before any query or Auth call", async () => {
  for (const invalidActor of [
    null, undefined, {}, { id: adminId }, { id: adminId, role: "guru", is_active: true },
    { id: adminId, role: "admin", is_active: false }, { id: adminId, role: "admin", is_active: "true" },
    { id: adminId, role: "ADMIN", is_active: true }, { id: "", role: "admin", is_active: true },
    { id: "not-a-uuid", role: "admin", is_active: true },
  ]) {
    for (const [operation, input] of operations) {
      const state = fixture();
      const result = await operation(input, { ...state.dependencies, actor: invalidActor });
      assertDeniedWithoutMutation(result, state.calls);
      assert.equal(state.calls.from.length, 0);
    }
  }
});

test("strict create schema rejects role/id injection, malformed fields, and oversized or multibyte passwords before API work", async () => {
  for (const input of [
    null, { ...createInput, role: "admin" }, { ...createInput, id: adminId },
    { ...createInput, full_name: " " }, { ...createInput, full_name: "x".repeat(151) },
    { ...createInput, username: "a" }, { ...createInput, username: "x".repeat(51) },
    { ...createInput, username: "guru satu" }, { ...createInput, username: "_guru" },
    { ...createInput, password: "short" }, { ...createInput, password: "x".repeat(73) },
    { ...createInput, password: "密".repeat(25) }, { ...createInput, password: 12345678 },
  ]) {
    const state = fixture();
    const result = await createTeacher(input, state.dependencies);
    assertDeniedWithoutMutation(result, state.calls);
    assert.equal(state.calls.from.length, 0);
  }
});

test("teacher creation normalizes profile fields, preserves password, and uses an independent stable Auth email", async () => {
  const state = fixture({ queries: [ok(null), ok({ id: teacherId })] });
  const result = await createTeacher({ ...createInput, full_name: "  Guru Satu  ", username: "  GURU.SATU  " }, state.dependencies);
  assert.ok(result.success);
  assert.equal(result.error, undefined);
  assert.equal(state.calls.creates.length, 1);
  assert.deepEqual(state.calls.creates[0], {
    email: "20000000-0000-4000-8000-000000000001@guru.tasmi-fila.invalid",
    password: createInput.password,
    email_confirm: true,
    user_metadata: { full_name: "Guru Satu" },
  });
  assert.deepEqual(state.calls.queries[0].filters, [{ column: "username", value: "guru.satu" }]);
  assert.deepEqual(state.calls.queries[1].payload, {
    id: teacherId, full_name: "Guru Satu", username: "guru.satu", role: "guru", is_active: true,
  });
  assert.equal(state.calls.randomId, 1);
  assert.equal(state.calls.deletes.length, 0);
  state.assertConsumed();
});

test("valid multibyte passwords at the 72-byte boundary are passed unchanged to Auth", async () => {
  const state = fixture({ queries: [ok(null), ok({ id: teacherId })] });
  const password = "密".repeat(24);
  assert.equal(new TextEncoder().encode(password).length, 72);
  assert.ok((await createTeacher({ ...createInput, password }, state.dependencies)).success);
  assert.equal(state.calls.creates[0].password, password);
  state.assertConsumed();
});

test("duplicate usernames and failed duplicate lookup never create an Auth identity", async () => {
  for (const response of [ok({ id: teacherId }), { data: null, error: { code: "PGRST205" } }, new Error("Lookup network error")]) {
    const state = fixture({ queries: [response] });
    const result = await createTeacher(createInput, state.dependencies);
    assertDeniedWithoutMutation(result, state.calls);
    assert.equal(state.calls.queries.length, 1);
    assert.equal(state.calls.randomId, 0);
    state.assertConsumed();
  }
});

test("Auth creation errors, empty users, and network failures do not insert profiles or claim success", async () => {
  for (const createResult of [
    { data: { user: null }, error: { message: "Password policy rejected" } },
    ok({ user: null }), new Error("Auth network failure"),
  ]) {
    const state = fixture({ queries: [ok(null)], createResult });
    const result = await createTeacher(createInput, state.dependencies);
    assert.ok(result.error);
    assert.equal(result.success, undefined);
    assert.equal(state.calls.queries.length, 1);
    assert.equal(state.calls.creates.length, 1);
    assert.equal(state.calls.deletes.length, 0);
    state.assertConsumed();
  }
});

test("failed or ambiguous profile insertion compensates only through Auth deletion", async () => {
  for (const response of [
    { data: null, error: { code: "23505" } }, ok(null), new Error("Profile response interrupted"),
  ]) {
    const state = fixture({ queries: [ok(null), response] });
    const result = await createTeacher(createInput, state.dependencies);
    assert.match(result.error, /dibatalkan/);
    assert.equal(result.success, undefined);
    assert.deepEqual(state.calls.deletes, [[teacherId]]);
    assert.deepEqual(state.calls.profileDeletes, []);
    assert.equal(state.calls.queries.filter((query) => query.operation === "delete").length, 0);
    state.assertConsumed();
  }
});

test("failed compensation reports an account reference and never claims successful creation or cleanup", async () => {
  for (const deleteResult of [{ error: { message: "Deletion unavailable" } }, new Error("Delete response lost")]) {
    const state = fixture({ queries: [ok(null), { data: null, error: { code: "23505" } }], deleteResult });
    const result = await createTeacher(createInput, state.dependencies);
    assert.match(result.error, /perlu ditinjau/);
    assert.ok(result.error.includes(teacherId));
    assert.ok(!result.error.includes(createInput.password));
    assert.equal(result.success, undefined);
    assert.deepEqual(state.calls.deletes, [[teacherId]]);
    assert.deepEqual(state.calls.profileDeletes, []);
    state.assertConsumed();
  }
});

test("update, password reset, and delete cannot target the acting administrator", async () => {
  for (const [operation, input] of operations.slice(1)) {
    const state = fixture();
    const result = await operation({ ...input, id: adminId }, state.dependencies);
    assertDeniedWithoutMutation(result, state.calls);
    assert.equal(state.calls.from.length, 0);
  }
});

test("missing, inaccessible, and admin target profiles cannot be edited, reset, or deleted", async () => {
  for (const target of [ok(null), ok({ ...teacher, role: "admin" }), { data: null, error: { code: "42501" } }, new Error("Target lookup failed")]) {
    for (const [operation, input] of operations.slice(1)) {
      const state = fixture({ queries: [target] });
      assertDeniedWithoutMutation(await operation(input, state.dependencies), state.calls);
      assert.equal(state.calls.queries.length, 1);
      state.assertConsumed();
    }
  }
});

test("update/reset/delete reject malformed IDs and extra privileged fields before API work", async () => {
  const cases = [
    [updateTeacher, { ...updateInput, id: "invalid" }],
    [updateTeacher, { ...updateInput, role: "admin" }],
    [updateTeacher, { ...updateInput, email: "attacker@example.test" }],
    [updateTeacher, { ...updateInput, is_active: "false" }],
    [updateTeacher, { ...updateInput, username: "new user" }],
    [resetTeacherPassword, { ...resetInput, id: "invalid" }],
    [resetTeacherPassword, { ...resetInput, role: "admin" }],
    [resetTeacherPassword, { ...resetInput, password: "密".repeat(25) }],
    [resetTeacherPassword, { ...resetInput, password: "short" }],
    [deleteTeacher, { ...deleteInput, id: "invalid" }],
    [deleteTeacher, { ...deleteInput, role: "admin" }],
  ];
  for (const [operation, input] of cases) {
    const state = fixture();
    assertDeniedWithoutMutation(await operation(input, state.dependencies), state.calls);
    assert.equal(state.calls.from.length, 0);
  }
});

test("profile update changes only name, username, and active status and constrains both target ID and Guru role", async () => {
  const state = fixture({ queries: [ok(teacher), ok({ id: teacherId })] });
  const result = await updateTeacher({ ...updateInput, full_name: "  Guru Satu Edit ", username: " GURU.BARU " }, state.dependencies);
  assert.ok(result.success);
  assert.deepEqual(state.calls.queries[0].filters, [{ column: "id", value: teacherId }]);
  assert.deepEqual(state.calls.queries[1].payload, {
    full_name: "Guru Satu Edit", username: "guru.baru", is_active: false,
  });
  assert.deepEqual(state.calls.queries[1].filters, [{ column: "id", value: teacherId }, { column: "role", value: "guru" }]);
  assert.equal(state.calls.creates.length + state.calls.updates.length + state.calls.deletes.length, 0);
  state.assertConsumed();
});

test("update reports duplicate usernames and zero-row, database, or network failures without success", async () => {
  for (const response of [
    { data: null, error: { code: "23505" } }, ok(null),
    { data: null, error: { code: "42501" } }, new Error("Update network failure"),
  ]) {
    const state = fixture({ queries: [ok(teacher), response] });
    const result = await updateTeacher(updateInput, state.dependencies);
    assertDeniedWithoutMutation(result, state.calls);
    if (response.error?.code === "23505") assert.ok(result.fieldErrors.username.length);
    state.assertConsumed();
  }
});

test("password reset calls Auth only for the selected Guru and preserves its exact password", async () => {
  const state = fixture({ queries: [ok({ ...teacher, is_active: false })] });
  const result = await resetTeacherPassword(resetInput, state.dependencies);
  assert.ok(result.success);
  assert.deepEqual(state.calls.updates, [{ id: teacherId, input: { password: resetInput.password } }]);
  assert.equal(state.calls.queries.length, 1);
  assert.equal(state.calls.creates.length + state.calls.deletes.length, 0);
  state.assertConsumed();
});

test("password reset never claims success on Auth error, missing user, or network uncertainty", async () => {
  for (const updateResult of [
    { data: { user: null }, error: { message: "Policy rejected" } }, ok({ user: null }), new Error("Reset connection failed"),
  ]) {
    const state = fixture({ queries: [ok(teacher)], updateResult });
    const result = await resetTeacherPassword(resetInput, state.dependencies);
    assert.ok(result.error);
    assert.equal(result.success, undefined);
    assert.equal(state.calls.updates.length, 1);
    assert.equal(state.calls.deletes.length, 0);
    state.assertConsumed();
  }
});

test("delete confirmation must match the stored target username before checking history or calling Auth", async () => {
  for (const confirm_username of ["", "guru.lain", "GURU.SATU"]) {
    const state = fixture({ queries: [ok(teacher)] });
    const result = await deleteTeacher({ ...deleteInput, confirm_username }, state.dependencies);
    assertDeniedWithoutMutation(result, state.calls);
    assert.equal(state.calls.queries.length, 1);
    state.assertConsumed();
  }
});

test("referenced Guru history checks both teacher and verifier references and prevents Auth deletion", async () => {
  const state = fixture({ queries: [ok(teacher), ok({ id: "record-with-history" })] });
  const result = await deleteTeacher(deleteInput, state.dependencies);
  assertDeniedWithoutMutation(result, state.calls);
  assert.match(result.error, /Nonaktifkan/);
  assert.equal(state.calls.queries[1].table, "tasmi_records");
  assert.equal(state.calls.queries[1].or, `teacher_id.eq.${teacherId},verified_by.eq.${teacherId}`);
  assert.equal(state.calls.queries[1].limit, 1);
  state.assertConsumed();
});

test("history lookup errors prevent deletion rather than treating missing data as an unused account", async () => {
  for (const response of [{ data: null, error: { code: "PGRST205" } }, new Error("History connection failed")]) {
    const state = fixture({ queries: [ok(teacher), response] });
    assertDeniedWithoutMutation(await deleteTeacher(deleteInput, state.dependencies), state.calls);
    state.assertConsumed();
  }
});

test("deleting an unused Guru calls the Auth API once and never deletes the database profile separately", async () => {
  const state = fixture({ queries: [ok(teacher), ok(null)] });
  const result = await deleteTeacher(deleteInput, state.dependencies);
  assert.ok(result.success);
  assert.equal(result.error, undefined);
  assert.deepEqual(state.calls.deletes, [[teacherId]]);
  assert.deepEqual(state.calls.profileDeletes, []);
  assert.ok(state.calls.queries.every((query) => query.operation === "select"));
  state.assertConsumed();
});

test("concurrent-history/FK errors and lost Auth responses never produce deletion success", async () => {
  for (const deleteResult of [
    { error: { code: "23503", message: "Concurrent history reference" } },
    { error: { code: "23001", message: "History RESTRICT" } }, new Error("Auth response interrupted"),
  ]) {
    const state = fixture({ queries: [ok(teacher), ok(null)], deleteResult });
    const result = await deleteTeacher(deleteInput, state.dependencies);
    assert.ok(result.error);
    assert.equal(result.success, undefined);
    if (deleteResult instanceof Error) assert.match(result.error, /belum dapat dipastikan/);
    assert.deepEqual(state.calls.deletes, [[teacherId]]);
    assert.deepEqual(state.calls.profileDeletes, []);
    state.assertConsumed();
  }
});
