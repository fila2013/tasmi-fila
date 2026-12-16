import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

// These fixtures provide Supabase's surrounding schemas and JWT helpers only.
// The project's SQL, PostgreSQL constraints, triggers, grants, and RLS run as-is.
// This does not start GoTrue/Auth or the Supabase Storage HTTP service.
const database = new PGlite();
let completed = 0;

async function test(name, run) {
  await run();
  completed += 1;
  console.log(`PASS ${name}`);
}

async function query(sql, parameters = []) {
  return database.query(sql, parameters);
}

async function rows(sql, parameters = []) {
  return (await query(sql, parameters)).rows;
}

async function asRole(role, userId, run) {
  await database.exec("begin");
  try {
    await database.exec(`set local role ${role}`);
    await query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
    await query("select set_config('request.jwt.claim.role', $1, true)", [role]);
    await query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId ?? undefined, role }),
    ]);
    await run();
    await database.exec("commit");
  } catch (error) {
    await database.exec("rollback");
    throw error;
  }
}

async function rejects(sql, parameters, codes) {
  await database.exec("savepoint expected_rejection");
  let rejection;
  try {
    await query(sql, parameters);
  } catch (error) {
    rejection = error;
  }
  await database.exec("rollback to savepoint expected_rejection");
  await database.exec("release savepoint expected_rejection");
  assert.ok(rejection, `Expected PostgreSQL to reject: ${sql}`);
  if (codes) {
    assert.ok(codes.includes(rejection.code), `Unexpected SQLSTATE ${rejection.code}: ${rejection.message}`);
  }
}

const actors = {
  admin: "10000000-0000-4000-8000-000000000001",
  guruA: "10000000-0000-4000-8000-000000000002",
  guruB: "10000000-0000-4000-8000-000000000003",
  inactive: "10000000-0000-4000-8000-000000000004",
  unprofiled: "10000000-0000-4000-8000-000000000005",
};

const classId = "10000000-0000-4000-8000-000000000001";
const inactiveClassId = "10000000-0000-4000-8000-000000000007";
const recordIds = {
  own: "20000000-0000-4000-8000-000000000001",
  other: "20000000-0000-4000-8000-000000000002",
  mutqin: "20000000-0000-4000-8000-000000000003",
};

function recordInsert(overrides = {}) {
  const record = {
    student_name: "Siswa Pengujian",
    class_id: classId,
    tasmi_date: "2026-10-22",
    tasmi_time: "08:30:00",
    juz_details: [30],
    is_mutqin: false,
    score_fashohah: 90,
    score_tajwid: 91,
    score_kelancaran: 92,
    score_kompilasi: 93,
    teacher_id: actors.guruA,
    ...overrides,
  };
  const columns = Object.keys(record);
  return {
    sql: `insert into public.tasmi_records (${columns.join(", ")}) values (${columns.map((_, index) => `$${index + 1}`).join(", ")}) returning *`,
    parameters: Object.values(record),
  };
}

async function insertRecord(overrides) {
  const insert = recordInsert(overrides);
  return (await rows(insert.sql, insert.parameters))[0];
}

async function rejectRecord(overrides, codes = ["23514", "42501", "22P02", "23502"]) {
  const insert = recordInsert(overrides);
  await rejects(insert.sql, insert.parameters, codes);
}

