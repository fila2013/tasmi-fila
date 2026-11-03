import assert from "node:assert/strict";
import test from "node:test";
import { changeOwnPassword } from "../src/lib/admin/account.ts";
import { passwordChangeSchema } from "../src/lib/admin/account-validation.ts";

const adminId = "20000000-0000-4000-8000-000000000001";
const validInput = { current_password: " current-secret ", new_password: " new-secret-value ", confirm_password: " new-secret-value " };
const adminUser = { id: adminId, email: "verified-admin@example.com" };

function fixture({ actor = { id: adminId, role: "admin", is_active: true }, initialUser = adminUser, initialError = null, reauthUser = adminUser, reauthError = null, currentUser = adminUser, currentError = null, updatedUser = adminUser, updateError = null, throwAt = null } = {}) {
  const calls = [];
  let readCount = 0;
  return {
    calls,
    dependencies: {
      actor,
      client: {
        auth: {
          async getUser() {
            readCount++;
            calls.push(["getUser"]);
            if (throwAt === "getUser") throw new Error("private provider details");
            return readCount === 1 ? { data: { user: initialUser }, error: initialError } : { data: { user: currentUser }, error: currentError };
          },
          async signInWithPassword(input) {
            calls.push(["signInWithPassword", input]);
            if (throwAt === "signIn") throw new Error("private provider details");
            return { data: { user: reauthUser }, error: reauthError };
          },
          async updateUser(input) {
            calls.push(["updateUser", input]);
            if (throwAt === "updateUser") throw new Error("private provider details");
            return { data: { user: updatedUser }, error: updateError };
          },
          async signOut(input) {
            calls.push(["signOut", input]);
            if (throwAt === "signOut") throw new Error("private provider details");
            return { error: null };
          },
        },
      },
    },
  };
}

test("password validation preserves whitespace, enforces confirmation and UTF-8 byte limits", () => {
  assert.deepEqual(passwordChangeSchema.parse(validInput), validInput);
  for (const newPassword of ["a".repeat(8), "a".repeat(72), "😀".repeat(18)]) {
    assert.equal(passwordChangeSchema.safeParse({ ...validInput, new_password: newPassword, confirm_password: newPassword }).success, true);
  }
  for (const newPassword of ["a".repeat(7), "a".repeat(73), "😀".repeat(19)]) {
    assert.equal(passwordChangeSchema.safeParse({ ...validInput, new_password: newPassword, confirm_password: newPassword }).success, false);
  }
});

test("nonadmins, inactive admins, forged flags and absent identities cannot call Auth", async () => {
  for (const actor of [null, {}, { id: adminId, role: "guru", is_active: true }, { id: adminId, role: "admin", is_active: false }, { id: adminId, role: "admin", is_active: "true" }, { id: "", role: "admin", is_active: true }]) {
    const { dependencies, calls } = fixture({ actor });
    assert.match((await changeOwnPassword(validInput, dependencies)).error, /tidak memiliki akses/);
    assert.deepEqual(calls, []);
  }
});

test("invalid passwords, oversized input, files and mismatched confirmation never call Auth", async () => {
  for (const input of [
    { ...validInput, current_password: "" }, { ...validInput, current_password: "x".repeat(1025) },
    { ...validInput, new_password: "short", confirm_password: "short" },
    { ...validInput, new_password: "😀".repeat(19), confirm_password: "😀".repeat(19) },
    { ...validInput, confirm_password: "mismatch" },
    { ...validInput, current_password: new File(["bad"], "password.txt") },
  ]) {
    const { dependencies, calls } = fixture();
    assert.ok((await changeOwnPassword(input, dependencies)).fieldErrors);
    assert.deepEqual(calls, []);
  }
});

