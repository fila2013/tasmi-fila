import assert from "node:assert/strict";
import test from "node:test";
import { certificateContentRevision, prepareCertificateExport, completeCertificateExport } from "../src/lib/certificates/export.ts";

const actor = { id: "10000000-0000-4000-8000-000000000001", role: "admin", is_active: true };
const recordId = "20000000-0000-4000-8000-000000000001";
const recordRevision = "2026-10-26T08:30:00.123456+00:00";
const settingsRevision = "2026-10-26T08:31:00.654321+00:00";
const record = {
  id: recordId, student_name: "Jihan Almira Putri Dhafian", class_id: "30000000-0000-4000-8000-000000000001",
  teacher_id: "40000000-0000-4000-8000-000000000001", tasmi_date: "2026-10-07", tasmi_time: "08:30:00",
  juz_details: [30], is_mutqin: false, score_fashohah: 89, score_tajwid: 89, score_kelancaran: 90, score_kompilasi: 89,
  status: "telah_tertasmi", verified_at: recordRevision, verified_by: actor.id,
  updated_at: recordRevision, created_at: recordRevision,
  school_class: { name: "Kelas 6", color_code: "#8815a8", is_active: true },
  teacher: { full_name: "Guru Al-Qur’an", username: "guru.fixture", is_active: true },
};
const settings = {
  id: 1, is_input_session_active: false, school_name: "SDIT FITRAH INSANI LANGKAPURA",
  school_tagline: "Qur’ani, Cerdas & Mandiri", certificate_number_prefix: "/STT/421.2-SDIT FIL/",
  headmaster_name: "Kepala Sekolah", headmaster_nik: "20170722 12 008", quran_coordinator_name: "Koordinator Al-Qur’an",
  quran_coordinator_nik: "20170722 12 011", certificate_city: "Bandar Lampung", paper_size: "A4",
  school_logo_url: null, certificate_color_mode: "rgb", updated_at: settingsRevision,
};
const input = { id: recordId, recordRevision, settingsRevision, contentRevision: certificateContentRevision(record, settings) };
const logoPath = "logos/50000000-0000-4000-8000-000000000001.png";
const allocation = { sequence_number: "1", issued_at: "2026-10-31T17:00:00.123456Z", certificate_number_prefix: settings.certificate_number_prefix, sequence_epoch: "60000000-0000-4000-8000-000000000001" };
const expectedNumber = "1/STT/421.2-SDIT FIL/XI/2026";

function fixture(options = {}) {
  const calls = [];
  return {
    calls,
    dependencies: {
      actor: Object.hasOwn(options, "actor") ? options.actor : actor,
      client: {
        async rpc(name, args) {
          calls.push(["rpc", name, args]);
          if (name === "commit_tasmi_certificate_print") return { data: Object.hasOwn(options, "commitData") ? options.commitData : 1, error: options.commitError ?? null };
          if (options.throwRpc) throw new Error("secret provider details");
          return { data: Object.hasOwn(options, "issuance") ? options.issuance : [allocation], error: options.issuanceError ?? null };
        },
        from(table) {
          calls.push(["from", table]);
          const query = {
            select(value) { calls.push([table, "select", value]); return query; },
            eq(key, value) { calls.push([table, "eq", key, value]); return query; },
            async maybeSingle() {
              if (options.throwQuery) throw new Error("secret provider details");
              return table === "tasmi_records"
                ? { data: Object.hasOwn(options, "record") ? options.record : record, error: options.recordError ?? null }
                : { data: Object.hasOwn(options, "settings") ? options.settings : settings, error: options.settingsError ?? null };
            },
          };
          return query;
        },
        storage: {
          from(bucket) {
            calls.push(["bucket", bucket]);
            return { async createSignedUrl(path, seconds) {
              calls.push(["sign", path, seconds]);
              return { data: options.signError ? null : { signedUrl: "https://storage.example.test/renewed?token=fixture" }, error: options.signError ?? null };
            } };
          },
        },
      },
    },
  };
}

