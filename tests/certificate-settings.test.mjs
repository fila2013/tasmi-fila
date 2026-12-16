import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { loadCertificateSettings, saveCertificateSettings, validateCertificateLogo } from "../src/lib/certificates/settings.ts";
import {
  CERTIFICATE_ASSETS_BUCKET, MAX_LOGO_BYTES, certificateLogoPathSchema,
  certificateSettingsSchema,
} from "../src/lib/certificates/settings-validation.ts";

const actor = { id: "10000000-0000-4000-8000-000000000001", role: "admin", is_active: true };
const revision = "2026-10-26T08:30:00.123456+00:00";
const newRevision = "2026-10-26T08:31:00.654321+00:00";
const settings = {
  id: 1, is_input_session_active: false,
  school_name: "SDIT FITRAH INSANI LANGKAPURA", school_tagline: "Qur’ani, Cerdas & Mandiri",
  certificate_number_prefix: "/STT/421.2-SDIT FIL/", headmaster_name: "Kepala Sekolah",
  headmaster_nik: "20170722 12 008", quran_coordinator_name: "Koordinator Al-Qur’an",
  quran_coordinator_nik: "20170722 12 011", certificate_city: "Bandar Lampung", paper_size: "A4",
  school_logo_url: null, certificate_color_mode: "rgb", updated_at: revision,
};
const staticSettings = Object.fromEntries(Object.entries(settings).filter(([key]) => !["id", "is_input_session_active", "school_logo_url", "updated_at"].includes(key)));
const validInput = { ...staticSettings, expected_updated_at: revision, remove_logo: false };
const logoPath = "logos/10000000-0000-4000-8000-000000000001.png";

test("colour default validates strictly and can be changed in either direction", async () => {
  for (const certificate_color_mode of ["rgb","cmyk"]) {
    const f=fixture(); assert.ok((await saveCertificateSettings({...validInput,certificate_color_mode},null,f.dependencies)).success);
  }
  for (const certificate_color_mode of [null,"CYMK","CMYK","gray"]) {
    const f=fixture(); assert.ok((await saveCertificateSettings({...validInput,certificate_color_mode},null,f.dependencies)).fieldErrors?.certificate_color_mode);
    assert.deepEqual(f.calls,[]);
  }
});
const pngBytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#0e7b28" } }).png().toBuffer();
function png(name = "../../untrusted.svg") { return new File([pngBytes], name, { type: "image/png" }); }

function fixture(options = {}) {
  const calls = [];
  let update;
  const query = {
    select(columns) { calls.push(["select", columns]); return query; },
    eq(column, value) { calls.push(["eq", column, value]); return query; },
    update(value) { update = value; calls.push(["update", value]); return query; },
    async maybeSingle() {
      if (options.throwQuery) throw new Error("private provider detail");
      const data = Object.hasOwn(options, "data") ? options.data
        : update ? { ...settings, ...update, updated_at: newRevision } : settings;
      return { data, error: options.error ?? null };
    },
  };
  const bucket = {
    async upload(path, bytes, uploadOptions) {
      calls.push(["upload", path, bytes, uploadOptions]);
      if (options.throwUpload) throw new Error("private provider detail");
      return options.uploadError ? { data: null, error: options.uploadError }
        : { data: { path: options.uploadWrongPath ? "wrong.png" : path }, error: null };
    },
    async createSignedUrl(path, seconds) {
      calls.push(["sign", path, seconds]);
      if (options.throwSign) throw new Error("private provider detail");
      return { data: options.signError ? null : { signedUrl: "https://storage.example.test/logo?token=fixture" }, error: options.signError ?? null };
    },
    async remove(paths) {
      calls.push(["remove", paths]);
      if (options.throwRemove) throw new Error("private provider detail");
      return { data: [], error: options.removeError ?? null };
    },
  };
  return {
    calls,
    dependencies: {
      actor: Object.hasOwn(options, "actor") ? options.actor : actor,
      client: {
        from(table) { calls.push(["from", table]); return query; },
        storage: { from(bucketName) { calls.push(["bucket", bucketName]); return bucket; } },
      },
    },
  };
}

