import assert from "node:assert/strict";
import test from "node:test";
import { readSeedEnvironment, seedAdmin } from "../scripts/seed-admin.mjs";

const config = {
  email: "admin@example.com", password: "initial-password", fullName: "Admin",
  username: "admin", url: "https://project.supabase.co", secretKey: "test-secret",
};

function fixture({ users = [], profile = null, listError = null, createError = null, profileError = null, insertError = null } = {}) {
  const calls = { lists: [], creates: [], inserts: [] };
  const client = {
    auth: { admin: {
      async listUsers(options) {
        calls.lists.push(options);
        return { data: { users: users.slice((options.page - 1) * options.perPage, options.page * options.perPage) }, error: listError };
      },
      async createUser(options) {
        calls.creates.push(options);
        return { data: { user: createError ? null : { id: "new-admin" } }, error: createError };
      },
    } },
    from(table) {
      assert.equal(table, "users_profiles");
      return {
        select() { return { eq() { return { async maybeSingle() { return { data: profile, error: profileError }; } }; } }; },
        async insert(value) { calls.inserts.push(value); return { error: insertError }; },
      };
    },
  };
  return { client, calls };
}

test("new admin is created through Auth API with a confirmed email and explicit admin profile", async () => {
  const { client, calls } = fixture();
  assert.deepEqual(await seedAdmin(client, config), { id: "new-admin", created: true, active: true });
  assert.equal(calls.creates[0].email_confirm, true);
  assert.equal(calls.creates[0].password, config.password);
  assert.equal(calls.creates[0].app_metadata.tasmi_fila_bootstrap, true);
  assert.deepEqual(calls.inserts[0], { id: "new-admin", full_name: "Admin", username: "admin", role: "admin", is_active: true });
});

test("repeat seed keeps an existing admin and never resets its password or reactivates it", async () => {
  const { client, calls } = fixture({ users: [{ id: "existing", email: config.email }], profile: { role: "admin", is_active: false } });
  assert.deepEqual(await seedAdmin(client, config), { id: "existing", created: false, active: false });
  assert.equal(calls.creates.length, 0);
  assert.equal(calls.inserts.length, 0);
});

test("unrelated existing Auth account is never promoted", async () => {
  const { client, calls } = fixture({ users: [{ id: "existing", email: config.email }] });
  await assert.rejects(seedAdmin(client, config), /Email sudah digunakan/);
  assert.equal(calls.inserts.length, 0);
});

test("an existing guru is not promoted even when a bootstrap marker remains", async () => {
  const { client, calls } = fixture({ users: [{ id: "existing", email: config.email, app_metadata: { tasmi_fila_bootstrap: true } }], profile: { role: "guru", is_active: true } });
  await assert.rejects(seedAdmin(client, config), /Email sudah digunakan/);
  assert.equal(calls.inserts.length, 0);
});

test("partial bootstrap resumes without creating another Auth user", async () => {
  const { client, calls } = fixture({ users: [{ id: "partial", email: config.email, app_metadata: { tasmi_fila_bootstrap: true } }] });
  const result = await seedAdmin(client, config);
  assert.equal(result.id, "partial");
  assert.equal(calls.creates.length, 0);
  assert.equal(calls.inserts[0].role, "admin");
});

test("user lookup paginates beyond 1000 and matches email case-insensitively", async () => {
  const users = Array.from({ length: 1000 }, (_, index) => ({ id: String(index), email: `user${index}@example.com` }));
  users.push({ id: "last", email: "ADMIN@EXAMPLE.COM" });
  const { client, calls } = fixture({ users, profile: { role: "admin", is_active: true } });
  assert.equal((await seedAdmin(client, config)).id, "last");
  assert.equal(calls.lists.length, 2);
  assert.equal(calls.creates.length, 0);
});

test("Auth lookup errors stop bootstrap before creating users", async () => {
  const { client, calls } = fixture({ listError: { message: "unauthorized" } });
  await assert.rejects(seedAdmin(client, config), /Gagal memeriksa akun/);
  assert.equal(calls.creates.length, 0);
});

test("Auth creation errors never write a profile", async () => {
  const { client, calls } = fixture({ createError: { message: "Auth unavailable" } });
  await assert.rejects(seedAdmin(client, config), /Gagal membuat akun/);
  assert.equal(calls.inserts.length, 0);
});

test("profile read errors stop bootstrap", async () => {
  const { client, calls } = fixture({ users: [{ id: "existing", email: config.email }], profileError: { message: "missing table" } });
  await assert.rejects(seedAdmin(client, config), /migration database/);
  assert.equal(calls.inserts.length, 0);
});

test("profile write errors explain safe retry", async () => {
  const { client } = fixture({ insertError: { message: "username conflict" } });
  await assert.rejects(seedAdmin(client, config), /jalankan seed kembali/);
});

test("missing environment errors name variables without exposing values", () => {
  assert.throws(() => readSeedEnvironment({ SUPABASE_SECRET_KEY: "never-print-me" }), (error) => {
    assert.match(error.message, /NEXT_PUBLIC_SUPABASE_URL/);
    assert.ok(!error.message.includes("never-print-me"));
    return true;
  });
});

test("seed environment validates and normalizes identifiers without trimming password", () => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: config.url, SUPABASE_SECRET_KEY: config.secretKey,
    SEED_ADMIN_EMAIL: " Admin@Example.com ", SEED_ADMIN_PASSWORD: " password ",
    SEED_ADMIN_FULL_NAME: " Admin ", SEED_ADMIN_USERNAME: " Admin ",
  };
  assert.equal(readSeedEnvironment(env).email, config.email);
  assert.equal(readSeedEnvironment(env).password, " password ");
  assert.throws(() => readSeedEnvironment({ ...env, NEXT_PUBLIC_SUPABASE_URL: "file:///private" }), /HTTP\/HTTPS/);
  assert.throws(() => readSeedEnvironment({ ...env, SEED_ADMIN_USERNAME: "a!" }), /USERNAME/);
  assert.throws(() => readSeedEnvironment({ ...env, SEED_ADMIN_PASSWORD: "short" }), /minimal 8/);
});