test("export preflight denies invalid, inactive and Guru identities before any read or signed URL", async () => {
  for (const badActor of [null, {}, { ...actor, id: "forged" }, { ...actor, role: "guru" }, { ...actor, is_active: false }, { ...actor, is_active: "true" }]) {
    const state = fixture({ actor: badActor });
    assert.match((await prepareCertificateExport(input, state.dependencies)).error, /Admin aktif/);
    assert.deepEqual(state.calls, []);
  }
});

test("export preflight rejects malformed IDs, missing revisions, invalid fingerprints and unknown submitted fields", async () => {
  for (const request of [
    null, {}, { ...input, id: "bad" }, { ...input, contentRevision: undefined },
    { ...input, contentRevision: "a".repeat(63) }, { ...input, contentRevision: "Z".repeat(64) },
    { ...input, recordRevision: "yesterday" }, { ...input, settingsRevision: "" },
    { ...input, logoUrl: "https://attacker.example.test/logo.svg" },
    { ...input, role: "admin" },
    { ...input, sequence_number: "99" }, { ...input, issued_at: "2020-01-01T00:00:00Z" },
  ]) {
    const state = fixture();
    assert.match((await prepareCertificateExport(request, state.dependencies)).error, /tidak valid/);
    assert.deepEqual(state.calls, []);
  }
});

test("fresh verified data and matching visual fingerprint permit download while preserving raw revisions", async () => {
  const state = fixture();
  assert.deepEqual(await prepareCertificateExport(input, state.dependencies), { ready: true, logoUrl: null, number: expectedNumber, issuedAt: allocation.issued_at, expectedSequence: 0, sequenceEpoch: allocation.sequence_epoch });
  assert.ok(state.calls.some(([table, method, key, value]) => table === "tasmi_records" && method === "eq" && key === "status" && value === "telah_tertasmi"));
  assert.ok(state.calls.some(([table, method, key, value]) => table === "system_settings" && method === "eq" && key === "id" && value === 1));
  assert.ok(!state.calls.some(([method]) => method === "bucket"));
  assert.deepEqual(state.calls.find(([method]) => method === "rpc"), ["rpc", "prepare_tasmi_certificate_number", {
    p_record_id: recordId, p_record_updated_at: recordRevision, p_settings_updated_at: settingsRevision,
    p_class_name: record.school_class.name, p_class_color: record.school_class.color_code,
  }]);
});

test("pending, deleted and invalid audited records cannot pass even if a provider ignores the verified query filter", async () => {
  for (const changedRecord of [null, { ...record, status: "pending" }, { ...record, verified_by: null }, { ...record, score_tajwid: 100 }]) {
    const result = await prepareCertificateExport(input, fixture({ record: changedRecord }).dependencies);
    assert.ok(result.error);
    assert.equal(result.ready, undefined);
    assert.equal(result.logoUrl, undefined);
  }
});

test("record, settings and submitted timestamp revisions must match without truncating database microseconds", async () => {
  for (const [request, options] of [
    [input, { record: { ...record, updated_at: "2026-10-26T08:30:00.123457+00:00" } }],
    [input, { settings: { ...settings, updated_at: "2026-10-26T08:31:00.654322+00:00" } }],
    [{ ...input, recordRevision: "2026-10-26T08:30:00.123+00:00" }, {}],
    [{ ...input, settingsRevision: "2026-10-26T08:31:00.654+00:00" }, {}],
  ]) assert.match((await prepareCertificateExport(request, fixture(options).dependencies)).error, /telah berubah/);
});