test("certificate settings validate trimmed static fields, paper and raw timestamp without accepting authorization fields", () => {
  assert.deepEqual(certificateSettingsSchema.parse({ ...validInput, school_name: "  Sekolah  ", school_tagline: " " }), {
    ...validInput, school_name: "Sekolah", school_tagline: "",
  });
  for (const input of [
    { ...validInput, school_name: " " }, { ...validInput, headmaster_nik: "x".repeat(51) },
    { ...validInput, school_tagline: "baris\nbaru" }, { ...validInput, certificate_city: "Bandar\u0000Lampung" },
    { ...validInput, certificate_number_prefix: "x".repeat(101) }, { ...validInput, paper_size: "LETTER" },
    { ...validInput, remove_logo: "false" }, { ...validInput, school_logo_url: "https://example.test" },
    { ...validInput, is_input_session_active: true }, { ...validInput, expected_updated_at: "today" },
  ]) assert.equal(certificateSettingsSchema.safeParse(input).success, false);
});

test("logo object path excludes URLs, traversal, SVG, non-UUID and uppercase paths", () => {
  assert.equal(certificateLogoPathSchema.safeParse(logoPath).success, true);
  for (const path of ["https://example.test/logo.png", "logos/../logo.png", "logos/logo.png", logoPath.replace(".png", ".svg"), logoPath.toUpperCase()]) {
    assert.equal(certificateLogoPathSchema.safeParse(path).success, false);
  }
});

test("logo validation uses bytes and MIME, ignores original names and rejects empty, SVG, spoofed and oversized data", async () => {
  const result = await validateCertificateLogo(png());
  assert.equal(result.success, true);
  assert.equal(result.logo.contentType, "image/png");
  assert.equal(result.logo.extension, "png");
  assert.deepEqual(result.logo.bytes, new Uint8Array(pngBytes));
  assert.deepEqual(await validateCertificateLogo(null), { success: true, logo: null });
  assert.deepEqual(await validateCertificateLogo(new File([], "")), { success: true, logo: null });
  for (const file of [
    "https://example.test/logo.png", new File([], "empty.png", { type: "image/png" }),
    new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }),
    new File(["<svg/>"], "logo.png", { type: "image/png" }),
    new File([pngBytes], "logo.jpg", { type: "image/jpeg" }),
    new File([pngBytes.subarray(0, 20)], "truncated.png", { type: "image/png" }),
    new File([pngBytes.subarray(0, pngBytes.length - 20)], "truncated-after-header.png", { type: "image/png" }),
    new File([new Uint8Array([255, 216, 255, 217])], "truncated.jpg", { type: "image/jpeg" }),
    new File([new Uint8Array(MAX_LOGO_BYTES + 1)], "huge.png", { type: "image/png" }),
  ]) assert.equal((await validateCertificateLogo(file)).success, false);
});

test("logo validation fully decodes JPEG and WebP and bounds compressed image dimensions and total pixels", async () => {
  for (const [format, mime] of [["jpeg", "image/jpeg"], ["webp", "image/webp"]]) {
    const bytes = await sharp(pngBytes)[format]().toBuffer();
    const result = await validateCertificateLogo(new File([bytes], `logo.${format}`, { type: mime }));
    assert.equal(result.success, true);
    assert.equal(result.logo.contentType, mime);
  }
  for (const [width, height] of [[4097, 1], [1, 4097], [3000, 3000]]) {
    const bytes = await sharp({ create: { width, height, channels: 3, background: "#fff" } }).png().toBuffer();
    assert.ok(bytes.length < MAX_LOGO_BYTES);
    const result = await validateCertificateLogo(new File([bytes], "compressed.png", { type: "image/png" }));
    assert.equal(result.success, false);
  }
});

test("settings load and save deny non-admin, inactive or invalid profile identities before any I/O", async () => {
  for (const invalid of [null, {}, { ...actor, id: "bad" }, { ...actor, role: "guru" }, { ...actor, is_active: false }, { ...actor, is_active: "true" }]) {
    const state = fixture({ actor: invalid });
    assert.match((await loadCertificateSettings(state.dependencies)).error, /tidak memiliki akses/);
    assert.match((await saveCertificateSettings(validInput, png(), state.dependencies)).error, /tidak memiliki akses/);
    assert.deepEqual(state.calls, []);
  }
});