test("only verified current Auth email and identity are used; supplied target ID/email are ignored", async () => {
  const { dependencies, calls } = fixture();
  const result = await changeOwnPassword({ ...validInput, target_id: "another-account", id: "another-account", email: "other@example.com" }, dependencies);
  assert.deepEqual(result, { success: "Kata sandi Anda berhasil diperbarui." });
  assert.deepEqual(calls, [
    ["getUser"],
    ["signInWithPassword", { email: adminUser.email, password: validInput.current_password }],
    ["getUser"],
    ["updateUser", { password: validInput.new_password }],
  ]);
  for (const credential of [validInput.current_password, validInput.new_password, adminUser.email, adminId]) {
    assert.ok(!JSON.stringify(result).includes(credential));
  }
});

test("missing, failed or mismatched initial identity cannot reauthenticate or update anyone", async () => {
  for (const options of [{ initialUser: null }, { initialUser: { id: "other", email: adminUser.email } }, { initialUser: { id: adminId } }, { initialError: { message: "private" } }]) {
    const { dependencies, calls } = fixture(options);
    assert.match((await changeOwnPassword(validInput, dependencies)).error, /Identitas sesi/);
    assert.deepEqual(calls, [["getUser"]]);
  }
});

test("wrong current password never updates Auth or signs out the existing valid session", async () => {
  const { dependencies, calls } = fixture({ reauthUser: null, reauthError: { code: "invalid_credentials", message: "private" } });
  const result = await changeOwnPassword(validInput, dependencies);
  assert.ok(result.fieldErrors.current_password);
  assert.equal(calls.length, 2);
  assert.ok(!JSON.stringify(result).includes("private"));
});

test("successful reauthentication for another identity is discarded without a password update", async () => {
  for (const throwAt of [null, "signOut"]) {
    const { dependencies, calls } = fixture({ reauthUser: { id: "other", email: "other@example.com" }, throwAt });
    assert.match((await changeOwnPassword(validInput, dependencies)).error, /Identitas sesi/);
    assert.ok(!calls.some(([name]) => name === "updateUser"));
    assert.deepEqual(calls.at(-1), ["signOut", { scope: "local" }]);
  }
});

test("identity is verified again after reauthentication and mismatch/error prevents the update", async () => {
  for (const options of [{ currentUser: null }, { currentUser: { id: "another-account" } }, { currentError: { message: "private" } }]) {
    const { dependencies, calls } = fixture(options);
    assert.match((await changeOwnPassword(validInput, dependencies)).error, /Identitas sesi/);
    assert.ok(!calls.some(([name]) => name === "updateUser"));
    assert.equal(calls.filter(([name]) => name === "getUser").length, 2);
    assert.deepEqual(calls.at(-1), ["signOut", { scope: "local" }]);
  }
});

test("Auth update rejection has safe feedback and same-password gets a field error", async () => {
  for (const code of ["weak_password", "reauthentication_needed", "same_password"]) {
    const { dependencies } = fixture({ updateError: { code, message: "private provider details" }, updatedUser: null });
    const result = await changeOwnPassword(validInput, dependencies);
    assert.ok(result.error || result.fieldErrors?.new_password);
    assert.equal(result.success, undefined);
    assert.ok(!JSON.stringify(result).includes("private"));
  }
});

test("malformed update response cannot report success and its session is discarded", async () => {
  const { dependencies, calls } = fixture({ updatedUser: null });
  assert.match((await changeOwnPassword(validInput, dependencies)).error, /Identitas sesi/);
  assert.deepEqual(calls.at(-1), ["signOut", { scope: "local" }]);
});

test("thrown provider failures never return raw credentials or provider details", async () => {
  for (const throwAt of ["getUser", "signIn", "updateUser"]) {
    const { dependencies } = fixture({ throwAt });
    const result = await changeOwnPassword(validInput, dependencies);
    assert.match(result.error, /belum dapat dihubungi/);
    assert.ok(!JSON.stringify(result).includes("private"));
    assert.ok(!JSON.stringify(result).includes("secret"));
  }
});