test("a changed class color or name invalidates a preview even without changes to record and settings timestamps", async () => {
  for (const school_class of [
    { ...record.school_class, color_code: "#0e7b28" }, { ...record.school_class, name: "Kelas Berubah" },
  ]) {
    const result = await prepareCertificateExport(input, fixture({ record: { ...record, school_class } }).dependencies);
    assert.match(result.error, /telah berubah/);
  }
  // Historical inactivity does not change printed content or prevent printing.
  assert.equal((await prepareCertificateExport(input, fixture({ record: { ...record, school_class: { ...record.school_class, is_active: false }, teacher: { ...record.teacher, is_active: false } } }).dependencies)).ready, true);
});

test("visual fingerprint detects changes in student, scores, Juz, static text, logo and paper even if revisions were unchanged", async () => {
  for (const options of [
    { record: { ...record, student_name: "Nama Berubah" } }, { record: { ...record, score_tajwid: 95 } },
    { record: { ...record, juz_details: [29] } }, { record: { ...record, is_mutqin: true } },
    { settings: { ...settings, headmaster_name: "Kepala Baru" } }, { settings: { ...settings, paper_size: "F4" } },
    { settings: { ...settings, certificate_color_mode: "cmyk" } },
    { settings: { ...settings, school_logo_url: logoPath } },
  ]) assert.match((await prepareCertificateExport(input, fixture(options).dependencies)).error, /telah berubah/);
});

test("preflight renews private logo URLs from the current stored object and never accepts an old client URL", async () => {
  const withLogo = { ...settings, school_logo_url: logoPath };
  const state = fixture({ settings: withLogo });
  const request = { ...input, contentRevision: certificateContentRevision(record, withLogo) };
  const result = await prepareCertificateExport(request, state.dependencies);
  assert.deepEqual(result, { ready: true, logoUrl: "https://storage.example.test/renewed?token=fixture", number: expectedNumber, issuedAt: allocation.issued_at, expectedSequence: 0, sequenceEpoch: allocation.sequence_epoch });
  assert.deepEqual(state.calls.find(([method]) => method === "sign"), ["sign", logoPath, 3600]);
});

test("missing settings, invalid stored URLs and failed private signing block export with safe errors", async () => {
  for (const options of [
    { settings: null }, { settings: { ...settings, paper_size: "LETTER" } },
    { settings: { ...settings, school_logo_url: "https://attacker.example.test/image.svg" } },
    { settings: { ...settings, school_logo_url: logoPath }, signError: { message: "secret provider details" } },
  ]) {
    const result = await prepareCertificateExport(input, fixture(options).dependencies);
    assert.ok(result.error);
    assert.equal(result.ready, undefined);
    assert.equal(result.logoUrl, undefined);
    assert.doesNotMatch(result.error, /secret|attacker/);
  }
});

test("read failures disclose no provider details or printable result", async () => {
  for (const options of [
    { throwQuery: true }, { recordError: { message: "secret provider details" } },
    { settingsError: { message: "secret provider details" } },
  ]) {
    const result = await prepareCertificateExport(input, fixture(options).dependencies);
    assert.ok(result.error);
    assert.equal(result.ready, undefined);
    assert.equal(result.logoUrl, undefined);
    assert.doesNotMatch(result.error, /secret|provider/);
  }
});

test("only a single well-formed database allocation with the current middle can reach the PDF", async () => {
  for (const issuance of [null, [], [allocation, allocation], [null],
    [{ ...allocation, sequence_number: 1 }], [{ ...allocation, sequence_number: "01" }],
    [{ ...allocation, sequence_number: "9223372036854775808" }],
    [{ ...allocation, issued_at: "yesterday" }],
    [{ ...allocation, certificate_number_prefix: "/OTHER/" }],
    [{ ...allocation, injected: true }],
  ]) {
    const result = await prepareCertificateExport(input, fixture({ issuance }).dependencies);
    assert.ok(result.error);
    assert.equal(result.ready, undefined);
    assert.equal(result.number, undefined);
  }
});