test("load reads the singleton and signs only validated private logo paths", async () => {
  const state = fixture({ data: { ...settings, school_logo_url: logoPath } });
  const result = await loadCertificateSettings(state.dependencies);
  assert.ok(result.logoUrl.includes("token=fixture"));
  assert.deepEqual(state.calls, [
    ["from", "system_settings"], ["select", "*"], ["eq", "id", 1],
    ["bucket", CERTIFICATE_ASSETS_BUCKET], ["sign", logoPath, 3600],
  ]);
  const noLogo = fixture();
  assert.equal((await loadCertificateSettings(noLogo.dependencies)).logoUrl, null);
  assert.ok(!noLogo.calls.some(([method]) => method === "bucket"));
  const legacy = fixture({ data: { ...settings, school_logo_url: "https://example.test/logo.svg" } });
  const legacyResult = await loadCertificateSettings(legacy.dependencies);
  assert.ok(legacyResult.settings);
  assert.match(legacyResult.logoError, /Unggah ulang/);
  assert.ok(!legacy.calls.some(([method]) => method === "bucket"));
});

test("load sanitizes unavailable or malformed settings and can report a recoverable logo error", async () => {
  for (const options of [{ data: null }, { data: { ...settings, paper_size: "LETTER" } }, { data: { ...settings, certificate_color_mode: null } }, { throwQuery: true }, { data: null, error: { message: "private provider detail" } }]) {
    const result = await loadCertificateSettings(fixture(options).dependencies);
    assert.ok(result.error);
    assert.equal(result.settings, null);
    assert.ok(!JSON.stringify(result).includes("private provider detail"));
  }
  for (const options of [{ signError: { message: "private provider detail" } }, { throwSign: true }]) {
    const result = await loadCertificateSettings(fixture({ ...options, data: { ...settings, school_logo_url: logoPath } }).dependencies);
    assert.ok(result.settings);
    assert.ok(result.logoError);
    assert.equal(result.logoUrl, null);
    assert.ok(!JSON.stringify(result).includes("private provider detail"));
  }
});

test("settings use RGB on older databases and an omitted default is never sent in the update", async () => {
  const legacySettings = { ...settings };
  delete legacySettings.certificate_color_mode;
  const legacy = fixture({ data: legacySettings });
  const loaded = await loadCertificateSettings(legacy.dependencies);
  assert.deepEqual(loaded.settings, settings);
  assert.equal(loaded.canSaveColorMode, false);

  const modern = fixture({ data: { ...settings, certificate_color_mode: "cmyk" } });
  const current = await loadCertificateSettings(modern.dependencies);
  assert.equal(current.settings.certificate_color_mode, "cmyk");
  assert.equal(current.canSaveColorMode, true);

  const input = { ...validInput };
  delete input.certificate_color_mode;
  const save = await saveCertificateSettings(input, null, legacy.dependencies);
  assert.ok(save.success);
  const [, update] = legacy.calls.find(([method]) => method === "update");
  assert.equal(Object.hasOwn(update, "certificate_color_mode"), false);
});

test("saving static settings conditionally matches singleton raw microsecond revision and preserves logo and input session", async () => {
  const state = fixture();
  assert.ok((await saveCertificateSettings(validInput, null, state.dependencies)).success);
  assert.deepEqual(state.calls, [
    ["from", "system_settings"], ["update", staticSettings], ["eq", "id", 1],
    ["eq", "updated_at", revision], ["select", "*"],
  ]);
});

test("invalid fields, unsupported logo and conflicting remove/upload cannot reach storage or database", async () => {
  for (const [input, file] of [
    [{ ...validInput, paper_size: "B4" }, null],
    [validInput, new File(["spoof"], "logo.png", { type: "image/png" })],
    [{ ...validInput, remove_logo: true }, png()],
  ]) {
    const state = fixture();
    const result = await saveCertificateSettings(input, file, state.dependencies);
    assert.ok(result.fieldErrors);
    assert.deepEqual(state.calls, []);
  }
});

