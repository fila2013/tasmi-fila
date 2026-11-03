import assert from "node:assert/strict";
import test from "node:test";
import { authenticateWithPassword } from "../src/lib/auth/sign-in.ts";

const credentials = { identifier: " Teacher@Example.com ", password: " keep spaces " };

function fixture({ profile = { role: "guru", is_active: true }, authError = null, user = { id: "authenticated-user" }, profileError = null, email = "teacher@example.com", throwAt = null } = {}) {
  const calls = { resolve: [], signIn: [], signOut: [], queries: [] };
  const client = {
    auth: {
      async signInWithPassword(input) {
        calls.signIn.push(input);
        if (throwAt === "auth") throw new Error("never expose provider data");
        return { data: { user }, error: authError };
      },
      async signOut(input) { calls.signOut.push(input); if (throwAt === "signout") throw new Error("network"); return { error: null }; },
    },
    from(table) {
      calls.queries.push({ table });
      return { select() { return { eq(column, id) {
        calls.queries.push({ column, id });
        return { async maybeSingle() {
          if (throwAt === "profile") throw new Error("private details");
          return { data: profile, error: profileError };
        } };
      } }; } };
    },
  };
  return {
    calls,
    dependencies: {
      client,
      async resolveEmail(identifier) { calls.resolve.push(identifier); if (throwAt === "resolve") throw new Error("secret details"); return email; },
    },
  };
}

test("login normalizes identifier and preserves password; reads the authenticated user's DB role", async () => {
  const { calls, dependencies } = fixture();
  assert.deepEqual(await authenticateWithPassword(credentials, dependencies), { ok: true, role: "guru" });
  assert.deepEqual(calls.resolve, ["teacher@example.com"]);
  assert.deepEqual(calls.signIn, [{ email: "teacher@example.com", password: " keep spaces " }]);
  assert.deepEqual(calls.queries, [{ table: "users_profiles" }, { column: "id", id: "authenticated-user" }]);
  assert.equal(calls.signOut.length, 0);
});

test("admin login returns only a DB role, without user details or tokens", async () => {
  const { dependencies } = fixture({ profile: { role: "admin", is_active: true } });
  assert.deepEqual(await authenticateWithPassword(credentials, dependencies), { ok: true, role: "admin" });
});

test("invalid or oversized fields never call email resolution or Supabase", async () => {
  for (const input of [{ identifier: "", password: "x" }, { identifier: "invalid spaces", password: "x" }, { identifier: "a".repeat(255), password: "x" }, { identifier: "teacher", password: "" }, { identifier: "teacher", password: "x".repeat(1025) }, { identifier: new File(["bad"], "bad.txt"), password: "x" }]) {
    const { calls, dependencies } = fixture();
    const result = await authenticateWithPassword(input, dependencies);
    assert.equal(result.ok, false);
    assert.ok(result.state.fieldErrors);
    assert.equal(calls.resolve.length, 0);
    assert.equal(calls.signIn.length, 0);
  }
});

test("wrong password has a generic error and never queries application data", async () => {
  const { calls, dependencies } = fixture({ authError: { code: "invalid_credentials", message: "never expose" }, user: null });
  const result = await authenticateWithPassword(credentials, dependencies);
  assert.equal(result.ok, false);
  assert.equal(result.state.error, "Email/username atau kata sandi tidak sesuai.");
  assert.equal(calls.queries.length, 0);
  assert.ok(!JSON.stringify(result).includes("never expose"));
});

test("unknown username still exercises Auth and has the same generic credential failure", async () => {
  const { calls, dependencies } = fixture({ email: null, user: null, authError: { code: "invalid_credentials" } });
  const result = await authenticateWithPassword({ identifier: "unknown.user", password: "password" }, dependencies);
  assert.equal(result.state.error, "Email/username atau kata sandi tidak sesuai.");
  assert.equal(calls.signIn[0].email, "unknown-account@tasmi-fila.invalid");
  assert.equal(calls.queries.length, 0);
});

test("an unexpected successful dummy account login is rejected and signed out", async () => {
  const { calls, dependencies } = fixture({ email: null });
  assert.equal((await authenticateWithPassword(credentials, dependencies)).ok, false);
  assert.deepEqual(calls.signOut, [{ scope: "local" }]);
  assert.equal(calls.queries.length, 0);
});

test("a malformed Auth response without a user cannot grant access", async () => {
  const { calls, dependencies } = fixture({ user: null });
  assert.equal((await authenticateWithPassword(credentials, dependencies)).ok, false);
  assert.equal(calls.queries.length, 0);
});

test("inactive, missing, invalid-role, and failed-query profiles lose their new Auth session", async () => {
  for (const options of [{ profile: null }, { profile: { role: "admin", is_active: false } }, { profile: { role: "admin", is_active: "true" } }, { profile: { role: "superadmin", is_active: true } }, { profileError: { code: "PGRST205" } }]) {
    const { calls, dependencies } = fixture(options);
    const result = await authenticateWithPassword(credentials, dependencies);
    assert.equal(result.ok, false);
    assert.match(result.state.error, /akses aktif/);
    assert.deepEqual(calls.signOut, [{ scope: "local" }]);
  }
});

test("user_metadata cannot promote a teacher to admin", async () => {
  const { dependencies } = fixture({ user: { id: "authenticated-user", user_metadata: { role: "admin", is_active: true } } });
  assert.deepEqual(await authenticateWithPassword(credentials, dependencies), { ok: true, role: "guru" });
});

test("lookup and Auth network failures expose no internal error details", async () => {
  for (const throwAt of ["resolve", "auth"]) {
    const { dependencies, calls } = fixture({ throwAt });
    const result = await authenticateWithPassword(credentials, dependencies);
    assert.equal(result.ok, false);
    assert.match(result.state.error, /belum dapat dihubungi/);
    assert.ok(!JSON.stringify(result).includes("details"));
    assert.equal(calls.queries.length, 0);
  }
});

test("post-auth profile failure signs out instead of leaving a partial login", async () => {
  const { dependencies, calls } = fixture({ throwAt: "profile" });
  assert.equal((await authenticateWithPassword(credentials, dependencies)).ok, false);
  assert.deepEqual(calls.signOut, [{ scope: "local" }]);
});

test("cleanup failure never turns an unauthorized profile into login success", async () => {
  const { dependencies } = fixture({ profile: null, throwAt: "signout" });
  assert.equal((await authenticateWithPassword(credentials, dependencies)).ok, false);
});