async function createSupabaseFixtures() {
  await database.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role supabase_auth_admin nologin;
    create schema auth;
    create schema storage;
    create table auth.users (
      id uuid primary key,
      email text unique,
      raw_user_meta_data jsonb not null default '{}'::jsonb
    );
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function auth.role() returns text language sql stable as $$
      select nullif(current_setting('request.jwt.claim.role', true), '')
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
    $$;
    grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    grant select, delete on auth.users to supabase_auth_admin;
    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets(id),
      name text not null,
      owner uuid,
      owner_id text,
      metadata jsonb,
      unique(bucket_id, name)
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
  `);
}

try {
  await createSupabaseFixtures();
  const migration = await readFile(new URL("../supabase/migrations/20261022000100_phase_1_foundation.sql", import.meta.url), "utf8");
  const teacherDeletionMigration = await readFile(new URL("../supabase/migrations/20261023000100_phase_3_teacher_deletion.sql", import.meta.url), "utf8");
  const activeClassMigration = await readFile(new URL("../supabase/migrations/20261023000200_phase_4_active_class.sql", import.meta.url), "utf8");
  const certificateStorageMigration = await readFile(new URL("../supabase/migrations/20261026000100_phase_6_certificate_storage.sql", import.meta.url), "utf8");
  const globalScheduleMigration = await readFile(new URL("../supabase/migrations/20261029000100_phase_7_global_schedule.sql", import.meta.url), "utf8");
  const seed = await readFile(new URL("../supabase/seed.sql", import.meta.url), "utf8");

  await test("migration executes and enables RLS on all four application tables", async () => {
    await database.exec(migration);
    const tables = await rows(`
      select relname, relrowsecurity from pg_class
      where relnamespace = 'public'::regnamespace
      and relname in ('users_profiles', 'classes', 'system_settings', 'tasmi_records')
      order by relname
    `);
    assert.equal(tables.length, 4);
    assert.ok(tables.every((table) => table.relrowsecurity));
  });

  await test("teacher deletion migration changes only the Auth-to-profile cascade", async () => {
    await database.exec(teacherDeletionMigration);
    const constraints = await rows(`
      select conname, confdeltype from pg_constraint
      where conname in (
        'users_profiles_id_fkey',
        'tasmi_records_teacher_id_fkey',
        'tasmi_records_verified_by_fkey'
      ) order by conname
    `);
    assert.deepEqual(constraints, [
      { conname: "tasmi_records_teacher_id_fkey", confdeltype: "r" },
      { conname: "tasmi_records_verified_by_fkey", confdeltype: "r" },
      { conname: "users_profiles_id_fkey", confdeltype: "c" },
    ]);
  });

  await test("active-class migration executes without exposing its privileged trigger helper", async () => {
    await database.exec(activeClassMigration);
    for (const role of ["anon", "authenticated", "service_role"]) {
      const privilege = (await rows("select has_function_privilege($1, 'private.guard_tasmi_active_class()', 'execute') as allowed", [role]))[0];
      assert.equal(privilege.allowed, false);
    }
  });

  await test("certificate storage migration configures a private 2 MiB bucket restricted to raster image MIME types", async () => {
    await database.exec(certificateStorageMigration);
    assert.deepEqual(await rows("select id, name, public, file_size_limit::int, allowed_mime_types from storage.buckets where id = 'certificate-assets'"), [
      { id: "certificate-assets", name: "certificate-assets", public: false, file_size_limit: 2097152, allowed_mime_types: ["image/png", "image/jpeg", "image/webp"] },
    ]);
    const policies = await rows("select policyname, permissive from pg_policies where schemaname = 'storage' and tablename = 'objects' order by policyname");
    assert.equal(policies.length, 6);
    assert.equal(policies.filter((policy) => policy.permissive === "RESTRICTIVE").length, 3);
  });

  await test("global schedule migration exposes only a stable authenticated RPC and preserves all existing table policies", async () => {
    const policiesBefore = await rows("select * from pg_policies where schemaname = 'public' order by tablename, policyname");
    await database.exec(globalScheduleMigration);
    assert.deepEqual(await rows("select * from pg_policies where schemaname = 'public' order by tablename, policyname"), policiesBefore);
    for (const role of ["anon", "service_role", "authenticated"]) {
      assert.equal((await rows("select has_function_privilege($1, 'public.get_global_tasmi_schedule(date)', 'execute') as allowed", [role]))[0].allowed, role === "authenticated");
    }
    const definition = (await rows("select prosecdef, provolatile, proconfig from pg_proc where oid = 'public.get_global_tasmi_schedule(date)'::regprocedure"))[0];
    assert.equal(definition.prosecdef, true);
    assert.equal(definition.provolatile, "s");
    assert.deepEqual(definition.proconfig, ['search_path=""']);
    const index = (await rows("select indexdef from pg_indexes where schemaname = 'public' and indexname = 'tasmi_records_schedule_date_time_id_idx'"))[0];
    assert.match(index.indexdef, /\(tasmi_date, tasmi_time, id\)/);
  });

  await test("business seed supplies six exact class colors and a closed singleton session", async () => {
    await database.exec(seed);
    const classes = await rows("select name, color_code from public.classes order by name");
    assert.deepEqual(classes, [
      { name: "Kelas 1", color_code: "#0e7b28" },
      { name: "Kelas 2", color_code: "#2c389a" },
      { name: "Kelas 3", color_code: "#b63333" },
      { name: "Kelas 4", color_code: "#1fa6a9" },
      { name: "Kelas 5", color_code: "#ff6c03" },
      { name: "Kelas 6", color_code: "#8815a8" },
    ]);
    assert.deepEqual(await rows("select id, is_input_session_active from public.system_settings"), [
      { id: 1, is_input_session_active: false },
    ]);
    assert.equal((await rows("select * from public.users_profiles")).length, 0);
  });

  await test("rerunning seed preserves customized class and system settings", async () => {
    await query("update public.classes set color_code = '#123456' where id = $1", [classId]);
    await query("update public.system_settings set headmaster_name = 'Nama Khusus', is_input_session_active = true where id = 1");
    await database.exec(seed);
    assert.equal((await rows("select color_code from public.classes where id = $1", [classId]))[0].color_code, "#123456");
    assert.deepEqual(await rows("select headmaster_name, is_input_session_active from public.system_settings"), [
      { headmaster_name: "Nama Khusus", is_input_session_active: true },
    ]);
    assert.equal((await rows("select * from public.classes")).length, 6);
  });

  for (const [name, id] of Object.entries(actors)) {
    await query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
      id, `${name.toLowerCase()}@example.test`, JSON.stringify({ role: "admin", is_active: true }),
    ]);
    if (name !== "unprofiled") {
      await query("insert into public.users_profiles (id, full_name, username, role, is_active) values ($1, $2, $3, $4, $5)", [
        id, `Akun ${name}`, name.toLowerCase(), name === "admin" ? "admin" : "guru", name !== "inactive",
      ]);
    }
  }

  const certificateLogoPath = "logos/50000000-0000-4000-8000-000000000001.png";
  const otherLogoPath = "logos/50000000-0000-4000-8000-000000000002.webp";

  await test("only an active admin may create, select and delete private certificate assets without overwriting them", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await query("insert into storage.objects (bucket_id, name) values ('certificate-assets', $1)", [certificateLogoPath]);
      assert.equal((await rows("select name from storage.objects where bucket_id = 'certificate-assets'"))[0].name, certificateLogoPath);
      assert.equal((await rows("update storage.objects set metadata = '{}' where bucket_id = 'certificate-assets' returning id")).length, 0);
      await query("insert into storage.objects (bucket_id, name) values ('certificate-assets', $1)", [otherLogoPath]);
      assert.equal((await rows("delete from storage.objects where name = $1 returning id", [otherLogoPath])).length, 1);
    });
    for (const [role, userId] of [["anon", null], ["authenticated", actors.guruA], ["authenticated", actors.inactive], ["authenticated", actors.unprofiled]]) {
      await asRole(role, userId, async () => {
        assert.equal((await rows("select * from storage.objects where bucket_id = 'certificate-assets'")).length, 0);
        await rejects("insert into storage.objects (bucket_id, name) values ('certificate-assets', $1)", [otherLogoPath], ["42501"]);
        assert.equal((await rows("delete from storage.objects where name = $1 returning id", [certificateLogoPath])).length, 0);
      });
    }
  });

  await test("certificate asset policies reject paths, extensions and remote URL names outside the generated UUID namespace", async () => {
    await asRole("authenticated", actors.admin, async () => {
      for (const path of ["https://example.test/logo.png", "logos/../logo.png", "logos/logo.png", otherLogoPath.replace(".webp", ".svg"), otherLogoPath.toUpperCase(), otherLogoPath.replace("logos/", "other/")]) {
        await rejects("insert into storage.objects (bucket_id, name) values ('certificate-assets', $1)", [path], ["42501"]);
      }
    });
  });

  await test("restrictive bucket guards resist a permissive policy from another feature without breaking other buckets", async () => {
    await query("insert into storage.buckets (id, name) values ('unrelated-assets', 'unrelated-assets')");
    await database.exec("create policy unrelated_permissive_fixture on storage.objects for all to anon, authenticated using (true) with check (true)");
    try {
      await asRole("authenticated", actors.admin, async () => {
        assert.equal((await rows("update storage.objects set metadata = '{}' where bucket_id = 'certificate-assets' returning id")).length, 0);
        await rejects("insert into storage.objects (bucket_id, name) values ('certificate-assets', 'invalid.svg')", [], ["42501"]);
      });
      for (const [role, userId] of [["anon", null], ["authenticated", actors.guruA], ["authenticated", actors.inactive], ["authenticated", actors.unprofiled]]) {
        await asRole(role, userId, async () => {
          assert.equal((await rows("select * from storage.objects where bucket_id = 'certificate-assets'")).length, 0);
          await rejects("insert into storage.objects (bucket_id, name) values ('certificate-assets', $1)", [otherLogoPath], ["42501"]);
          assert.equal((await rows("delete from storage.objects where name = $1 returning id", [certificateLogoPath])).length, 0);
          await query("insert into storage.objects (bucket_id, name) values ('unrelated-assets', gen_random_uuid()::text)");
        });
      }
    } finally {
      await database.exec("drop policy unrelated_permissive_fixture on storage.objects");
    }
  });

  await test("admin deactivation immediately revokes certificate storage access even with the same authenticated identity", async () => {
    await query("update public.users_profiles set is_active = false where id = $1", [actors.admin]);
    try {
      await asRole("authenticated", actors.admin, async () => {
        assert.equal((await rows("select * from storage.objects where bucket_id = 'certificate-assets'")).length, 0);
        await rejects("insert into storage.objects (bucket_id, name) values ('certificate-assets', $1)", [otherLogoPath], ["42501"]);
      });
    } finally {
      await query("update public.users_profiles set is_active = true where id = $1", [actors.admin]);
    }
  });

  await test("certificate settings updates keep the input session and stale revisions cannot overwrite a concurrent save", async () => {
    const token = (await rows("select updated_at::text as revision, is_input_session_active from public.system_settings where id = 1"))[0];
    await asRole("authenticated", actors.admin, async () => {
      const saved = await rows("update public.system_settings set certificate_city = 'Bandar Lampung', school_logo_url = $1, paper_size = 'F4' where id = 1 and updated_at = $2::timestamptz returning is_input_session_active, school_logo_url, paper_size", [certificateLogoPath, token.revision]);
      assert.deepEqual(saved, [{ is_input_session_active: token.is_input_session_active, school_logo_url: certificateLogoPath, paper_size: "F4" }]);
      assert.equal((await rows("update public.system_settings set certificate_city = 'Stale City' where id = 1 and updated_at = $1::timestamptz returning id", [token.revision])).length, 0);
    });
    await asRole("authenticated", actors.guruA, async () => {
      assert.equal((await rows("update public.system_settings set school_logo_url = null, paper_size = 'A4' where id = 1 returning id")).length, 0);
    });
  });

  await test("anonymous access is denied for every application table", async () => {
    await asRole("anon", null, async () => {
      for (const table of ["users_profiles", "classes", "system_settings", "tasmi_records"]) {
        await rejects(`select * from public.${table}`, [], ["42501"]);
      }
    });
  });

  await test("Auth metadata cannot grant an unprofiled account an application role", async () => {
    await asRole("authenticated", actors.unprofiled, async () => {
      assert.equal((await rows("select private.current_app_role() as role"))[0].role, null);
      for (const table of ["users_profiles", "classes", "system_settings", "tasmi_records"]) {
        assert.equal((await rows(`select * from public.${table}`)).length, 0);
      }
      await rejects("insert into public.users_profiles (id, full_name, username, role) values ($1, 'Escalation', 'escalation', 'admin')", [actors.unprofiled], ["42501"]);
      await rejectRecord({ teacher_id: actors.unprofiled });
    });
  });

  await test("inactive profiles lose all application reads and writes", async () => {
    await asRole("authenticated", actors.inactive, async () => {
      assert.equal((await rows("select private.current_app_role() as role"))[0].role, null);
      for (const table of ["users_profiles", "classes", "system_settings", "tasmi_records"]) {
        assert.equal((await rows(`select * from public.${table}`)).length, 0);
      }
      await rejectRecord({ teacher_id: actors.inactive });
      assert.equal((await rows("update public.system_settings set is_input_session_active = true returning id")).length, 0);
    });
  });

  await test("guru can read only their profile and cannot escalate role or edit master data", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      assert.deepEqual((await rows("select id from public.users_profiles")).map((row) => row.id), [actors.guruA]);
      assert.equal((await rows("select * from public.classes")).length, 6);
      assert.equal((await rows("select * from public.system_settings")).length, 1);
      assert.equal((await rows("update public.users_profiles set role = 'admin' where id = $1 returning id", [actors.guruA])).length, 0);
      assert.equal((await rows("delete from public.users_profiles where id = $1 returning id", [actors.guruA])).length, 0);
      await rejects("insert into public.users_profiles (id, full_name, username, role) values ($1, 'Escalation', 'escalation', 'admin')", [actors.unprofiled], ["42501"]);
      await rejects("insert into public.classes (name, color_code) values ('Illegal', '#123456')", [], ["42501"]);
      assert.equal((await rows("update public.classes set name = 'Illegal' where id = $1 returning id", [classId])).length, 0);
      assert.equal((await rows("delete from public.classes where id = $1 returning id", [classId])).length, 0);
      assert.equal((await rows("update public.system_settings set is_input_session_active = false returning id")).length, 0);
      await rejects("delete from public.system_settings", [], ["42501"]);
    });
  });

  await test("open session allows guru to create and edit their own pending record", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      const inserted = await insertRecord({ id: recordIds.own });
      assert.equal(inserted.status, "pending");
      assert.equal(inserted.verified_at, null);
      assert.equal(inserted.verified_by, null);
      const updated = await rows("update public.tasmi_records set student_name = 'Siswa Diperbarui' where id = $1 returning student_name", [recordIds.own]);
      assert.deepEqual(updated, [{ student_name: "Siswa Diperbarui" }]);
    });
    await asRole("authenticated", actors.guruB, async () => {
      await insertRecord({ id: recordIds.other, teacher_id: actors.guruB });
    });
  });

  await test("raw API inserts reject inactive or missing classes without bypassing RLS", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await query("insert into public.classes (id, name, color_code, is_active) values ($1, 'Kelas Nonaktif', '#abcdef', false)", [inactiveClassId]);
    });
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({ class_id: inactiveClassId }, ["23514"]);
      await rejectRecord({ class_id: "10000000-0000-4000-8000-000000000099" }, ["23514"]);
      assert.equal((await rows("select id from public.tasmi_records")).length, 1);
    });
    await asRole("authenticated", actors.admin, async () => {
      await rejectRecord({ class_id: inactiveClassId }, ["23514"]);
    });
  });

  await test("deactivation retains historical access and pending edits but prevents new class assignment", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.classes set is_active = false where id = $1", [classId]);
    });
    await asRole("authenticated", actors.guruA, async () => {
      assert.equal((await rows("select id from public.tasmi_records where id = $1", [recordIds.own])).length, 1);
      const updated = await rows("update public.tasmi_records set student_name = 'Riwayat Kelas Nonaktif', class_id = class_id where id = $1 returning id", [recordIds.own]);
      assert.deepEqual(updated, [{ id: recordIds.own }]);
      await rejectRecord({}, ["23514"]);
      await rejects("update public.tasmi_records set class_id = $1 where id = $2", [inactiveClassId, recordIds.own], ["23514"]);
    });
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.classes set is_active = true where id = $1", [classId]);
    });
  });

  await test("guru cannot see, edit, delete, or impersonate another guru's records", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      assert.deepEqual((await rows("select id from public.tasmi_records")).map((row) => row.id), [recordIds.own]);
      assert.equal((await rows("update public.tasmi_records set student_name = 'Illegal' where id = $1 returning id", [recordIds.other])).length, 0);
      assert.equal((await rows("delete from public.tasmi_records where id = $1 returning id", [recordIds.own])).length, 0);
      await rejectRecord({ teacher_id: actors.guruB });
      await rejects("update public.tasmi_records set teacher_id = $1 where id = $2", [actors.guruB, recordIds.own], ["23514", "42501"]);
      await rejects("update public.tasmi_records set id = gen_random_uuid() where id = $1", [recordIds.own], ["23514"]);
    });
  });

  await test("all four score fields reject out-of-range, fractional, and null values", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      for (const field of ["score_fashohah", "score_tajwid", "score_kelancaran", "score_kompilasi"]) {
        for (const value of [85, 96, 90.5, null]) {
          await rejectRecord({ [field]: value });
        }
      }
      await insertRecord({ score_fashohah: 86, score_tajwid: 95, score_kelancaran: 86, score_kompilasi: 95 });
    });
  });

  await test("PostgreSQL rejects impossible event dates and times and accepts a valid leap date", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      for (const date of ["2026-02-29", "2026-02-30", "2026-13-01"]) {
        await rejectRecord({ tasmi_date: date }, ["22007", "22008"]);
      }
      for (const time of ["25:00", "10:60", "invalid"]) {
        await rejectRecord({ tasmi_time: time }, ["22007", "22008"]);
      }
      await rejectRecord({ tasmi_date: null }, ["23502"]);
      await rejectRecord({ tasmi_time: null }, ["23502"]);
      const leapRecord = await insertRecord({ tasmi_date: "2028-02-29", tasmi_time: "23:59" });
      assert.equal(leapRecord.tasmi_date.toISOString().slice(0, 10), "2028-02-29");
      assert.equal(leapRecord.tasmi_time, "23:59:00");
    });
  });

  await test("juz validation rejects empty, duplicate, out-of-range, null, and multidimensional arrays", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      for (const invalid of [[], [0], [31], [null], [28, 28], [[27, 28], [29, 30]]]) {
        await rejectRecord({ juz_details: invalid, is_mutqin: true });
      }
      await rejectRecord({ juz_details: null });
      await rejectRecord({ juz_details: [29, 30], is_mutqin: false });
      const mutqin = await insertRecord({ id: recordIds.mutqin, juz_details: [28, 29, 30], is_mutqin: true });
      assert.deepEqual(mutqin.juz_details, [28, 29, 30]);
      await insertRecord({ juz_details: [30], is_mutqin: true });
    });
  });

  await test("guru cannot verify records or supply verifier audit metadata", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({ status: "telah_tertasmi", verified_by: actors.admin, verified_at: "2026-10-22T00:00:00Z" });
      await rejectRecord({ verified_by: actors.admin, verified_at: "2026-10-22T00:00:00Z" });
      await rejects("update public.tasmi_records set status = 'telah_tertasmi' where id = $1", [recordIds.own], ["42501"]);
      await rejects("update public.tasmi_records set verified_by = $1, verified_at = now() where id = $2", [actors.admin, recordIds.own], ["42501"]);
    });
  });

  await test("closed session blocks teacher insert and update while retaining their read access", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.system_settings set is_input_session_active = false where id = 1");
    });
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({});
      assert.equal((await rows("update public.tasmi_records set student_name = 'Illegal' where id = $1 returning id", [recordIds.own])).length, 0);
      assert.equal((await rows("select id from public.tasmi_records where id = $1", [recordIds.own])).length, 1);
    });
  });

  await test("admin can manage classes and profiles and verify records while input is closed", async () => {
    await asRole("authenticated", actors.admin, async () => {
      assert.equal((await rows("select * from public.users_profiles")).length, 4);
      assert.ok((await rows("select * from public.tasmi_records")).length >= 2);
      const created = (await rows("insert into public.classes (name, color_code) values ('Kelas Tes', '#abcdef') returning id"))[0];
      assert.equal((await rows("update public.classes set name = 'Kelas Tes Edit' where id = $1 returning id", [created.id])).length, 1);
      assert.equal((await rows("delete from public.classes where id = $1 returning id", [created.id])).length, 1);
      await query("insert into public.users_profiles (id, full_name, username, role) values ($1, 'Guru Baru', 'guru.baru', 'guru')", [actors.unprofiled]);
      assert.equal((await rows("update public.users_profiles set full_name = 'Guru Edit' where id = $1 returning id", [actors.unprofiled])).length, 1);
      assert.equal((await rows("delete from public.users_profiles where id = $1 returning id", [actors.unprofiled])).length, 1);
      const verified = (await rows("update public.tasmi_records set status = 'telah_tertasmi', verified_by = $1, verified_at = '2000-01-01' where id = $2 returning status, verified_by, verified_at", [actors.guruB, recordIds.own]))[0];
      assert.equal(verified.status, "telah_tertasmi");
      assert.equal(verified.verified_by, actors.admin);
      assert.ok(new Date(verified.verified_at).getFullYear() > 2000);
      const createdRecord = await insertRecord({ student_name: "Input Admin" });
      assert.equal((await rows("delete from public.tasmi_records where id = $1 returning id", [createdRecord.id])).length, 1);
    });
  });

  await test("verified records retain the original audit trail and cannot be edited by guru", async () => {
    const original = (await rows("select verified_at, verified_by from public.tasmi_records where id = $1", [recordIds.own]))[0];
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.system_settings set is_input_session_active = true where id = 1");
      const changed = (await rows("update public.tasmi_records set student_name = 'Koreksi Admin', verified_by = $1, verified_at = '2000-01-01' where id = $2 returning verified_at, verified_by", [actors.guruB, recordIds.own]))[0];
      assert.deepEqual(changed, original);
    });
    await asRole("authenticated", actors.guruA, async () => {
      assert.equal((await rows("update public.tasmi_records set student_name = 'Illegal' where id = $1 returning id", [recordIds.own])).length, 0);
      assert.equal((await rows("update public.tasmi_records set status = 'pending' where id = $1 returning id", [recordIds.own])).length, 0);
    });
  });

  const verificationRecordId = "20000000-0000-4000-8000-000000000090";
  let verifiedSnapshot;
  const timestampTokenSql = `to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

  await test("admin verification conditionally matches the full six-digit revision token and preserves the original teacher and creation time", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      await insertRecord({ id: verificationRecordId });
    });
    const original = (await rows(`select teacher_id, created_at::text as created_at, ${timestampTokenSql} as revision from public.tasmi_records where id = $1`, [verificationRecordId]))[0];
    assert.match(original.revision, /\.\d{6}Z$/);
    await asRole("authenticated", actors.admin, async () => {
      const verified = await rows(`update public.tasmi_records set status = 'telah_tertasmi' where id = $1 and status = 'pending' and updated_at = $2::timestamptz returning teacher_id, created_at::text as created_at, status, verified_by, verified_at`, [verificationRecordId, original.revision]);
      assert.equal(verified.length, 1);
      assert.equal(verified[0].teacher_id, original.teacher_id);
      assert.deepEqual(verified[0].created_at, original.created_at);
      assert.equal(verified[0].status, "telah_tertasmi");
      assert.equal(verified[0].verified_by, actors.admin);
      assert.ok(verified[0].verified_at);
    });
    verifiedSnapshot = await rows("select * from public.tasmi_records where id = $1", [verificationRecordId]);
  });

  await test("repeated conditional verification changes zero rows and retains the original audit trail", async () => {
    const revision = (await rows(`select ${timestampTokenSql} as revision from public.tasmi_records where id = $1`, [verificationRecordId]))[0].revision;
    await asRole("authenticated", actors.admin, async () => {
      assert.equal((await rows("update public.tasmi_records set status = 'telah_tertasmi' where id = $1 and status = 'pending' and updated_at = $2::timestamptz returning id", [verificationRecordId, revision])).length, 0);
    });
    assert.deepEqual(await rows("select * from public.tasmi_records where id = $1", [verificationRecordId]), verifiedSnapshot);
  });

  await test("a guru edit invalidates an open admin review token instead of verifying unseen changes", async () => {
    const staleId = "20000000-0000-4000-8000-000000000091";
    await asRole("authenticated", actors.guruA, async () => { await insertRecord({ id: staleId }); });
    const revision = (await rows(`select ${timestampTokenSql} as revision from public.tasmi_records where id = $1`, [staleId]))[0].revision;
    await asRole("authenticated", actors.guruA, async () => {
      await query("update public.tasmi_records set student_name = 'Perubahan Sesudah Ditinjau' where id = $1", [staleId]);
    });
    const changedRevision = (await rows(`select ${timestampTokenSql} as revision from public.tasmi_records where id = $1`, [staleId]))[0].revision;
    assert.notEqual(changedRevision, revision);
    await asRole("authenticated", actors.admin, async () => {
      assert.equal((await rows("update public.tasmi_records set status = 'telah_tertasmi' where id = $1 and status = 'pending' and updated_at = $2::timestamptz returning id", [staleId, revision])).length, 0);
    });
    assert.deepEqual(await rows("select student_name, status, verified_at, verified_by from public.tasmi_records where id = $1", [staleId]), [
      { student_name: "Perubahan Sesudah Ditinjau", status: "pending", verified_at: null, verified_by: null },
    ]);
  });

  await test("admin monitoring joins inactive teacher and class history while guru row isolation remains intact", async () => {
    const historyId = "20000000-0000-4000-8000-000000000092";
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.classes set is_active = true where id = $1", [inactiveClassId]);
      await insertRecord({ id: historyId, teacher_id: actors.guruB, class_id: inactiveClassId });
      await query("update public.classes set is_active = false where id = $1", [inactiveClassId]);
      await query("update public.users_profiles set is_active = false where id = $1", [actors.guruB]);
      const history = await rows(`select record.id, teacher.full_name, teacher.is_active as teacher_active, school_class.name, school_class.is_active as class_active
        from public.tasmi_records record
        join public.users_profiles teacher on teacher.id = record.teacher_id
        join public.classes school_class on school_class.id = record.class_id
        where record.id = $1`, [historyId]);
      assert.deepEqual(history, [{ id: historyId, full_name: "Akun guruB", teacher_active: false, name: "Kelas Nonaktif", class_active: false }]);
    });
    await asRole("authenticated", actors.guruA, async () => {
      assert.equal((await rows("select id from public.tasmi_records where id = $1", [historyId])).length, 0);
      assert.equal((await rows("select id from public.users_profiles where id = $1", [actors.guruB])).length, 0);
      assert.ok((await rows("select teacher_id from public.tasmi_records")).every((record) => record.teacher_id === actors.guruA));
    });
    await asRole("authenticated", actors.guruB, async () => {
      assert.equal((await rows("select id from public.tasmi_records")).length, 0);
    });
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.users_profiles set is_active = true where id = $1", [actors.guruB]);
    });
  });

  await test("profile deactivation immediately denies an already authenticated teacher", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.users_profiles set is_active = false where id = $1", [actors.guruA]);
    });
    await asRole("authenticated", actors.guruA, async () => {
      assert.equal((await rows("select * from public.tasmi_records")).length, 0);
      assert.equal((await rows("select * from public.classes")).length, 0);
      await rejectRecord({});
    });
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.users_profiles set is_active = true where id = $1", [actors.guruA]);
    });
  });

  await test("singleton, immutable identifiers, role, username, color, and audit foreign keys are enforced", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await rejects("insert into public.system_settings (id) values (2)", [], ["23514"]);
      await rejects("delete from public.system_settings", [], ["42501"]);
      await rejects("update public.users_profiles set role = 'superadmin' where id = $1", [actors.guruA], ["23514"]);
      await rejects("update public.users_profiles set username = ' Uppercase ' where id = $1", [actors.guruA], ["23514"]);
      await rejects("update public.classes set color_code = 'red' where id = $1", [classId], ["23514"]);
      await rejects("update public.classes set id = gen_random_uuid() where id = $1", [classId], ["23514"]);
      await rejects("delete from public.users_profiles where id = $1", [actors.guruA], ["23503", "23001"]);
      await rejects("delete from public.classes where id = $1", [classId], ["23503", "23001"]);
    });
  });

  // Simulate the Auth service's DELETE inside PostgreSQL, not its HTTP API.
  // The cascade and history restriction must be one database operation.
  await test("deleting an unused Auth teacher atomically removes its profile", async () => {
    const unusedTeacherId = "10000000-0000-4000-8000-000000000006";
    await query("insert into auth.users (id, email) values ($1, 'unused@example.test')", [unusedTeacherId]);
    await query("insert into public.users_profiles (id, full_name, username, role) values ($1, 'Guru Tanpa Riwayat', 'guru.tanpa.riwayat', 'guru')", [unusedTeacherId]);
    await asRole("supabase_auth_admin", null, async () => {
      assert.equal((await rows("delete from auth.users where id = $1 returning id", [unusedTeacherId])).length, 1);
    });
    assert.equal((await rows("select id from auth.users where id = $1", [unusedTeacherId])).length, 0);
    assert.equal((await rows("select id from public.users_profiles where id = $1", [unusedTeacherId])).length, 0);
  });

  await test("history blocks an Auth cascade atomically and retains the user, profile, and records", async () => {
    const originalProfile = await rows("select * from public.users_profiles where id = $1", [actors.guruA]);
    const originalRecords = await rows("select id, teacher_id from public.tasmi_records where teacher_id = $1 order by id", [actors.guruA]);
    assert.ok(originalRecords.length > 0);
    await asRole("supabase_auth_admin", null, async () => {
      await rejects("delete from auth.users where id = $1", [actors.guruA], ["23503", "23001"]);
    });
    assert.equal((await rows("select id from auth.users where id = $1", [actors.guruA])).length, 1);
    assert.deepEqual(await rows("select * from public.users_profiles where id = $1", [actors.guruA]), originalProfile);
    assert.deepEqual(await rows("select id, teacher_id from public.tasmi_records where teacher_id = $1 order by id", [actors.guruA]), originalRecords);
  });

  await test("verification history also blocks cascading deletion of its verifier", async () => {
    await asRole("supabase_auth_admin", null, async () => {
      await rejects("delete from auth.users where id = $1", [actors.admin], ["23503", "23001"]);
    });
    assert.equal((await rows("select id from auth.users where id = $1", [actors.admin])).length, 1);
    assert.equal((await rows("select id from public.users_profiles where id = $1", [actors.admin])).length, 1);
    assert.equal((await rows("select verified_by from public.tasmi_records where id = $1", [recordIds.own]))[0].verified_by, actors.admin);
  });

  await test("failed provisioning can clean up an Auth account that has no application profile", async () => {
    assert.equal((await rows("select id from public.users_profiles where id = $1", [actors.unprofiled])).length, 0);
    await asRole("supabase_auth_admin", null, async () => {
      assert.equal((await rows("delete from auth.users where id = $1 returning id", [actors.unprofiled])).length, 1);
    });
  });

  const scheduleDate = "2030-01-02";
  const scheduleIds = [
    "70000000-0000-4000-8000-000000000001",
    "70000000-0000-4000-8000-000000000002",
    "70000000-0000-4000-8000-000000000003",
    "70000000-0000-4000-8000-000000000004",
  ];

  await test("active Guru sees all teachers' daily schedules chronologically with a seven-column projection and stable ties", async () => {
    await asRole("authenticated", actors.admin, async () => {
      // Insert deliberately out of chronological order and retain one verified record.
      await insertRecord({ id: scheduleIds[3], student_name: "Jadwal Sore", tasmi_date: scheduleDate, tasmi_time: "15:00:00", teacher_id: actors.guruB });
      await insertRecord({ id: scheduleIds[2], student_name: "Jadwal Seri B", tasmi_date: scheduleDate, tasmi_time: "09:20:00", teacher_id: actors.guruB });
      await insertRecord({ id: scheduleIds[0], student_name: "Jadwal Pagi", tasmi_date: scheduleDate, tasmi_time: "08:00:00", teacher_id: actors.guruA });
      await insertRecord({ id: scheduleIds[1], student_name: "Jadwal Seri A", tasmi_date: scheduleDate, tasmi_time: "09:20:00", teacher_id: actors.guruA });
      await insertRecord({ student_name: "Tanggal Berbeda", tasmi_date: "2030-01-03", tasmi_time: "07:00:00", teacher_id: actors.guruB });
      await query("update public.tasmi_records set status = 'telah_tertasmi' where id = $1", [scheduleIds[3]]);
    });
    for (const actor of [actors.guruA, actors.guruB]) {
      await asRole("authenticated", actor, async () => {
        const schedule = await rows("select * from public.get_global_tasmi_schedule($1)", [scheduleDate]);
        assert.deepEqual(schedule.map((record) => record.id), scheduleIds);
        assert.deepEqual(Object.keys(schedule[0]), ["id", "tasmi_date", "tasmi_time", "student_name", "class_name", "class_color", "teacher_name"]);
        assert.deepEqual(schedule.map((record) => record.teacher_name), ["Akun guruA", "Akun guruA", "Akun guruB", "Akun guruB"]);
        assert.ok(schedule.every((record) => record.class_name === "Kelas 1" && record.class_color === "#123456"));
        assert.equal((await rows("select * from public.get_global_tasmi_schedule('2030-01-03')")).length, 1);
        assert.equal((await rows("select * from public.get_global_tasmi_schedule('2030-01-04')")).length, 0);
        const page = await rows("select * from public.get_global_tasmi_schedule($1) order by tasmi_date, tasmi_time, id limit 2 offset 1", [scheduleDate]);
        assert.deepEqual(page.map((record) => record.id), scheduleIds.slice(1, 3));
        assert.equal(Number((await rows("select count(*) as count from public.get_global_tasmi_schedule($1)", [scheduleDate]))[0].count), 4);
      });
    }
  });

  await test("global schedule read does not widen direct row/profile access or permit modifying another teacher's record", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      assert.ok((await rows("select teacher_id from public.tasmi_records")).every((record) => record.teacher_id === actors.guruA));
      assert.deepEqual(await rows("select id from public.users_profiles"), [{ id: actors.guruA }]);
      assert.equal((await rows("update public.tasmi_records set student_name = 'Illegal' where id = $1 returning id", [scheduleIds[2]])).length, 0);
      assert.equal((await rows("delete from public.tasmi_records where id = $1 returning id", [scheduleIds[2]])).length, 0);
      await rejects("select score_fashohah from public.get_global_tasmi_schedule($1)", [scheduleDate], ["42703"]);
      await rejects("select username from public.get_global_tasmi_schedule($1)", [scheduleDate], ["42703"]);
    });
  });

  await test("global schedule remains readable when input closes and preserves inactive teacher/class history", async () => {
    const originalSetting = (await rows("select is_input_session_active from public.system_settings where id = 1"))[0].is_input_session_active;
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.system_settings set is_input_session_active = false where id = 1");
      await query("update public.users_profiles set is_active = false where id = $1", [actors.guruB]);
      await query("update public.classes set is_active = false where id = $1", [classId]);
    });
    try {
      await asRole("authenticated", actors.guruA, async () => {
        const schedule = await rows("select * from public.get_global_tasmi_schedule($1)", [scheduleDate]);
        assert.deepEqual(schedule.map((record) => record.id), scheduleIds);
        assert.equal(schedule[2].teacher_name, "Akun guruB");
        assert.equal(schedule[2].class_name, "Kelas 1");
      });
      await asRole("authenticated", actors.guruB, async () => {
        await rejects("select * from public.get_global_tasmi_schedule($1)", [scheduleDate], ["42501"]);
      });
    } finally {
      await asRole("authenticated", actors.admin, async () => {
        await query("update public.system_settings set is_input_session_active = $1 where id = 1", [originalSetting]);
        await query("update public.users_profiles set is_active = true where id = $1", [actors.guruB]);
        await query("update public.classes set is_active = true where id = $1", [classId]);
      });
    }
  });

  await test("global schedule denies anonymous, admin, inactive, unprofiled and service identities", async () => {
    for (const [role, userId] of [["anon", null], ["authenticated", actors.admin], ["authenticated", actors.inactive], ["authenticated", actors.unprofiled], ["service_role", actors.guruA]]) {
      await asRole(role, userId, async () => {
        await rejects("select * from public.get_global_tasmi_schedule($1)", [scheduleDate], ["42501"]);
      });
    }
    await asRole("authenticated", null, async () => {
      await rejects("select * from public.get_global_tasmi_schedule($1)", [scheduleDate], ["42501"]);
    });
  });

  await test("global schedule requires one valid finite Gregorian date within the existing form's supported years", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      for (const date of [null, "0999-12-31", "10000-01-01", "infinity", "-infinity"]) {
        await rejects("select * from public.get_global_tasmi_schedule($1)", [date], ["22023"]);
      }
      for (const date of ["not-a-date", "2026-02-29", "2026-13-01"]) {
        await rejects("select * from public.get_global_tasmi_schedule($1)", [date], ["22007", "22008"]);
      }
      for (const date of ["1000-01-01", "9999-12-31"]) {
        assert.equal((await rows("select * from public.get_global_tasmi_schedule($1)", [date])).length, 0);
      }
      // Earlier validation tests deliberately inserted a leap-day record.
      assert.equal((await rows("select * from public.get_global_tasmi_schedule('2028-02-29')")).length, 1);
    });
  });

  const slotMigration = await readFile(new URL("../supabase/migrations/20261029000200_phase_7_slot_booking.sql", import.meta.url), "utf8");
  await test("slot migration preserves every historical row and installs a private VOLATILE day-row write mutex", async () => {
    const legacy = await rows("select * from public.tasmi_records order by id");
    await database.exec(slotMigration);
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), legacy);
    assert.equal((await rows("select * from private.tasmi_slot_days")).length, 0);
    const helper = (await rows("select provolatile, prosecdef, proconfig from pg_proc where oid = 'private.guard_tasmi_slot()'::regprocedure"))[0];
    assert.equal(helper.provolatile, "v");
    assert.equal(helper.prosecdef, true);
    assert.deepEqual(helper.proconfig, ['search_path=""']);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal((await rows("select has_table_privilege($1, 'private.tasmi_slot_days', 'SELECT,INSERT,UPDATE,DELETE') as allowed", [role]))[0].allowed, false);
      assert.equal((await rows("select has_function_privilege($1, 'private.guard_tasmi_slot()', 'EXECUTE') as allowed", [role]))[0].allowed, false);
    }
  });

  const bookingDate = "2040-01-02";
  let bookingId;
  await test("global slot checks reject overlaps on both sides and allow exactly 40 minutes across teachers and statuses", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      bookingId = (await insertRecord({ tasmi_date: bookingDate, tasmi_time: "10:00" })).id;
    });
    let nextId;
    await asRole("authenticated", actors.guruB, async () => {
      for (const time of ["09:25", "09:55", "10:00", "10:05", "10:35"]) {
        await rejectRecord({ tasmi_date: bookingDate, tasmi_time: time, teacher_id: actors.guruB }, ["23P01"]);
      }
      await insertRecord({ tasmi_date: bookingDate, tasmi_time: "09:20", teacher_id: actors.guruB });
      nextId = (await insertRecord({ tasmi_date: bookingDate, tasmi_time: "10:40", teacher_id: actors.guruB })).id;
    });
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.tasmi_records set status = 'telah_tertasmi' where id = $1", [nextId]);
    });
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({ tasmi_date: bookingDate, tasmi_time: "11:15" }, ["23P01"]);
      await insertRecord({ tasmi_date: bookingDate, tasmi_time: "11:20" });
      // Same clock time on another date is an independent schedule.
      await insertRecord({ tasmi_date: "2040-01-03", tasmi_time: "10:00" });
    });
  });

  await test("new slots require whole five-minute starts while allowing 00:00 and 23:55", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      for (const time of ["08:01", "08:06", "08:59", "08:00:01", "08:00:00.1", "24:00:00"]) {
        await rejectRecord({ tasmi_date: "2040-02-01", tasmi_time: time }, ["23514"]);
      }
      await insertRecord({ tasmi_date: "2040-02-01", tasmi_time: "00:00" });
      await insertRecord({ tasmi_date: "2040-02-01", tasmi_time: "23:55" });
    });
  });

  await test("legacy overlaps/non-five-minute records remain editable without slot changes and reserve their original intervals", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.tasmi_records set status = 'telah_tertasmi' where id = any($1::uuid[])", [scheduleIds.slice(1, 3)]);
      await query("update public.tasmi_records set student_name = student_name || ' Legacy' where tasmi_date = '2028-02-29'");
    });
    assert.equal((await rows("select * from private.tasmi_slot_days where tasmi_date in ('2030-01-02','2028-02-29')")).length, 0);
    assert.equal((await rows("select count(*)::integer as count from public.tasmi_records where tasmi_date = '2030-01-02' and tasmi_time = '09:20'"))[0].count, 2);
    assert.equal((await rows("select tasmi_time from public.tasmi_records where tasmi_date = '2028-02-29'"))[0].tasmi_time, "23:59:00");
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({ tasmi_date: "2030-01-02", tasmi_time: "09:55" }, ["23P01"]);
      await rejectRecord({ tasmi_date: "2028-02-29", tasmi_time: "23:20" }, ["23P01"]);
      await insertRecord({ tasmi_date: "2028-02-29", tasmi_time: "23:15" });
    });
  });

  await test("slot updates ignore their own row but reject another owner and correctly release the old date", async () => {
    let movableId;
    await asRole("authenticated", actors.guruA, async () => {
      movableId = (await insertRecord({ tasmi_date: "2040-03-01", tasmi_time: "08:00" })).id;
      assert.equal((await rows("update public.tasmi_records set tasmi_time = '08:05' where id = $1 returning id", [movableId])).length, 1);
    });
    await asRole("authenticated", actors.guruB, async () => {
      await insertRecord({ tasmi_date: "2040-03-01", tasmi_time: "08:45", teacher_id: actors.guruB });
    });
    await asRole("authenticated", actors.guruA, async () => {
      await rejects("update public.tasmi_records set tasmi_time = '08:10' where id = $1", [movableId], ["23P01"]);
      await rejects("update public.tasmi_records set tasmi_time = '08:06' where id = $1", [movableId], ["23514"]);
      assert.equal((await rows("update public.tasmi_records set tasmi_date = '2040-03-02' where id = $1 returning id", [movableId])).length, 1);
      await insertRecord({ tasmi_date: "2040-03-01", tasmi_time: "08:05" });
    });
  });

  await test("failed booking and failed constraints roll back all day-mutex changes", async () => {
    const revision = await rows("select * from private.tasmi_slot_days where tasmi_date = $1", [bookingDate]);
    const count = (await rows("select count(*) as count from public.tasmi_records"))[0].count;
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({ tasmi_date: bookingDate, tasmi_time: "10:05" }, ["23P01"]);
      await rejectRecord({ tasmi_date: "2040-04-01", tasmi_time: "08:00", score_tajwid: 85 }, ["23514"]);
    });
    assert.deepEqual(await rows("select * from private.tasmi_slot_days where tasmi_date = $1", [bookingDate]), revision);
    assert.equal((await rows("select * from private.tasmi_slot_days where tasmi_date = '2040-04-01'")).length, 0);
    assert.equal((await rows("select count(*) as count from public.tasmi_records"))[0].count, count);
  });

  await test("slot guard retains inactive/anonymous/session RLS and does not grant direct access to its mutex", async () => {
    for (const [role, userId] of [["anon", null], ["authenticated", actors.inactive]]) {
      await asRole(role, userId, async () => {
        await rejectRecord({ tasmi_date: "2040-05-01", tasmi_time: "08:00" }, ["42501", "23514"]);
        await rejects("select * from private.tasmi_slot_days", [], ["42501"]);
      });
    }
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.system_settings set is_input_session_active = false where id = 1");
    });
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({ tasmi_date: "2040-05-01", tasmi_time: "08:00" }, ["42501"]);
      await rejects("select * from private.tasmi_slot_days", [], ["42501"]);
    });
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.tasmi_records set status = 'telah_tertasmi' where id = $1", [bookingId]);
      await query("update public.system_settings set is_input_session_active = true where id = 1");
    });
  });

  const monitoringDeleteMigration = await readFile(new URL("../supabase/migrations/20261030000100_phase_7_monitoring_delete.sql", import.meta.url), "utf8");
  await test("date-delete migration retains RLS and grants only an invoker RPC to authenticated accounts", async () => {
    const policies = await rows("select * from pg_policies where schemaname = 'public' order by tablename, policyname");
    const records = await rows("select * from public.tasmi_records order by id");
    await database.exec(monitoringDeleteMigration);
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), records);
    assert.deepEqual(await rows("select * from pg_policies where schemaname = 'public' order by tablename, policyname"), policies);
    const rpc = (await rows("select prosecdef, provolatile, proconfig from pg_proc where oid = 'public.delete_tasmi_records_for_date(date,text)'::regprocedure"))[0];
    assert.equal(rpc.prosecdef, false);
    assert.equal(rpc.provolatile, "v");
    assert.deepEqual(rpc.proconfig, ['search_path=""']);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal((await rows("select has_function_privilege($1, 'public.delete_tasmi_records_for_date(date,text)', 'execute') as allowed", [role]))[0].allowed, role === "authenticated");
    }
  });

  const deletionDate = "2050-01-01";
  const deletionOtherDate = "2050-01-02";
  const dateDeletionIds = [];
  let otherDateDeletionId;
  await asRole("authenticated", actors.admin, async () => {
    for (const [time, teacher] of [["08:00", actors.guruA], ["09:00", actors.guruB], ["10:00", actors.guruA]]) {
      dateDeletionIds.push((await insertRecord({ tasmi_date: deletionDate, tasmi_time: time, teacher_id: teacher })).id);
    }
    await query("update public.tasmi_records set status = 'telah_tertasmi' where id = $1", [dateDeletionIds[1]]);
    otherDateDeletionId = (await insertRecord({ tasmi_date: deletionOtherDate, tasmi_time: "08:00" })).id;
  });

  await test("date deletion denies Guru, inactive, unprofiled, anonymous and service identities without changing records", async () => {
    const before = await rows("select id from public.tasmi_records order by id");
    for (const [role, actor] of [["anon", null], ["authenticated", actors.guruA], ["authenticated", actors.guruB], ["authenticated", actors.inactive], ["authenticated", actors.unprofiled], ["service_role", actors.admin], ["authenticated", null]]) {
      await asRole(role, actor, async () => {
        await rejects("select public.delete_tasmi_records_for_date($1,$2)", [deletionDate, deletionDate], ["42501"]);
      });
    }
    await query("update public.users_profiles set is_active = false where id = $1", [actors.admin]);
    try {
      await asRole("authenticated", actors.admin, async () => {
        await rejects("select public.delete_tasmi_records_for_date($1,$2)", [deletionDate, deletionDate], ["42501"]);
      });
    } finally { await query("update public.users_profiles set is_active = true where id = $1", [actors.admin]); }
    assert.deepEqual(await rows("select id from public.tasmi_records order by id"), before);
  });

  await test("date deletion requires a finite supported date and exact typed confirmation", async () => {
    const before = await rows("select id from public.tasmi_records order by id");
    await asRole("authenticated", actors.admin, async () => {
      for (const [date, confirmation] of [[null, null], ["infinity", "infinity"], ["-infinity", "-infinity"], ["0999-12-31", "0999-12-31"], ["10000-01-01", "10000-01-01"],
        [deletionDate, null], [deletionDate, ""], [deletionDate, "HAPUS SEMUA"], [deletionDate, `${deletionDate} `], [deletionDate, deletionOtherDate]]) {
        await rejects("select public.delete_tasmi_records_for_date($1,$2)", [date, confirmation], ["22023"]);
      }
      for (const invalid of ["not-a-date", "2050-02-30"]) {
        await rejects("select public.delete_tasmi_records_for_date($1,$2)", [invalid, invalid], ["22007", "22008"]);
      }
    });
    assert.deepEqual(await rows("select id from public.tasmi_records order by id"), before);
  });

  await test("single-row delete obeys RLS and original revision, including verified data", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      assert.equal((await rows("delete from public.tasmi_records where id = $1 returning id", [dateDeletionIds[0]])).length, 0);
    });
    await asRole("authenticated", actors.guruB, async () => {
      assert.equal((await rows("delete from public.tasmi_records where id = $1 returning id", [dateDeletionIds[1]])).length, 0);
    });
    await asRole("authenticated", actors.admin, async () => {
      const temporary = await insertRecord({ tasmi_date: "2050-02-01", tasmi_time: "08:00" });
      await query("update public.tasmi_records set status = 'telah_tertasmi' where id = $1", [temporary.id]);
      // now() is constant within this transaction; use an explicitly older
      // revision to exercise the precision-sensitive stale-delete predicate.
      const stale = (await rows("select (updated_at - interval '1 microsecond')::text as revision from public.tasmi_records where id = $1", [temporary.id]))[0].revision;
      assert.equal((await rows("delete from public.tasmi_records where id = $1 and updated_at = $2::timestamptz returning id", [temporary.id, stale])).length, 0);
      const revision = (await rows("select updated_at::text as revision from public.tasmi_records where id = $1", [temporary.id]))[0].revision;
      assert.equal((await rows("delete from public.tasmi_records where id = $1 and updated_at = $2::timestamptz returning id", [temporary.id, revision])).length, 1);
    });
  });

  await test("confirmed date deletion removes all pending and verified owners on one date, returns actual count, and releases slots", async () => {
    const otherDates = await rows("select id from public.tasmi_records where tasmi_date <> $1 order by id", [deletionDate]);
    await asRole("authenticated", actors.admin, async () => {
      const result = await rows("select public.delete_tasmi_records_for_date($1,$2) as deleted", [deletionDate, deletionDate]);
      assert.equal(result[0].deleted, 3);
      assert.equal((await rows("select id from public.tasmi_records where tasmi_date = $1", [deletionDate])).length, 0);
      assert.equal((await rows("select id from public.tasmi_records where id = $1", [otherDateDeletionId])).length, 1);
      assert.equal((await rows("select public.delete_tasmi_records_for_date($1,$2) as deleted", [deletionDate, deletionDate]))[0].deleted, 0);
    });
    assert.deepEqual(await rows("select id from public.tasmi_records where tasmi_date <> $1 order by id", [deletionDate]), otherDates);
    await asRole("authenticated", actors.guruA, async () => {
      await insertRecord({ tasmi_date: deletionDate, tasmi_time: "08:00" });
    });
  });

  const swapResetMigration = await readFile(new URL("../supabase/migrations/20261030000200_phase_7_swap_and_reset.sql", import.meta.url), "utf8");
  await test("swap/reset migration preserves records and RLS while keeping its exact transaction allowlist private", async () => {
    const before = await rows("select * from public.tasmi_records order by id");
    const policies = await rows("select * from pg_policies order by schemaname,tablename,policyname");
    await database.exec(swapResetMigration);
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), before);
    assert.deepEqual(await rows("select * from pg_policies order by schemaname,tablename,policyname"), policies);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal((await rows("select has_table_privilege($1, 'private.tasmi_swap_context', 'SELECT,INSERT,UPDATE,DELETE') as allowed", [role]))[0].allowed, false);
      for (const signature of ['public.swap_tasmi_schedule(uuid,uuid,timestamptz,timestamptz)', 'public.truncate_tasmi_records(text)']) {
        assert.equal((await rows("select has_function_privilege($1,$2,'execute') as allowed", [role, signature]))[0].allowed, role === 'authenticated');
        const definition = (await rows("select prosecdef, provolatile, proconfig from pg_proc where oid = $1::regprocedure", [signature]))[0];
        assert.equal(definition.prosecdef, true);
        assert.equal(definition.provolatile, 'v');
        assert.deepEqual(definition.proconfig, ['search_path=""']);
      }
    }
  });

  let swapFirstId;
  let swapSecondId;
  await asRole("authenticated", actors.admin, async () => {
    swapFirstId = (await insertRecord({ student_name: "Swap A", tasmi_date: "2060-01-01", tasmi_time: "08:00", teacher_id: actors.guruA })).id;
    swapSecondId = (await insertRecord({ student_name: "Swap B", tasmi_date: "2060-01-01", tasmi_time: "10:00", teacher_id: actors.guruB })).id;
    await query("update public.tasmi_records set status = 'telah_tertasmi' where id = $1", [swapSecondId]);
  });
  const swapSql = "select public.swap_tasmi_schedule($1,$2,$3,$4) as changed";
  async function swapInput(firstId = swapFirstId, secondId = swapSecondId) {
    const first = (await rows("select updated_at::text as revision from public.tasmi_records where id = $1", [firstId]))[0];
    const second = (await rows("select updated_at::text as revision from public.tasmi_records where id = $1", [secondId]))[0];
    return [firstId, secondId, first.revision, second.revision];
  }
  function unchangedFields(record) {
    const result = { ...record };
    delete result.tasmi_date; delete result.tasmi_time; delete result.updated_at;
    return result;
  }

  await test("swap and truncate deny Guru, inactive Admin, anonymous, unprofiled and service identities", async () => {
    const parameters = await swapInput();
    const before = await rows("select * from public.tasmi_records order by id");
    for (const [role, actor] of [["anon", null], ["authenticated", actors.guruA], ["authenticated", actors.guruB], ["authenticated", actors.inactive], ["authenticated", actors.unprofiled], ["service_role", actors.admin], ["authenticated", null]]) {
      await asRole(role, actor, async () => {
        await rejects(swapSql, parameters, ["42501"]);
        await rejects("select public.truncate_tasmi_records('HAPUS SEMUA')", [], ["42501"]);
        await rejects("select * from private.tasmi_swap_context", [], ["42501"]);
      });
    }
    await query("update public.users_profiles set is_active = false where id = $1", [actors.admin]);
    try {
      await asRole("authenticated", actors.admin, async () => {
        await rejects(swapSql, parameters, ["42501"]);
        await rejects("select public.truncate_tasmi_records('HAPUS SEMUA')", [], ["42501"]);
      });
    } finally { await query("update public.users_profiles set is_active = true where id = $1", [actors.admin]); }
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), before);
  });

  await test("swap rejects same/missing/null identities and stale revisions without a partial update", async () => {
    const parameters = await swapInput();
    const before = await rows("select * from public.tasmi_records order by id");
    await asRole("authenticated", actors.admin, async () => {
      for (const input of [
        [null, parameters[1], parameters[2], parameters[3]],
        [parameters[0], parameters[0], parameters[2], parameters[2]],
        [parameters[0], "90000000-0000-4000-8000-000000000099", parameters[2], parameters[3]],
        [parameters[0], parameters[1], null, parameters[3]],
      ]) await rejects(swapSql, input, ["22023"]);
      await rejects(swapSql, [parameters[0], parameters[1], "2000-01-01T00:00:00Z", parameters[3]], ["40001"]);
    });
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), before);
    assert.equal((await rows("select * from private.tasmi_swap_context")).length, 0);
  });

  await test("same-date swap atomically exchanges both times and retains student, scores, teachers and verification audit", async () => {
    const parameters = await swapInput();
    const before = await rows("select * from public.tasmi_records where id = any($1::uuid[]) order by id", [[swapFirstId, swapSecondId]]);
    await asRole("authenticated", actors.admin, async () => {
      assert.equal((await rows(swapSql, parameters))[0].changed, 2);
    });
    const after = await rows("select * from public.tasmi_records where id = any($1::uuid[]) order by id", [[swapFirstId, swapSecondId]]);
    assert.deepEqual(after.map(unchangedFields), before.map(unchangedFields));
    for (const current of after) {
      const other = before.find(record => record.id !== current.id);
      assert.deepEqual(current.tasmi_date, other.tasmi_date);
      assert.equal(current.tasmi_time, other.tasmi_time);
    }
    assert.equal((await rows("select * from private.tasmi_swap_context")).length, 0);
  });

  await test("cross-date swap exchanges the full date/time pair while a closed input session does not block Admin", async () => {
    let thirdId;
    await asRole("authenticated", actors.admin, async () => {
      thirdId = (await insertRecord({ student_name: "Swap C", tasmi_date: "2060-01-02", tasmi_time: "13:20" })).id;
      await query("update public.system_settings set is_input_session_active = false where id = 1");
    });
    const parameters = await swapInput(swapFirstId, thirdId);
    const first = (await rows("select * from public.tasmi_records where id=$1", [swapFirstId]))[0];
    const third = (await rows("select * from public.tasmi_records where id=$1", [thirdId]))[0];
    try {
      await asRole("authenticated", actors.admin, async () => { assert.equal((await rows(swapSql, parameters))[0].changed, 2); });
    } finally { await query("update public.system_settings set is_input_session_active = true where id = 1"); }
    const afterFirst = (await rows("select * from public.tasmi_records where id=$1", [swapFirstId]))[0];
    const afterThird = (await rows("select * from public.tasmi_records where id=$1", [thirdId]))[0];
    assert.deepEqual(afterFirst.tasmi_date, third.tasmi_date); assert.equal(afterFirst.tasmi_time, third.tasmi_time);
    assert.deepEqual(afterThird.tasmi_date, first.tasmi_date); assert.equal(afterThird.tasmi_time, first.tasmi_time);
    assert.deepEqual(unchangedFields(afterFirst), unchangedFields(first));
    assert.deepEqual(unchangedFields(afterThird), unchangedFields(third));
    assert.equal((await rows("select * from private.tasmi_swap_context")).length, 0);
  });

  await test("swap preserves a non-five-minute historical slot exactly without relaxing ordinary writes", async () => {
    const legacy = (await rows("select * from public.tasmi_records where tasmi_date='2028-02-29' and tasmi_time='23:59'"))[0];
    let targetId;
    await asRole("authenticated", actors.admin, async () => { targetId = (await insertRecord({ tasmi_date: "2060-02-01", tasmi_time: "08:00" })).id; });
    const parameters = await swapInput(legacy.id, targetId);
    await asRole("authenticated", actors.admin, async () => { assert.equal((await rows(swapSql, parameters))[0].changed, 2); });
    assert.equal((await rows("select tasmi_time from public.tasmi_records where id=$1", [targetId]))[0].tasmi_time, '23:59:00');
    assert.equal((await rows("select tasmi_date::text as tasmi_date from public.tasmi_records where id=$1", [targetId]))[0].tasmi_date, '2028-02-29');
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({ tasmi_date: "2060-03-01", tasmi_time: "08:01" }, ["23514"]);
    });
  });

  await test("legacy pair/third-party overlaps roll back the entire swap, its revision locks and temporary allowlist", async () => {
    const before = await rows("select * from public.tasmi_records order by id");
    const mutexes = await rows("select * from private.tasmi_slot_days order by tasmi_date");
    for (const pair of [[scheduleIds[1], scheduleIds[2]], [scheduleIds[1], swapFirstId]]) {
      const parameters = await swapInput(...pair);
      await asRole("authenticated", actors.admin, async () => { await rejects(swapSql, parameters, ["23P01"]); });
      assert.deepEqual(await rows("select * from public.tasmi_records order by id"), before);
      assert.deepEqual(await rows("select * from private.tasmi_slot_days order by tasmi_date"), mutexes);
      assert.equal((await rows("select * from private.tasmi_swap_context")).length, 0);
    }
  });

  await test("caller-set session flags and direct table access cannot bypass the slot guard", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await rejects("insert into private.tasmi_swap_context values (txid_current(),auth.uid(),$1,current_date,'08:00',current_date,'08:00')", [swapFirstId], ["42501"]);
      await query("select set_config('app.tasmi_swap','true',true)");
      await query("select set_config('tasmi.swap','true',true)");
      await rejectRecord({ tasmi_date: "2030-01-02", tasmi_time: "09:20" }, ["23P01"]);
      await rejects("truncate table only public.tasmi_records", [], ["42501"]);
    });
    assert.equal((await rows("select * from private.tasmi_swap_context")).length, 0);
  });

  await test("truncate rejects missing, trimmed, lowercase and wrong confirmation without deleting anything", async () => {
    const before = await rows("select * from public.tasmi_records order by id");
    await asRole("authenticated", actors.admin, async () => {
      for (const confirmation of [null, "", "hapus semua", "HAPUS SEMUA ", " HAPUS SEMUA", "HAPUS", "2030-01-01"]) {
        await rejects("select public.truncate_tasmi_records($1)", [confirmation], ["22023"]);
      }
    });
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), before);
  });

  await test("reset rejects an old-snapshot isolation level instead of returning a potentially stale row count", async () => {
    const before = await rows("select * from public.tasmi_records order by id");
    for (const isolation of ["repeatable read", "serializable"]) {
      await database.exec(`begin isolation level ${isolation}`);
      try {
        await database.exec("set local role authenticated");
        await query("select set_config('request.jwt.claim.sub', $1, true)", [actors.admin]);
        await query("select set_config('request.jwt.claim.role', 'authenticated', true)");
        await rejects("select public.truncate_tasmi_records('HAPUS SEMUA')", [], ["40001"]);
        await database.exec("commit");
      } catch (error) { await database.exec("rollback"); throw error; }
    }
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), before);
  });

  await test("confirmed reset truncates only Tasmi records, returns count and retains master/Auth/Storage data and reusable slots", async () => {
    const snapshots = new Map();
    for (const table of ['public.users_profiles', 'public.classes', 'public.system_settings', 'auth.users', 'storage.objects', 'storage.buckets', 'private.tasmi_slot_days']) {
      snapshots.set(table, await rows(`select * from ${table} order by 1`));
    }
    const count = (await rows("select count(*)::integer as count from public.tasmi_records"))[0].count;
    assert.ok(count > 0);
    await asRole("authenticated", actors.admin, async () => {
      assert.equal((await rows("select public.truncate_tasmi_records('HAPUS SEMUA') as deleted"))[0].deleted, count);
      assert.equal((await rows("select * from public.tasmi_records")).length, 0);
      assert.equal((await rows("select public.truncate_tasmi_records('HAPUS SEMUA') as deleted"))[0].deleted, 0);
    });
    for (const [table, snapshot] of snapshots) assert.deepEqual(await rows(`select * from ${table} order by 1`), snapshot);
    assert.equal((await rows("select * from private.tasmi_swap_context")).length, 0);
    await asRole("authenticated", actors.guruA, async () => { await insertRecord({ tasmi_date: "2060-01-01", tasmi_time: "08:00" }); });
    assert.equal((await rows("select * from public.tasmi_records")).length, 1);
  });

  const fatherNameMigration = await readFile(new URL("../supabase/migrations/20261030000300_phase_8_father_name.sql", import.meta.url), "utf8");
  await test("father-name migration leaves existing data, RLS policies and slot protection intact", async () => {
    const before = await rows("select * from public.tasmi_records order by id");
    const policies = await rows("select * from pg_policies order by schemaname, tablename, policyname");
    await database.exec(fatherNameMigration);
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), before.map(record => ({ ...record, father_name: null })));
    assert.deepEqual(await rows("select * from pg_policies order by schemaname, tablename, policyname"), policies);
    assert.deepEqual(await rows("select data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='tasmi_records' and column_name='father_name'"), [
      { data_type: "text", is_nullable: "YES", column_default: null },
    ]);
    await asRole("authenticated", actors.guruA, async () => {
      await rejectRecord({ tasmi_date: "2060-01-01", tasmi_time: "08:05", father_name: "Ahmad" }, ["23P01"]);
      await rejectRecord({ tasmi_date: "2070-01-01", tasmi_time: "08:01", father_name: "Ahmad" }, ["23514"]);
    });
  });

  let fatherFirstId;
  let fatherSecondId;
  await test("father-name inserts normalize padded names and blank/null/omitted values with a 150-character limit", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      fatherFirstId = (await insertRecord({ tasmi_date: "2070-01-01", tasmi_time: "08:00", father_name: "\t Ahmad \r\n" })).id;
      assert.equal((await rows("select father_name from public.tasmi_records where id=$1", [fatherFirstId]))[0].father_name, "Ahmad");
      for (const [index, father_name] of ["", " \t\r\n", null, undefined].entries()) {
        const overrides = { tasmi_date: "2070-01-02", tasmi_time: `${String(8 + index).padStart(2, '0')}:00` };
        if (father_name !== undefined) overrides.father_name = father_name;
        assert.equal((await insertRecord(overrides)).father_name, null);
      }
      assert.equal((await insertRecord({ tasmi_date: "2070-01-03", tasmi_time: "08:00", father_name: ` ${"a".repeat(150)} ` })).father_name, "a".repeat(150));
      await rejectRecord({ tasmi_date: "2070-01-03", tasmi_time: "09:00", father_name: "a".repeat(151) }, ["23514"]);
    });
    await asRole("authenticated", actors.guruB, async () => {
      fatherSecondId = (await insertRecord({ tasmi_date: "2070-01-01", tasmi_time: "09:00", teacher_id: actors.guruB, father_name: "  Budi  " })).id;
    });
  });

  await test("father-name changes retain Guru ownership and verification rules while Admin can read and correct all rows", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      assert.equal((await rows("update public.tasmi_records set father_name='  Ahmad Baru  ' where id=$1 returning father_name", [fatherFirstId]))[0].father_name, "Ahmad Baru");
      assert.equal((await rows("select father_name from public.tasmi_records where id=$1", [fatherSecondId])).length, 0);
      assert.equal((await rows("update public.tasmi_records set father_name='Illegal' where id=$1 returning id", [fatherSecondId])).length, 0);
      await rejects("update public.tasmi_records set father_name=$1 where id=$2", ["a".repeat(151), fatherFirstId], ["23514"]);
    });
    await asRole("authenticated", actors.admin, async () => {
      const records = await rows("select id, father_name from public.tasmi_records where id=any($1::uuid[])", [[fatherFirstId, fatherSecondId]]);
      assert.equal(records.find(record => record.id === fatherFirstId).father_name, "Ahmad Baru");
      assert.equal(records.find(record => record.id === fatherSecondId).father_name, "Budi");
      assert.equal((await rows("update public.tasmi_records set father_name='  Budi Koreksi  ', status='telah_tertasmi' where id=$1 returning father_name", [fatherSecondId]))[0].father_name, "Budi Koreksi");
    });
    await asRole("authenticated", actors.guruB, async () => {
      assert.equal((await rows("update public.tasmi_records set father_name='Illegal' where id=$1 returning id", [fatherSecondId])).length, 0);
    });
  });

  await test("global schedule exposes exactly eight fields including optional father names across owners and no scores/account fields", async () => {
    for (const actor of [actors.guruA, actors.guruB]) {
      await asRole("authenticated", actor, async () => {
        const schedule = await rows("select * from public.get_global_tasmi_schedule('2070-01-01')");
        assert.deepEqual(schedule.map(record => record.id), [fatherFirstId, fatherSecondId]);
        assert.deepEqual(Object.keys(schedule[0]), ["id", "tasmi_date", "tasmi_time", "student_name", "class_name", "class_color", "teacher_name", "father_name"]);
        assert.deepEqual(schedule.map(record => record.father_name), ["Ahmad Baru", "Budi Koreksi"]);
        assert.ok((await rows("select * from public.get_global_tasmi_schedule('2070-01-02')")).every(record => record.father_name === null));
        for (const field of ["score_fashohah", "score_tajwid", "status", "teacher_id", "username"]) {
          await rejects(`select ${field} from public.get_global_tasmi_schedule('2070-01-01')`, [], ["42703"]);
        }
        await rejects("select * from public.get_global_tasmi_schedule(null)", [], ["22023"]);
      });
    }
    for (const [role, actor] of [["anon", null], ["authenticated", actors.admin], ["authenticated", actors.inactive], ["authenticated", actors.unprofiled], ["authenticated", null], ["service_role", actors.guruA]]) {
      await asRole(role, actor, async () => {
        await rejects("select * from public.get_global_tasmi_schedule('2070-01-01')", [], ["42501"]);
      });
    }
  });

  await test("recreated global schedule preserves historical teachers/classes and remains available with closed input", async () => {
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.system_settings set is_input_session_active=false where id=1");
      await query("update public.users_profiles set is_active=false where id=$1", [actors.guruB]);
      await query("update public.classes set is_active=false where id=$1", [classId]);
    });
    try {
      await asRole("authenticated", actors.guruA, async () => {
        const schedule = await rows("select * from public.get_global_tasmi_schedule('2070-01-01')");
        assert.deepEqual(schedule.map(record => record.id), [fatherFirstId, fatherSecondId]);
        assert.equal(schedule[1].father_name, "Budi Koreksi");
      });
      await asRole("authenticated", actors.guruB, async () => {
        await rejects("select * from public.get_global_tasmi_schedule('2070-01-01')", [], ["42501"]);
      });
    } finally {
      await asRole("authenticated", actors.admin, async () => {
        await query("update public.system_settings set is_input_session_active=true where id=1");
        await query("update public.users_profiles set is_active=true where id=$1", [actors.guruB]);
        await query("update public.classes set is_active=true where id=$1", [classId]);
      });
    }
  });

  await test("schedule swaps keep each father's name attached to the original student and preserve verification audit", async () => {
    const parameters = await swapInput(fatherFirstId, fatherSecondId);
    const before = await rows("select * from public.tasmi_records where id=any($1::uuid[]) order by id", [[fatherFirstId, fatherSecondId]]);
    await asRole("authenticated", actors.admin, async () => {
      assert.equal((await rows(swapSql, parameters))[0].changed, 2);
    });
    const after = await rows("select * from public.tasmi_records where id=any($1::uuid[]) order by id", [[fatherFirstId, fatherSecondId]]);
    assert.deepEqual(after.map(unchangedFields), before.map(unchangedFields));
    for (const current of after) {
      const other = before.find(record => record.id !== current.id);
      assert.deepEqual(current.tasmi_date, other.tasmi_date);
      assert.equal(current.tasmi_time, other.tasmi_time);
    }
    assert.equal((await rows("select * from private.tasmi_swap_context")).length, 0);
  });

  await test("clearing an existing father name stores null without changing the student's name", async () => {
    await asRole("authenticated", actors.guruA, async () => {
      const original = (await rows("select student_name from public.tasmi_records where id=$1", [fatherFirstId]))[0].student_name;
      const cleared = (await rows("update public.tasmi_records set father_name=' \t\r\n' where id=$1 returning student_name, father_name", [fatherFirstId]))[0];
      assert.deepEqual(cleared, { student_name: original, father_name: null });
    });
  });

  const certificateNumberMigration = await readFile(new URL("../supabase/migrations/20261030000400_phase_8_certificate_numbering.sql", import.meta.url), "utf8");
  const issueNumberSignature = "public.issue_tasmi_certificate_number(uuid,timestamptz,timestamptz,text,text)";
  const issueNumberSql = "select * from public.issue_tasmi_certificate_number($1,$2,$3,$4,$5)";
  const ledgerSql = "select record_id,sequence_number::text,first_issued_at::text from private.tasmi_certificate_numbers order by sequence_number";
  const sequenceSql = "select last_value::text,is_called from private.tasmi_certificate_number_seq";
  async function issueNumberInput(id) {
    const data = (await rows(`select record.updated_at::text as record_revision,
      settings.updated_at::text as settings_revision, school_class.name, school_class.color_code
      from public.tasmi_records as record join public.classes as school_class on school_class.id=record.class_id
      cross join public.system_settings as settings where record.id=$1 and settings.id=1`, [id]))[0];
    return [id, data.record_revision, data.settings_revision, data.name, data.color_code];
  }

  await test("certificate numbering migration converts legacy wrapped prefix and installs a protected permanent ledger", async () => {
    await query("update public.system_settings set certificate_number_prefix='(1)/STT/421.2-SDIT FILA/(VI/2026)' where id=1");
    const records = await rows("select * from public.tasmi_records order by id");
    const policies = await rows("select * from pg_policies order by schemaname,tablename,policyname");
    const original = (await rows("select * from public.system_settings where id=1"))[0];
    await database.exec(certificateNumberMigration);
    const changed = (await rows("select * from public.system_settings where id=1"))[0];
    assert.equal(changed.certificate_number_prefix, "/STT/421.2-SDIT FILA/");
    for (const key of Object.keys(original).filter(key => !["certificate_number_prefix", "updated_at"].includes(key))) assert.deepEqual(changed[key], original[key]);
    assert.deepEqual(await rows("select * from public.tasmi_records order by id"), records);
    assert.deepEqual(await rows("select * from pg_policies order by schemaname,tablename,policyname"), policies);
    assert.equal((await rows("select relrowsecurity from pg_class where oid='private.tasmi_certificate_numbers'::regclass"))[0].relrowsecurity, true);
    assert.deepEqual(await rows("select conname from pg_constraint where conrelid='private.tasmi_certificate_numbers'::regclass and contype='f'"), []);
    assert.equal((await rows("select seqcycle from pg_sequence where seqrelid='private.tasmi_certificate_number_seq'::regclass"))[0].seqcycle, false);
    assert.equal((await rows("select column_default from information_schema.columns where table_schema='public' and table_name='system_settings' and column_name='certificate_number_prefix'"))[0].column_default, "'/STT/421.2-SDIT FIL/'::text");
    const definition = (await rows("select prosecdef, provolatile,proconfig from pg_proc where oid=$1::regprocedure", [issueNumberSignature]))[0];
    assert.deepEqual(definition, { prosecdef: true, provolatile: "v", proconfig: ['search_path=""'] });
    assert.deepEqual(await rows(ledgerSql), []);
  });

  await test("certificate middle accepts static codes and rejects full wrappers, missing separators and empty/control values", async () => {
    await asRole("authenticated", actors.admin, async () => {
      for (const prefix of ["/STT/421.2-SDIT FILA/", "/197-STT/2026/", `/${"X".repeat(98)}/`]) {
        assert.equal((await rows("update public.system_settings set certificate_number_prefix=$1 where id=1 returning certificate_number_prefix", [prefix]))[0].certificate_number_prefix, prefix);
      }
      for (const prefix of ["", "/", "//", "///", "/ /", "/\u00a0/", "/\u3000/", "/\ufeff/", "STT/", "/STT", "(1)/STT/(X/2026)", "/S(T)T/", "/STT\n/", "/STT\t/", `/${"X".repeat(99)}/`]) {
        await rejects("update public.system_settings set certificate_number_prefix=$1 where id=1", [prefix], ["23514"]);
      }
      await query("update public.system_settings set certificate_number_prefix='/STT/421.2-SDIT FILA/' where id=1");
    });
  });

  let numberedFirstId;
  let numberedSecondId;
  let numberedPendingId;
  await asRole("authenticated", actors.admin, async () => {
    numberedFirstId = (await insertRecord({ tasmi_date: "2080-01-01", tasmi_time: "08:00", status: "telah_tertasmi" })).id;
    numberedSecondId = (await insertRecord({ tasmi_date: "2080-01-01", tasmi_time: "09:00", status: "telah_tertasmi" })).id;
    numberedPendingId = (await insertRecord({ tasmi_date: "2080-01-01", tasmi_time: "10:00" })).id;
  });

  await test("number issuance denies Guru, inactive/missing Admin, anonymous and service identities without allocating", async () => {
    const input = await issueNumberInput(numberedFirstId);
    const sequenceBefore = await rows(sequenceSql);
    for (const [role, actor] of [["anon", null], ["authenticated", actors.guruA], ["authenticated", actors.inactive], ["authenticated", actors.unprofiled], ["authenticated", null], ["service_role", actors.admin]]) {
      await asRole(role, actor, async () => { await rejects(issueNumberSql, input, ["42501"]); });
    }
    await query("update public.users_profiles set is_active=false where id=$1", [actors.admin]);
    try { await asRole("authenticated", actors.admin, async () => { await rejects(issueNumberSql, input, ["42501"]); }); }
    finally { await query("update public.users_profiles set is_active=true where id=$1", [actors.admin]); }
    await asRole("authenticated", actors.guruA, async () => {
      await query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: actors.guruA, role: "authenticated", user_metadata: { role: "admin", is_active: true } })]);
      await rejects(issueNumberSql, input, ["42501"]);
    });
    assert.deepEqual(await rows(ledgerSql), []);
    assert.deepEqual(await rows(sequenceSql), sequenceBefore);
  });

  await test("number issuance rejects pending/deleted identities, missing arguments and changed preview revisions before allocation", async () => {
    const input = await issueNumberInput(numberedFirstId);
    const sequenceBefore = await rows(sequenceSql);
    await asRole("authenticated", actors.admin, async () => {
      for (let index = 0; index < input.length; index += 1) {
        const missing = [...input]; missing[index] = null;
        await rejects(issueNumberSql, missing, ["22023"]);
      }
      const deleted = [...input]; deleted[0] = "90000000-0000-4000-8000-999999999999";
      await rejects(issueNumberSql, deleted, ["22023"]);
      await rejects(issueNumberSql, await issueNumberInput(numberedPendingId), ["22023"]);
      for (const [index, stale] of [[1, "2000-01-01T00:00:00Z"], [2, "2000-01-01T00:00:00Z"], [3, "Wrong class"], [4, "#ffffff"]]) {
        const changed = [...input]; changed[index] = stale;
        await rejects(issueNumberSql, changed, ["40001"]);
      }
    });
    assert.deepEqual(await rows(ledgerSql), []);
    assert.deepEqual(await rows(sequenceSql), sequenceBefore);
  });

  let firstNumber;
  let secondNumber;
  await test("verified certificates receive unique sequence strings, same-record reprints reuse number and do not mutate record/audit", async () => {
    const before = await rows("select * from public.tasmi_records where id=any($1::uuid[]) order by id", [[numberedFirstId, numberedSecondId]]);
    await asRole("authenticated", actors.admin, async () => {
      const first = (await rows(issueNumberSql, await issueNumberInput(numberedFirstId)))[0];
      firstNumber = first.sequence_number;
      assert.match(firstNumber, /^[1-9]\d*$/);
      assert.equal(first.certificate_number_prefix, "/STT/421.2-SDIT FILA/");
      assert.equal(Object.keys(first).length, 3);
      assert.ok(Number.isFinite(new Date(first.issued_at).valueOf()));
      const second = (await rows(issueNumberSql, await issueNumberInput(numberedSecondId)))[0];
      secondNumber = second.sequence_number;
      assert.ok(BigInt(secondNumber) > BigInt(firstNumber));
      const again = (await rows(issueNumberSql, await issueNumberInput(numberedFirstId)))[0];
      assert.equal(again.sequence_number, firstNumber);
      assert.ok(new Date(again.issued_at) >= new Date(first.issued_at));
    });
    assert.deepEqual(await rows("select * from public.tasmi_records where id=any($1::uuid[]) order by id", [[numberedFirstId, numberedSecondId]]), before);
    assert.equal((await rows(ledgerSql)).length, 2);
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.system_settings set certificate_number_prefix='/KODE-BARU/' where id=1");
      const reprint = (await rows(issueNumberSql, await issueNumberInput(numberedFirstId)))[0];
      assert.equal(reprint.sequence_number, firstNumber);
      assert.equal(reprint.certificate_number_prefix, "/KODE-BARU/");
    });
  });

  await test("API roles cannot read/forge/delete/truncate ledger or advance/reset its sequence", async () => {
    const before = await rows(ledgerSql);
    const sequenceBefore = await rows(sequenceSql);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal((await rows("select has_function_privilege($1,$2,'execute') as allowed", [role, issueNumberSignature]))[0].allowed, role === "authenticated");
      assert.equal((await rows("select has_table_privilege($1,'private.tasmi_certificate_numbers','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as allowed", [role]))[0].allowed, false);
      assert.equal((await rows("select has_sequence_privilege($1,'private.tasmi_certificate_number_seq','USAGE,SELECT,UPDATE') as allowed", [role]))[0].allowed, false);
      await asRole(role, role === "anon" ? null : actors.admin, async () => {
        for (const [sql, input] of [["select * from private.tasmi_certificate_numbers", []], ["insert into private.tasmi_certificate_numbers(record_id) values ($1)", [numberedPendingId]], ["update private.tasmi_certificate_numbers set sequence_number=999", []], ["delete from private.tasmi_certificate_numbers", []], ["truncate private.tasmi_certificate_numbers", []], ["select nextval('private.tasmi_certificate_number_seq')", []], ["select setval('private.tasmi_certificate_number_seq',1,false)", []]]) {
          await rejects(sql, input, ["42501"]);
        }
      });
    }
    assert.deepEqual(await rows(ledgerSql), before);
    assert.deepEqual(await rows(sequenceSql), sequenceBefore);
  });

  await test("failed issuance transaction rolls ledger write back and later certificates never reuse its sequence gap", async () => {
    let rolledBackNumber;
    const before = await rows(ledgerSql);
    await assert.rejects(asRole("authenticated", actors.admin, async () => {
      await query("update public.tasmi_records set status='telah_tertasmi' where id=$1", [numberedPendingId]);
      rolledBackNumber = (await rows(issueNumberSql, await issueNumberInput(numberedPendingId)))[0].sequence_number;
      await query("select 1/0");
    }), error => error.code === "22012");
    assert.deepEqual(await rows(ledgerSql), before);
    assert.equal((await rows("select status from public.tasmi_records where id=$1", [numberedPendingId]))[0].status, "pending");
    await asRole("authenticated", actors.admin, async () => {
      await query("update public.tasmi_records set status='telah_tertasmi' where id=$1", [numberedPendingId]);
      const issued = (await rows(issueNumberSql, await issueNumberInput(numberedPendingId)))[0];
      assert.ok(BigInt(issued.sequence_number) > BigInt(rolledBackNumber));
    });
  });

  await test("single/date deletion and total reset preserve issued ledger and do not restart or reuse numbers", async () => {
    const before = await rows(ledgerSql);
    await asRole("authenticated", actors.admin, async () => {
      await query("delete from public.tasmi_records where id=$1", [numberedFirstId]);
      const input = await issueNumberInput(numberedSecondId);
      const deleted = [...input]; deleted[0] = numberedFirstId;
      await rejects(issueNumberSql, deleted, ["22023"]);
      assert.equal((await rows("select public.delete_tasmi_records_for_date('2080-01-01','2080-01-01') as deleted"))[0].deleted, 2);
      await query("select public.truncate_tasmi_records('HAPUS SEMUA')");
    });
    assert.deepEqual(await rows(ledgerSql), before);
    assert.equal((await rows("select count(*)::int as count from public.tasmi_records"))[0].count, 0);
    await asRole("authenticated", actors.admin, async () => {
      const next = await insertRecord({ tasmi_date: "2080-01-01", tasmi_time: "08:00", status: "telah_tertasmi" });
      const issued = (await rows(issueNumberSql, await issueNumberInput(next.id)))[0];
      assert.ok(BigInt(issued.sequence_number) > BigInt(before.at(-1).sequence_number));
    });
  });

  const counterMigration = await readFile(new URL('../supabase/migrations/20261031000100_phase_8_certificate_counter_reset.sql', import.meta.url),'utf8');
  const counterState = async () => (await rows('select current_certificate_sequence as n,certificate_sequence_epoch::text as epoch,updated_at::text as revision from public.system_settings where id=1'))[0];
  const prepSql = 'select * from public.prepare_tasmi_certificate_number($1,$2,$3,$4,$5)';
  const commitSql = 'select public.commit_tasmi_certificate_print($1,$2,$3,$4,$5,$6,$7,$8) as n';
  const resetSql = 'select public.reset_tasmi_certificate_sequence($1,$2,$3) as n';
  let printId = (await rows('select id from public.tasmi_records limit 1'))[0].id;
  const operationA = 'a0000000-0000-4000-8000-000000000001';
  const operationB = 'a0000000-0000-4000-8000-000000000002';
  await test('counter migration continues known issued sequence and disables old per-record issuance', async () => {
    const max = Number((await rows('select max(sequence_number)::text as n from private.tasmi_certificate_numbers'))[0].n);
    await database.exec(counterMigration);
    assert.equal((await counterState()).n,max);
    assert.equal((await rows("select to_regprocedure('public.issue_tasmi_certificate_number(uuid,timestamptz,timestamptz,text,text)') as old"))[0].old,null);
    assert.equal((await rows("select column_default from information_schema.columns where table_name='system_settings' and column_name='current_certificate_sequence'"))[0].column_default,'0');
  });
  await test('counter and epoch cannot be directly updated even by API Admin/service roles; static settings still save', async () => {
    for (const role of ['authenticated','service_role']) await asRole(role,actors.admin,async()=>{
      await rejects('update public.system_settings set current_certificate_sequence=0 where id=1',[],['42501']);
      await rejects('update public.system_settings set certificate_sequence_epoch=gen_random_uuid() where id=1',[],['42501']);
      await query("update public.system_settings set certificate_number_prefix='/STT/' where id=1");
    });
  });
  let candidate; let originalInput; let firstPrint;
  await test('preparing or abandoning a rendered candidate never increments the global counter', async () => {
    const before = await counterState(); originalInput = await issueNumberInput(printId);
    await asRole('authenticated',actors.admin,async()=>{
      candidate=(await rows(prepSql,originalInput))[0];
      assert.equal(candidate.sequence_number,String(before.n+1)); assert.equal(candidate.sequence_epoch,before.epoch);
      assert.equal((await rows(prepSql,originalInput))[0].sequence_number,candidate.sequence_number);
    });
    assert.deepEqual(await counterState(),before);
    firstPrint=[operationA,before.n,before.epoch,...originalInput];
  });
  await test('successful confirmation increments once, retries are idempotent, concurrent old candidates are rejected', async()=>{
    const before=await counterState();
    await asRole('authenticated',actors.admin,async()=>{
      assert.equal((await rows(commitSql,firstPrint))[0].n,before.n+1);
      assert.equal((await rows(commitSql,firstPrint))[0].n,before.n+1);
      const collision=[operationB,...firstPrint.slice(1)]; await rejects(commitSql,collision,['40001']);
      const forged=[...firstPrint]; forged[1]+=1; await rejects(commitSql,forged,['22023']);
    });
    assert.equal((await counterState()).n,before.n+1);
    assert.equal((await counterState()).revision,before.revision);
    assert.equal((await rows('select count(*)::int as n from private.certificate_print_receipts'))[0].n,1);
  });
  await test('new successful PDF including same student advances to next global number',async()=>{
    const before=await counterState();
    await asRole('authenticated',actors.admin,async()=>{
      assert.equal((await rows(commitSql,[operationB,before.n,before.epoch,...await issueNumberInput(printId)]))[0].n,before.n+1);
    });
  });
  await test('reset requires exact confirmation and current snapshot, changes epoch and invalidates pending candidates',async()=>{
    const before=await counterState();
    await asRole('authenticated',actors.admin,async()=>{
      await rejects(resetSql,[before.n,before.epoch,'reset nomor'],['22023']);
      await rejects(resetSql,[before.n-1,before.epoch,'RESET NOMOR'],['40001']);
      assert.equal((await rows(resetSql,[before.n,before.epoch,'RESET NOMOR']))[0].n,0);
      await rejects(commitSql,firstPrint,['40001']);
      await rejects(resetSql,[before.n,before.epoch,'RESET NOMOR'],['40001']);
    });
    const after=await counterState(); assert.equal(after.n,0); assert.notEqual(after.epoch,before.epoch); assert.equal(after.revision,before.revision);
    await asRole('authenticated',actors.admin,async()=>{ assert.equal((await rows(prepSql,await issueNumberInput(printId)))[0].sequence_number,'1'); });
  });
  await test('counter RPCs deny nonadmins/inactive/anonymous and private receipts cannot be forged',async()=>{
    const state=await counterState(); const args=await issueNumberInput(printId);
    for (const [role,actor] of [['anon',null],['authenticated',actors.guruA],['authenticated',actors.inactive],['authenticated',actors.unprofiled],['service_role',actors.admin]]) {
      await asRole(role,actor,async()=>{
        await rejects(prepSql,args,['42501']);
        await rejects(commitSql,[operationA,state.n,state.epoch,...args],['42501']);
        await rejects(resetSql,[state.n,state.epoch,'RESET NOMOR'],['42501']);
        await rejects('select * from private.certificate_print_receipts',[],['42501']);
        await rejects('delete from private.certificate_print_receipts',[],['42501']);
      });
    }
    assert.deepEqual(await counterState(),state);
  });
  await test('changed settings/record snapshot rejects confirmation without increment',async()=>{
    const state=await counterState(); const args=await issueNumberInput(printId);
    await asRole('authenticated',actors.admin,async()=>{
      await query("update public.system_settings set school_tagline='New revision' where id=1");
      await rejects(commitSql,['a0000000-0000-4000-8000-000000000003',state.n,state.epoch,...args],['40001']);
    });
    assert.equal((await counterState()).n,state.n);
  });
  await test('rollback restores both counter and receipt; integer exhaustion fails safely',async()=>{
    const state=await counterState(); const args=await issueNumberInput(printId);
    await assert.rejects(asRole('authenticated',actors.admin,async()=>{
      await rows(commitSql,['a0000000-0000-4000-8000-000000000003',state.n,state.epoch,...args]); await query('select 1/0');
    }), e=>e.code==='22012');
    assert.deepEqual(await counterState(),state);
    await query('update public.system_settings set current_certificate_sequence=2147483647 where id=1');
    await asRole('authenticated',actors.admin,async()=>{ await rejects(prepSql,await issueNumberInput(printId),['22003']); });
    const max=await counterState();
    await asRole('authenticated',actors.admin,async()=>{ await rows(resetSql,[max.n,max.epoch,'RESET NOMOR']); });
  });
  // Admin name correction uses the existing invoker/RLS UPDATE path, not a
  // privileged RPC. Exercise the real policies and triggers after all migrations.
  const nameRecords = [];
  const readNameRecord = async (id) => (await rows('select *,updated_at::text as revision from public.tasmi_records where id=$1', [id]))[0];
  const withoutNameChanges = (record) => Object.fromEntries(Object.entries(record).filter(([key]) => !['student_name','father_name','updated_at','revision'].includes(key)));
  const updateNameSql = 'update public.tasmi_records set student_name=$1,father_name=$2 where id=$3 and updated_at=$4 returning id';
  await test('Admin corrects names in pending and verified records with a closed input session, preserving schedule, scores and verification audit', async () => {
    await asRole('authenticated', actors.admin, async () => {
      await query('update public.system_settings set is_input_session_active=false where id=1');
      for (const [index,status] of ['pending','telah_tertasmi'].entries()) {
        nameRecords.push(await insertRecord({ student_name:'Siswa Salah Tulis',father_name:'Nama Ayah Lama',status,tasmi_date:'2090-01-01',tasmi_time:index ? '10:00':'08:00' }));
      }
    });
    for (const record of nameRecords) {
      const before = await readNameRecord(record.id);
      await asRole('authenticated', actors.admin, async () => {
        assert.deepEqual(await rows(updateNameSql, ['Siswa Diperbaiki','Nama Ayah Benar',record.id,before.revision]), [{id:record.id}]);
      });
      const after = await readNameRecord(record.id);
      assert.equal(after.student_name,'Siswa Diperbaiki'); assert.equal(after.father_name,'Nama Ayah Benar');
      assert.deepEqual(withoutNameChanges(after),withoutNameChanges(before));
      assert.notEqual(after.revision,before.revision);
    }
  });
  await test('Admin name correction clears father to NULL and stale or deleted revisions cannot overwrite newer names', async () => {
    const record = nameRecords[0]; const before = await readNameRecord(record.id);
    await asRole('authenticated', actors.admin, async () => {
      assert.equal((await rows(updateNameSql,['Siswa Final',null,record.id,before.revision])).length,1);
      assert.deepEqual(await rows(updateNameSql,['Nama Kedaluwarsa','Ayah Kedaluwarsa',record.id,before.revision]),[]);
      assert.deepEqual(await rows(updateNameSql,['Tidak Ada',null,'ffffffff-ffff-4fff-8fff-ffffffffffff',before.revision]),[]);
    });
    const after = await readNameRecord(record.id);
    assert.equal(after.student_name,'Siswa Final'); assert.equal(after.father_name,null);
    assert.deepEqual(withoutNameChanges(after),withoutNameChanges(before));
  });
  await test('existing RLS denies Guru editing verified/other records, closed-session edits, inactive Admins and anonymous users', async () => {
    for (const actor of [actors.guruA,actors.guruB,actors.inactive,actors.unprofiled]) await asRole('authenticated',actor,async()=>{
      for (const record of nameRecords) assert.deepEqual(await rows(updateNameSql,['Dilarang','Dilarang',record.id,(await readNameRecord(record.id))?.revision ?? record.updated_at]),[]);
    });
    await asRole('anon',null,async()=>{ await rejects(updateNameSql,['Dilarang',null,nameRecords[0].id,nameRecords[0].updated_at],['42501']); });
    const before = await readNameRecord(nameRecords[1].id);
    await query('update public.users_profiles set is_active=false where id=$1',[actors.admin]);
    try {
      await asRole('authenticated',actors.admin,async()=>{ assert.deepEqual(await rows(updateNameSql,['Dilarang',null,before.id,before.revision]),[]); });
    } finally { await query('update public.users_profiles set is_active=true where id=$1',[actors.admin]); }
    assert.deepEqual(await readNameRecord(before.id),before);
  });
  await test('name-only corrections still work on legacy overlapping/non-five-minute slots without bypassing future booking validation', async () => {
    const record = nameRecords[1];
    await database.exec('alter table public.tasmi_records disable trigger tasmi_records_slot_guard');
    try {
      await asRole('authenticated',actors.admin,async()=>{ await query("update public.tasmi_records set tasmi_time='08:11:00' where id=$1",[record.id]); });
    } finally { await database.exec('alter table public.tasmi_records enable trigger tasmi_records_slot_guard'); }
    const before = await readNameRecord(record.id);
    await asRole('authenticated',actors.admin,async()=>{
      assert.equal((await rows(updateNameSql,['Nama Histori Benar',null,record.id,before.revision])).length,1);
      await rejects("update public.tasmi_records set tasmi_time='08:15:00' where id=$1",[record.id],['23P01']);
    });
    const after = await readNameRecord(record.id);
    assert.deepEqual(withoutNameChanges(after),withoutNameChanges(before));
  });
  await test('colour-mode migration defaults to RGB, preserves RLS and keeps counter/epoch protected', async () => {
    const policies = await rows("select * from pg_policies where schemaname='public' order by tablename,policyname");
    const state = await counterState();
    await database.exec(await readFile(new URL('../supabase/migrations/20261214000100_certificate_color_mode.sql',import.meta.url),'utf8'));
    assert.equal((await rows('select certificate_color_mode from public.system_settings where id=1'))[0].certificate_color_mode,'rgb');
    assert.deepEqual(await rows("select * from pg_policies where schemaname='public' order by tablename,policyname"),policies);
    assert.deepEqual(await counterState(),state);
    await asRole('authenticated',actors.admin,async()=>{
      await rejects('update public.system_settings set current_certificate_sequence=0 where id=1',[],['42501']);
      await rejects('update public.system_settings set certificate_sequence_epoch=gen_random_uuid() where id=1',[],['42501']);
      for (const mode of ['RGB','CYMK','gray','']) await rejects('update public.system_settings set certificate_color_mode=$1 where id=1',[mode],['23514']);
      await rejects('update public.system_settings set certificate_color_mode=null where id=1',[],['23502']);
    });
  });
  await test('Admin can switch colour defaults both ways; revision invalidates stale export without advancing numbers',async()=>{
    const before=await counterState(); const snapshot=await issueNumberInput(printId);
    await asRole('authenticated',actors.admin,async()=>{
      await query("update public.system_settings set certificate_color_mode='cmyk' where id=1");
      await rejects(prepSql,snapshot,['40001']);
    });
    const changed=await counterState(); assert.notEqual(changed.revision,before.revision); assert.equal(changed.n,before.n); assert.equal(changed.epoch,before.epoch);
    await asRole('authenticated',actors.admin,async()=>{ await query("update public.system_settings set certificate_color_mode='rgb' where id=1"); });
    assert.equal((await rows('select certificate_color_mode from public.system_settings where id=1'))[0].certificate_color_mode,'rgb');
  });
  await test('Guru and inactive accounts cannot change the certificate colour default through table RLS',async()=>{
    for (const actor of [actors.guruA,actors.guruB,actors.inactive,actors.unprofiled]) await asRole('authenticated',actor,async()=>{
      assert.deepEqual(await rows("update public.system_settings set certificate_color_mode='cmyk' where id=1 returning id"),[]);
    });
    await asRole('anon',null,async()=>{ await rejects("update public.system_settings set certificate_color_mode='cmyk' where id=1",[],['42501']); });
    assert.equal((await rows('select certificate_color_mode from public.system_settings where id=1'))[0].certificate_color_mode,'rgb');
  });
  console.log(`\n${completed} database checks passed. Supabase Auth and Storage HTTP services are not exercised.`);
} finally {
  await database.close();
}