test("full or malformed numbers cannot be saved or upload a logo instead of the static middle", async () => {
  for (const certificate_number_prefix of ["(1)/STT/421.2-SDIT FILA/(VI/2026)", "STT/421.2-SDIT FILA", "/STT/\n", "///"]) {
    const state = fixture();
    const result = await saveCertificateSettings({ ...validInput, certificate_number_prefix }, png(), state.dependencies);
    assert.ok(result.fieldErrors?.certificate_number_prefix);
    assert.deepEqual(state.calls, []);
  }
  const oldSettings = fixture({ data: { ...settings, certificate_number_prefix: "(1)/STT/(VI/2026)" } });
  const result = await loadCertificateSettings(oldSettings.dependencies);
  assert.equal(result.settings, null);
  assert.match(result.error, /tidak valid/);
});

test("logo upload derives a unique immutable object path and stores only its path alongside settings", async () => {
  const state = fixture();
  assert.ok((await saveCertificateSettings({ ...validInput, paper_size: "F4" }, png(), state.dependencies)).success);
  const upload = state.calls.find(([method]) => method === "upload");
  assert.equal(certificateLogoPathSchema.safeParse(upload[1]).success, true);
  assert.deepEqual(upload[2], new Uint8Array(pngBytes));
  assert.deepEqual(upload[3], { contentType: "image/png", upsert: false, cacheControl: "3600" });
  const saved = state.calls.find(([method]) => method === "update")[1];
  assert.equal(saved.school_logo_url, upload[1]);
  assert.equal(saved.paper_size, "F4");
  assert.ok(!state.calls.some(([method]) => method === "remove"));
});

test("remove-logo clears the DB reference without deleting assets used by existing previews", async () => {
  const state = fixture();
  assert.ok((await saveCertificateSettings({ ...validInput, remove_logo: true }, null, state.dependencies)).success);
  assert.equal(state.calls.find(([method]) => method === "update")[1].school_logo_url, null);
  assert.ok(!state.calls.some(([method]) => method === "bucket"));
});

test("failed uploads never change settings and never expose provider details", async () => {
  for (const options of [{ uploadError: { message: "private provider detail" } }, { throwUpload: true }, { uploadWrongPath: true }]) {
    const state = fixture(options);
    const result = await saveCertificateSettings(validInput, png(), state.dependencies);
    assert.ok(result.error);
    assert.ok(!state.calls.some(([method]) => method === "from"));
    assert.ok(!JSON.stringify(result).includes("private provider detail"));
  }
});

test("stale or definitively rejected settings save cleans only its newly uploaded object", async () => {
  for (const options of [{ data: null }, { data: null, error: { code: "42501", message: "private provider detail" } }]) {
    const state = fixture(options);
    const result = await saveCertificateSettings(validInput, png(), state.dependencies);
    assert.ok(result.error);
    const path = state.calls.find(([method]) => method === "upload")[1];
    assert.deepEqual(state.calls.find(([method]) => method === "remove"), ["remove", [path]]);
    assert.ok(!JSON.stringify(result).includes("private provider detail"));
  }
});

test("cleanup failure is visible without leaking internals, and no mutation is automatically retried", async () => {
  for (const options of [{ removeError: { message: "private provider detail" } }, { throwRemove: true }]) {
    const state = fixture({ ...options, data: null });
    const result = await saveCertificateSettings(validInput, png(), state.dependencies);
    assert.match(result.error, /diperiksa di Storage/);
    assert.equal(state.calls.filter(([method]) => method === "update").length, 1);
    assert.ok(!JSON.stringify(result).includes("private provider detail"));
  }
});

test("ambiguous write failures or mismatched saved values preserve uploads that may be referenced", async () => {
  for (const options of [
    { throwQuery: true }, { data: null, error: { code: "", message: "TypeError: private provider detail" } },
    { data: null, error: { code: "500", message: "private provider detail" } },
    { data: { ...settings, school_name: "Unexpected name", updated_at: newRevision } },
  ]) {
    const state = fixture(options);
    const result = await saveCertificateSettings(validInput, png(), state.dependencies);
    assert.ok(result.error);
    assert.ok(!state.calls.some(([method]) => method === "remove"));
    assert.ok(!JSON.stringify(result).includes("private provider detail"));
  }
});