test("allocation failures and snapshot races do not return printable numbers or expose provider details", async () => {
  for (const code of ["40001", "40P01", "42501", "PGRST202", "42883", "22023", "XX000"]) {
    const result = await prepareCertificateExport(input, fixture({ issuanceError: { code, message: "secret provider details" } }).dependencies);
    assert.ok(result.error);
    assert.equal(result.ready, undefined);
    assert.equal(result.number, undefined);
    assert.doesNotMatch(result.error, /secret|provider/);
  }
  assert.ok((await prepareCertificateExport(input, fixture({ throwRpc: true }).dependencies)).error);
  const stale = fixture({ record: { ...record, updated_at: "2026-10-26T08:30:00.123457+00:00" } });
  assert.ok((await prepareCertificateExport(input, stale.dependencies)).error);
  assert.equal(stale.calls.some(([method]) => method === "rpc"), false);
});

test("each print uses the global candidate and the current click period", async () => {
  const first = await prepareCertificateExport(input, fixture({ issuance: [{ ...allocation, sequence_number: "2" }] }).dependencies);
  assert.equal(first.number, "2/STT/421.2-SDIT FIL/XI/2026");
  const reprint = await prepareCertificateExport(input, fixture({ issuance: [{ ...allocation, sequence_number: "2", issued_at: "2026-12-31T17:00:00Z" }] }).dependencies);
  assert.equal(reprint.number, "2/STT/421.2-SDIT FIL/I/2027");
});

const commitInput = { ...input, requestId: "70000000-0000-4000-8000-000000000001", expectedSequence: 0, sequenceEpoch: allocation.sequence_epoch };
test("an existing verified certificate can be prepared and committed without the color migration", async () => {
  const legacySettings = { ...settings };
  delete legacySettings.certificate_color_mode;
  const state = fixture({ settings: legacySettings });
  const prepared = await prepareCertificateExport(input, state.dependencies);
  assert.equal(prepared.number, expectedNumber);
  assert.deepEqual(await completeCertificateExport(commitInput, state.dependencies), { committed: true });
  assert.deepEqual(state.calls.filter(([method]) => method === "rpc").map(([, name]) => name), [
    "prepare_tasmi_certificate_number",
    "commit_tasmi_certificate_print",
  ]);
});

test("confirmation validates role/request/content before committing a successfully rendered PDF", async () => {
  for (const actor of [null, { role: "guru" }, { ...fixture().dependencies.actor, is_active: false }]) {
    const state = fixture({ actor });
    assert.ok((await completeCertificateExport(commitInput, state.dependencies)).error);
    assert.deepEqual(state.calls, []);
  }
  for (const request of [{ ...commitInput, expectedSequence: -1 }, { ...commitInput, requestId: "bad" }, { ...commitInput, rendered: true }]) {
    const state = fixture();
    assert.ok((await completeCertificateExport(request, state.dependencies)).error);
    assert.deepEqual(state.calls, []);
  }
  const state = fixture();
  assert.deepEqual(await completeCertificateExport(commitInput, state.dependencies), { committed: true });
  assert.equal(state.calls.find(([method]) => method === "rpc")[2].p_request_id, commitInput.requestId);
  const changed = fixture({ settings: { ...settings, headmaster_name: "Changed" } });
  assert.ok((await completeCertificateExport(commitInput, changed.dependencies)).error);
  assert.equal(changed.calls.some(([method]) => method === "rpc"), false);
});
test("confirmation distinguishes ambiguous responses from definite rejection and never invents success", async () => {
  for (const code of ["40001", "42501", "22023", "22003"]) {
    const result = await completeCertificateExport(commitInput, fixture({ commitError: { code } }).dependencies);
    assert.ok(result.error); assert.equal(result.committed, undefined); assert.equal(result.retryable, undefined);
  }
  for (const options of [{ commitData: null }, { commitData: 2 }, { commitError: { code: "FETCH_ERROR" } }]) {
    const result = await completeCertificateExport(commitInput, fixture(options).dependencies);
    assert.ok(result.error); assert.equal(result.committed, undefined); assert.equal(result.retryable, true);
  }
});

