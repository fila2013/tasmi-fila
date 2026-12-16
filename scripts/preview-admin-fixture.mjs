/**
 * Loopback-only browser QA fixture. It never reads env files, persists data,
 * contacts hosted Supabase, or represents a production Auth/RLS implementation.
 * Run: node scripts/preview-admin-fixture.mjs
 * Start a separate Next process with these inherited environment overrides:
 * NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54330
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_admin_fixture_only
 * SUPABASE_SECRET_KEY=sb_secret_admin_fixture_only
 * Login: admin.fixture@example.test / Fixture-only-123
 * Send {"changePending":true} on stdin to simulate a Guru edit after review.
 * Send {"changeSettings":true} on stdin to simulate another Admin saving settings.
 * Send {"certificateStress":true} for a 150-character name and all 30 Juz.
 * Send {"restoreCertificate":true} to restore that verified certificate's baseline content.
 * Send {"fatherStress":true} to change only its optional father name to 150 characters.
 * Send {"seedBulkDate":true} to add 25 disposable rows on 2030-01-01 for bulk-delete QA.
 * Send {"seedSwapPair":true} to add a clean two-date pair for schedule-swap QA.
 */
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";

const HOST = "127.0.0.1";
const PORT = 54330;
const URL_BASE = `http://${HOST}:${PORT}`;
const PUBLIC_KEY = "sb_publishable_admin_fixture_only";
const SECRET_KEY = "sb_secret_admin_fixture_only";
const FIXTURE_EMAIL = "admin.fixture@example.test";
const FIXTURE_PASSWORD = "Fixture-only-123";
const ADMIN_ID = "10000000-0000-4000-8000-000000000001";
const REFRESH_TOKEN = "fixture-admin-refresh-local-only";
const CREATED_AT = "2026-10-23T00:00:00.123456Z";
const EXPIRES_AT = 4102444800;
const jwtPart = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const ACCESS_TOKEN = `${jwtPart({ alg: "HS256", typ: "JWT" })}.${jwtPart({
  iss: `${URL_BASE}/auth/v1`, sub: ADMIN_ID, aud: "authenticated", role: "authenticated",
  iat: 1792713600, exp: EXPIRES_AT, email: FIXTURE_EMAIL,
  session_id: "90000000-0000-4000-8000-000000000001", aal: "aal1", amr: [{ method: "password", timestamp: 1792713600 }],
})}.${Buffer.from("fixture-only-not-a-real-signature").toString("base64url")}`;
const user = {
  id: ADMIN_ID, aud: "authenticated", role: "authenticated", email: FIXTURE_EMAIL,
  email_confirmed_at: CREATED_AT, confirmed_at: CREATED_AT, phone: "", created_at: CREATED_AT,
  updated_at: CREATED_AT, last_sign_in_at: CREATED_AT, is_anonymous: false,
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { full_name: "Administrator Fixture Lokal" }, identities: [],
};
const profiles = [
  { id: ADMIN_ID, full_name: "Administrator Fixture Lokal", username: "admin.fixture", role: "admin", is_active: true },
  { id: "10000000-0000-4000-8000-000000000002", full_name: "Ustazah Aisyah", username: "aisyah.fixture", role: "guru", is_active: true },
  { id: "10000000-0000-4000-8000-000000000003", full_name: "Ustaz Ahmad", username: "ahmad.fixture", role: "guru", is_active: true },
  { id: "10000000-0000-4000-8000-000000000004", full_name: "Ustazah Maryam (Arsip)", username: "maryam.fixture", role: "guru", is_active: false },
].map((profile) => ({ ...profile, created_at: CREATED_AT, updated_at: CREATED_AT }));
const classes = [
  { id: "20000000-0000-4000-8000-000000000001", name: "Kelas 1", color_code: "#0e7b28", is_active: true },
  { id: "20000000-0000-4000-8000-000000000002", name: "Kelas 2", color_code: "#2c389a", is_active: true },
  { id: "20000000-0000-4000-8000-000000000003", name: "Kelas 6", color_code: "#8815a8", is_active: true },
  { id: "20000000-0000-4000-8000-000000000004", name: "Kelas Arsip", color_code: "#49501f", is_active: false },
].map((schoolClass) => ({ ...schoolClass, created_at: CREATED_AT, updated_at: CREATED_AT }));
const settings = {
  current_certificate_sequence: 0, certificate_sequence_epoch: randomUUID(),
  id: 1, is_input_session_active: true,
  school_name: "SDIT FITRAH INSANI LANGKAPURA", school_tagline: "Qur’ani, Cerdas & Mandiri",
  school_logo_url: null, certificate_number_prefix: "/STT/421.2-SDIT FIL/",
  headmaster_name: "Ade Erma Agustina, M.Pd.", headmaster_nik: "20170722 12 008",
  quran_coordinator_name: "Ida Fithriyana ABM, S.Pd.I.", quran_coordinator_nik: "20170722 12 011",
  certificate_city: "Bandar Lampung", paper_size: "A4", certificate_color_mode: "rgb", updated_at: CREATED_AT,
};
const studentNames = ["Jihan Almira Putri Dhafian", "Khayna Najwa Putri Yansyah", "Ahmad Hafizh", "Maryam Azzahra", "Zaid Abdurrahman", "Aisyah Humaira"];
const records = Array.from({ length: 26 }, (_, index) => {
  const verified = index % 3 === 1;
  const timestamp = `2026-10-24T08:30:${String(59 - index).padStart(2, "0")}.123456Z`;
  return {
    id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    student_name: index < studentNames.length ? studentNames[index] : `Siswa Fixture ${String(index + 1).padStart(2, "0")}`,
    father_name: index === 0 ? "Hasan Dhafian" : index === 1 ? "Ahmad Yansyah" : null,
    class_id: classes[index % classes.length].id,
    tasmi_date: `2026-10-${String(24 - index % 5).padStart(2, "0")}`,
    tasmi_time: `${String(8 + index % 4).padStart(2, "0")}:${String(index % 2 ? 30 : 0).padStart(2, "0")}:00`,
    juz_details: index % 2 ? [28, 29, 30] : [30], is_mutqin: index % 2 === 1,
    score_fashohah: 86 + index % 10, score_tajwid: 86 + (index + 2) % 10,
    score_kelancaran: 86 + (index + 4) % 10, score_kompilasi: 86 + (index + 6) % 10,
    teacher_id: profiles[1 + index % 3].id,
    status: verified ? "telah_tertasmi" : "pending", verified_by: verified ? ADMIN_ID : null,
    verified_at: verified ? timestamp : null, created_at: timestamp, updated_at: timestamp,
  };
});
const certificateBaseline = structuredClone(records[1]);
// Deliberately independent of records: deletion/reset must never recycle an issued number.
const printReceipts = new Map();
let loseNextPrintResponse = false;
const revokedTokens = new Set();
// Uploaded files and signed links remain in memory and disappear at shutdown.
const storageObjects = new Map();
const signedStorageTokens = new Map();
const STORAGE_BUCKET = "certificate-assets";
const STORAGE_PATH = /^logos\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$/;
const MIME_BY_EXTENSION = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const CERTIFICATE_TEXT_LIMITS = {
  school_name: 150, school_tagline: 150, certificate_number_prefix: 100,
  headmaster_name: 150, headmaster_nik: 50,
  quran_coordinator_name: 150, quran_coordinator_nik: 50, certificate_city: 100,
};
function revisionNow() { return new Date().toISOString().replace(/\.(\d{3})Z$/, ".$1000Z"); }
function revisionMicros(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const whole = Date.parse(`${match[1]}${match[3]}`);
  return Number.isFinite(whole) ? BigInt(whole) * 1000n + BigInt((match[2] || "").padEnd(6, "0")) : null;
}
function slotSeconds(value) {
  if (typeof value !== "string" || !/^\d{2}:[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/.test(value)) return null;
  const [hours, minutes, seconds = 0] = value.split(":").map(Number);
  if (hours > 24 || (hours === 24 && (minutes !== 0 || seconds !== 0))) return null;
  return hours * 3600 + minutes * 60 + Number(seconds);
}
function slotsOverlap(left, right) {
  return left.tasmi_date === right.tasmi_date
    && Math.abs(slotSeconds(left.tasmi_time) - slotSeconds(right.tasmi_time)) < 2400;
}

function reply(response, status, body, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
  response.end(status === 204 ? undefined : JSON.stringify(body));
}
function apiError(response, status, code, message) { reply(response, status, { code, message, details: null, hint: null }); }
async function readBytes(request, maxBytes = 64 * 1024) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new Error("body_too_large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJson(request) { return JSON.parse((await readBytes(request)).toString("utf8") || "{}"); }
function isLocalOrigin(origin) {
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  } catch { return false; }
}
function splitColumns(select) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < select.length; index += 1) {
    if (select[index] === "(") depth += 1;
    if (select[index] === ")") depth -= 1;
    if (select[index] === "," && depth === 0) { parts.push(select.slice(start, index).trim()); start = index + 1; }
  }
  parts.push(select.slice(start).trim());
  return parts;
}
function project(row, select = "*") {
  if (select === "*") return { ...row };
  const result = {};
  for (const column of splitColumns(select)) {
    if (column === "*") { Object.assign(result, row); continue; }
    const nested = /^(?:([^:]+):)?(classes|users_profiles)(?:!([^()]+))?\((.*)\)$/.exec(column);
    if (nested) {
      const [, alias, table, foreignKey, columns] = nested;
      const relation = table === "classes"
        ? classes.find((item) => item.id === row.class_id)
        : profiles.find((item) => item.id === row[foreignKey?.includes("verified_by") ? "verified_by" : "teacher_id"]);
      result[alias || table] = relation ? project(relation, columns) : null;
    } else if (Object.hasOwn(row, column)) result[column] = row[column];
  }
  return result;
}
function filterRows(rows, params) {
  return rows.filter((row) => {
    for (const [key, filter] of params) {
      if (!["id", "username", "teacher_id", "class_id", "role", "status", "is_active", "updated_at", "created_at", "tasmi_date"].includes(key)) continue;
      if (filter.startsWith("eq.") && String(row[key]) !== filter.slice(3)) return false;
      if (filter.startsWith("neq.") && String(row[key]) === filter.slice(4)) return false;
      if (filter.startsWith("gte.") && String(row[key]) < filter.slice(4)) return false;
      if (filter.startsWith("lte.") && String(row[key]) > filter.slice(4)) return false;
    }
    return true;
  });
}
function sendRows(request, response, rows, params, status = 200) {
  let selected = filterRows(rows, params);
  const total = selected.length;
  const orders = (params.get("order") || "").split(",").filter(Boolean).map((order) => order.split("."));
  if (orders.length) selected = [...selected].sort((left, right) => {
    for (const [field, direction] of orders) {
      const difference = String(left[field]).localeCompare(String(right[field]));
      if (difference) return difference * (direction === "desc" ? -1 : 1);
    }
    return 0;
  });
  const rangeHeader = /^(\d+)-(\d*)$/.exec(String(request.headers.range || ""));
  const offset = Math.max(0, Number(params.get("offset") ?? rangeHeader?.[1]) || 0);
  const requestedLimit = params.has("limit") ? Number(params.get("limit")) : rangeHeader?.[2] ? Number(rangeHeader[2]) - offset + 1 : selected.length;
  const limit = Math.max(0, Number.isFinite(requestedLimit) ? requestedLimit : selected.length);
  selected = selected.slice(offset, offset + limit).map((row) => project(row, params.get("select") || "*"));
  const range = selected.length ? `${offset}-${offset + selected.length - 1}/${total}` : `*/${total}`;
  const headers = { "Content-Range": range, "Range-Unit": "items", "Access-Control-Expose-Headers": "Content-Range" };
  if (request.method === "HEAD") { response.writeHead(status, headers); response.end(); return; }
  if (String(request.headers.accept).includes("application/vnd.pgrst.object+json")) {
    if (selected.length !== 1) { apiError(response, 406, "PGRST116", "JSON object requested, multiple (or no) rows returned"); return; }
    reply(response, status, selected[0], headers); return;
  }
  reply(response, status, selected, headers);
}

const server = createServer(async (request, response) => {
  try {
    if (![`${HOST}:${PORT}`, `localhost:${PORT}`].includes(request.headers.host)) { apiError(response, 403, "fixture_local_only", "Loopback fixture only."); return; }
    const origin = request.headers.origin;
    if (origin && !isLocalOrigin(origin)) { apiError(response, 403, "fixture_local_only", "Loopback origins only."); return; }
    if (origin) response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info, prefer, accept, range, x-supabase-api-version, x-upsert, cache-control");
    response.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PATCH, DELETE, OPTIONS");
    if (request.method === "OPTIONS") { reply(response, 204); return; }
    const parsedUrl = new URL(request.url, URL_BASE);
    const pathname = parsedUrl.pathname;
    const signedObjectPrefix = `/storage/v1/object/sign/${STORAGE_BUCKET}/`;
    if (request.method === "GET" && pathname.startsWith(signedObjectPrefix)) {
      const path = pathname.slice(signedObjectPrefix.length);
      const token = signedStorageTokens.get(parsedUrl.searchParams.get("token"));
      const object = storageObjects.get(path);
      if (!object || !token || token.path !== path || token.expiresAt <= Date.now()) { apiError(response, 403, "fixture_bad_signature", "Invalid or expired fixture signed URL."); return; }
      response.writeHead(200, { "Content-Type": object.contentType, "Content-Length": object.bytes.length, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
      response.end(object.bytes); return;
    }
    if (![PUBLIC_KEY, SECRET_KEY].includes(request.headers.apikey)) { apiError(response, 401, "invalid_api_key", "Fixture API key required."); return; }
    const bearer = String(request.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const authenticated = bearer === ACCESS_TOKEN && !revokedTokens.has(bearer);
    const privileged = request.headers.apikey === SECRET_KEY && bearer === SECRET_KEY;
    if (pathname === "/auth/v1/token" && request.method === "POST") {
      const body = await readJson(request);
      const grant = parsedUrl.searchParams.get("grant_type");
      const passwordLogin = grant === "password" && body.email === FIXTURE_EMAIL && body.password === FIXTURE_PASSWORD;
      const refreshLogin = grant === "refresh_token" && body.refresh_token === REFRESH_TOKEN && !revokedTokens.has(ACCESS_TOKEN);
      if (!passwordLogin && !refreshLogin) { reply(response, 400, { code: "invalid_credentials", error: "invalid_grant", error_description: "Invalid login credentials" }); return; }
      revokedTokens.delete(ACCESS_TOKEN);
      reply(response, 200, { access_token: ACCESS_TOKEN, token_type: "bearer", expires_in: EXPIRES_AT - Math.floor(Date.now() / 1000), expires_at: EXPIRES_AT, refresh_token: REFRESH_TOKEN, user }); return;
    }
    if (pathname === "/auth/v1/user" && request.method === "GET") {
      if (!authenticated) { reply(response, 401, { code: "bad_jwt", message: "Fixture session required." }); return; }
      reply(response, 200, user); return;
    }
    if (pathname === "/auth/v1/logout" && request.method === "POST") {
      if (!authenticated) { reply(response, 401, { code: "bad_jwt", message: "Fixture session required." }); return; }
      revokedTokens.add(ACCESS_TOKEN); reply(response, 204); return;
    }
    if (pathname === `/auth/v1/admin/users/${ADMIN_ID}` && request.method === "GET" && privileged) { reply(response, 200, { user }); return; }
    if (pathname.startsWith("/storage/v1/")) {
      if (!authenticated) { apiError(response, 401, "42501", "Fixture Admin session required."); return; }
      const objectPrefix = `/storage/v1/object/${STORAGE_BUCKET}/`;
      if (request.method === "POST" && pathname.startsWith(objectPrefix)) {
        const path = pathname.slice(objectPrefix.length);
        const match = STORAGE_PATH.exec(path);
        const contentType = String(request.headers["content-type"] || "").split(";")[0];
        if (!match || MIME_BY_EXTENSION[match[1].toLowerCase()] !== contentType || request.headers["x-upsert"] !== "false") { apiError(response, 400, "fixture_invalid_object", "Only new image assets at supported logo paths are accepted."); return; }
        if (storageObjects.has(path)) { apiError(response, 409, "Duplicate", "The resource already exists."); return; }
        const bytes = await readBytes(request, 2 * 1024 * 1024);
        if (!bytes.length) { apiError(response, 400, "fixture_empty_object", "Empty fixture upload."); return; }
        storageObjects.set(path, { bytes, contentType });
        reply(response, 200, { Id: randomUUID(), Key: `${STORAGE_BUCKET}/${path}` }); return;
      }
      if (request.method === "POST" && pathname.startsWith(signedObjectPrefix)) {
        const path = pathname.slice(signedObjectPrefix.length);
        const body = await readJson(request);
        if (!STORAGE_PATH.test(path) || !storageObjects.has(path)) { apiError(response, 404, "NoSuchKey", "The resource was not found."); return; }
        if (body.expiresIn !== 3600) { apiError(response, 400, "fixture_invalid_expiry", "Expected the supported one-hour expiry."); return; }
        const token = randomUUID();
        signedStorageTokens.set(token, { path, expiresAt: Date.now() + 3600 * 1000 });
        reply(response, 200, { signedURL: `/object/sign/${STORAGE_BUCKET}/${path}?token=${token}` }); return;
      }
      if (request.method === "DELETE" && pathname === `/storage/v1/object/${STORAGE_BUCKET}`) {
        const body = await readJson(request);
        if (!Array.isArray(body.prefixes) || !body.prefixes.length || body.prefixes.some((path) => !STORAGE_PATH.test(path))) { apiError(response, 400, "fixture_invalid_object", "Expected supported logo paths."); return; }
        const removed = body.prefixes.filter((path) => storageObjects.delete(path)).map((name) => ({ name }));
        reply(response, 200, removed); return;
      }
      apiError(response, 405, "fixture_method_not_allowed", "Unsupported fixture Storage operation."); return;
    }
    if (!pathname.startsWith("/rest/v1/")) { apiError(response, 404, "fixture_not_found", "Unsupported fixture endpoint."); return; }
    if (!authenticated && !privileged) { apiError(response, 401, "42501", "Fixture session required."); return; }
    const table = pathname.slice("/rest/v1/".length);
    if (request.method === "POST" && table === "rpc/reset_tasmi_certificate_sequence") {
      if (!authenticated || !profiles.some((profile) => profile.id === ADMIN_ID && profile.role === "admin" && profile.is_active)) { apiError(response,403,"42501","Admin required"); return; }
      const input=await readJson(request);
      if (input.p_confirmation !== "RESET NOMOR") { apiError(response,400,"22023","Confirmation required"); return; }
      if (input.p_expected_sequence !== settings.current_certificate_sequence || input.p_sequence_epoch !== settings.certificate_sequence_epoch) { apiError(response,409,"40001","Counter changed"); return; }
      settings.current_certificate_sequence=0; settings.certificate_sequence_epoch=randomUUID();
      process.stdout.write('Fixture counter reset=0\n'); reply(response,200,0); return;
    }
    if (request.method === "POST" && ["rpc/prepare_tasmi_certificate_number","rpc/commit_tasmi_certificate_print"].includes(table)) {
      if (!authenticated || !profiles.some((profile) => profile.id === ADMIN_ID && profile.role === "admin" && profile.is_active)) { apiError(response, 403, "42501", "Active fixture Admin session required."); return; }
      const input = await readJson(request);
      const keys = ["p_record_id", "p_record_updated_at", "p_settings_updated_at", "p_class_name", "p_class_color"];
      const commit=table === "rpc/commit_tasmi_certificate_print";
      if (commit) keys.push("p_request_id","p_expected_sequence","p_sequence_epoch");
      if (!input || typeof input !== "object" || Array.isArray(input)
        || Object.keys(input).length !== keys.length || Object.keys(input).some((key) => !keys.includes(key))
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.p_record_id)
        || typeof input.p_class_name !== "string" || !input.p_class_name.length || input.p_class_name.length > 100
        || typeof input.p_class_color !== "string" || !/^#[0-9a-f]{6}$/i.test(input.p_class_color)) {
        apiError(response, 400, "22023", "A valid certificate snapshot is required."); return;
      }
      const snapshot=JSON.stringify([input.p_expected_sequence,input.p_record_id,input.p_record_updated_at,input.p_settings_updated_at,input.p_class_name,input.p_class_color]);
      if (commit) {
        if (!Number.isInteger(input.p_expected_sequence) || input.p_expected_sequence<0 || typeof input.p_request_id !== 'string') { apiError(response,400,'22023','Invalid confirmation'); return; }
        if (input.p_sequence_epoch !== settings.certificate_sequence_epoch) { apiError(response,409,'40001','Reset counter'); return; }
        const receipt=printReceipts.get(input.p_request_id);
        if (receipt) {
          if (receipt.snapshot!==snapshot || receipt.epoch!==input.p_sequence_epoch) { apiError(response,400,'22023','Request mismatch'); return; }
          reply(response,200,receipt.number); return;
        }
      }
      const record = records.find((row) => row.id.toLowerCase() === input.p_record_id.toLowerCase());
      if (!record || record.status !== "telah_tertasmi") { apiError(response, 400, "22023", "A verified record is required."); return; }
      const recordRevision = revisionMicros(input.p_record_updated_at);
      const settingsRevision = revisionMicros(input.p_settings_updated_at);
      if (recordRevision === null || settingsRevision === null) { apiError(response, 400, "22023", "Original revisions are required."); return; }
      const schoolClass = classes.find((row) => row.id === record.class_id);
      if (recordRevision !== revisionMicros(record.updated_at) || settingsRevision !== revisionMicros(settings.updated_at)
        || !schoolClass || schoolClass.name !== input.p_class_name || schoolClass.color_code !== input.p_class_color) {
        apiError(response, 409, "40001", "Certificate data or settings changed. Reload the preview."); return;
      }
      if (!commit) {
        reply(response,200,[{sequence_number:String(settings.current_certificate_sequence+1),issued_at:new Date().toISOString(),certificate_number_prefix:settings.certificate_number_prefix,sequence_epoch:settings.certificate_sequence_epoch}]); return;
      }
      if (input.p_expected_sequence!==settings.current_certificate_sequence) { apiError(response,409,'40001','Counter changed'); return; }
      settings.current_certificate_sequence+=1;
      printReceipts.set(input.p_request_id,{snapshot,epoch:input.p_sequence_epoch,number:settings.current_certificate_sequence});
      process.stdout.write(`Fixture print committed=${settings.current_certificate_sequence}; receipts=${printReceipts.size}\n`);
      if (loseNextPrintResponse) { loseNextPrintResponse=false; apiError(response,500,'FETCH_ERROR','Lost response simulation'); return; }
      reply(response,200,settings.current_certificate_sequence); return;
    }
    if (request.method === "POST" && table === "rpc/swap_tasmi_schedule") {
      if (!authenticated || !profiles.some((profile) => profile.id === ADMIN_ID && profile.role === "admin" && profile.is_active)) { apiError(response, 403, "42501", "Active fixture Admin session required."); return; }
      const input = await readJson(request);
      const keys = ["p_first_id", "p_second_id", "p_first_updated_at", "p_second_updated_at"];
      if (!input || typeof input !== "object" || Array.isArray(input)
        || Object.keys(input).length !== keys.length || Object.keys(input).some((key) => !keys.includes(key))
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.p_first_id)
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.p_second_id)
        || input.p_first_id.toLowerCase() === input.p_second_id.toLowerCase()) {
        apiError(response, 400, "22023", "Select two different existing records."); return;
      }
      const first = records.find((record) => record.id.toLowerCase() === input.p_first_id.toLowerCase());
      const second = records.find((record) => record.id.toLowerCase() === input.p_second_id.toLowerCase());
      if (!first || !second) { apiError(response, 400, "22023", "Both swap records must exist."); return; }
      const firstRevision = revisionMicros(input.p_first_updated_at);
      const secondRevision = revisionMicros(input.p_second_updated_at);
      if (firstRevision === null || secondRevision === null) { apiError(response, 400, "22023", "Original revisions are required."); return; }
      if (firstRevision !== revisionMicros(first.updated_at) || secondRevision !== revisionMicros(second.updated_at)) {
        apiError(response, 409, "40001", "A selected record has changed. Reload before swapping."); return;
      }
      const nextFirst = { ...first, tasmi_date: second.tasmi_date, tasmi_time: second.tasmi_time };
      const nextSecond = { ...second, tasmi_date: first.tasmi_date, tasmi_time: first.tasmi_time };
      if ([nextFirst, nextSecond].some((record) => slotSeconds(record.tasmi_time) === null)) {
        apiError(response, 400, "22023", "A selected slot time is invalid."); return;
      }
      const remaining = records.filter((record) => record !== first && record !== second);
      if (slotsOverlap(nextFirst, nextSecond)
        || remaining.some((record) => slotsOverlap(record, nextFirst) || slotsOverlap(record, nextSecond))) {
        apiError(response, 409, "23P01", "The final schedule overlaps a 40-minute session."); return;
      }
      // Validate the full result before touching either source row: no partial swap.
      const now = revisionNow();
      Object.assign(first, { tasmi_date: nextFirst.tasmi_date, tasmi_time: nextFirst.tasmi_time, updated_at: now });
      Object.assign(second, { tasmi_date: nextSecond.tasmi_date, tasmi_time: nextSecond.tasmi_time, updated_at: now });
      process.stdout.write(`Fixture schedule swapped pair=${first.id},${second.id}; records=${records.length}\n`);
      reply(response, 200, 2); return;
    }
    if (request.method === "POST" && table === "rpc/truncate_tasmi_records") {
      if (!authenticated || !profiles.some((profile) => profile.id === ADMIN_ID && profile.role === "admin" && profile.is_active)) { apiError(response, 403, "42501", "Active fixture Admin session required."); return; }
      const input = await readJson(request);
      if (!input || typeof input !== "object" || Array.isArray(input)
        || Object.keys(input).length !== 1 || input.p_confirmation !== "HAPUS SEMUA") {
        apiError(response, 400, "22023", "Type HAPUS SEMUA exactly."); return;
      }
      const removed = records.length;
      records.splice(0, records.length);
      process.stdout.write(`Fixture Tasmi reset removed=${removed}; classes=${classes.length}; profiles=${profiles.length}; storage=${storageObjects.size}\n`);
      reply(response, 200, removed); return;
    }
    if (request.method === "POST" && table === "rpc/delete_tasmi_records_for_date") {
      if (!authenticated) { apiError(response, 403, "42501", "Fixture Admin session required."); return; }
      const input = await readJson(request);
      const date = input?.p_date;
      const validDate = typeof date === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)
        && Number.isFinite(new Date(`${date}T12:00:00Z`).getTime())
        && new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date;
      if (!input || typeof input !== "object" || Array.isArray(input)
        || Object.keys(input).some((key) => !["p_date", "p_confirmation"].includes(key))
        || !validDate || input.p_confirmation !== date) {
        apiError(response, 400, "22023", "Exact date confirmation is required."); return;
      }
      let removed = 0;
      // Iterate backwards so every row on the date is removed, regardless of page/filters.
      for (let index = records.length - 1; index >= 0; index -= 1) {
        if (records[index].tasmi_date === date) { records.splice(index, 1); removed += 1; }
      }
      process.stdout.write(`Fixture date deletion date=${date}; removed=${removed}; records=${records.length}\n`);
      reply(response, 200, removed); return;
    }
    if (["GET", "HEAD"].includes(request.method)) {
      const rows = { users_profiles: profiles, classes, system_settings: [settings], tasmi_records: records }[table];
      if (!rows) { apiError(response, 404, "fixture_not_found", "Unsupported fixture table."); return; }
      sendRows(request, response, rows, parsedUrl.searchParams); return;
    }
    if (request.method === "PATCH" && table === "tasmi_records" && authenticated) {
      const input = await readJson(request);
      const params = parsedUrl.searchParams;
      const isNamesUpdate = input && typeof input === "object" && !Array.isArray(input)
        && Object.keys(input).length === 2 && Object.hasOwn(input, "student_name") && Object.hasOwn(input, "father_name")
        && typeof input.student_name === "string" && input.student_name === input.student_name.trim()
        && input.student_name.length >= 2 && input.student_name.length <= 150
        && (input.father_name === null || (typeof input.father_name === "string" && input.father_name === input.father_name.trim() && input.father_name.length >= 1 && input.father_name.length <= 150));
      if (isNamesUpdate) {
        if (!/^eq\.[0-9a-f-]{36}$/i.test(params.get("id") || "")
          || !/^eq\.\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(params.get("updated_at") || "")
          || [...params.keys()].some((key) => !["id", "updated_at", "select"].includes(key))) {
          apiError(response, 400, "fixture_guard", "Name edits require a record ID and exact revision only."); return;
        }
        const matches = filterRows(records, params);
        for (const record of matches) Object.assign(record, { student_name: input.student_name, father_name: input.father_name, updated_at: revisionNow() });
        process.stdout.write(`Fixture name edit matched=${matches.length}; schedule, scores and verification unchanged\n`);
        if (String(request.headers.prefer).includes("return=representation")) sendRows(request, response, matches, new URLSearchParams({ select: params.get("select") || "*" }));
        else reply(response, 204);
        return;
      }
      if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== 1 || input.status !== "telah_tertasmi"
        || !/^eq\.[0-9a-f-]{36}$/.test(params.get("id") || "") || params.get("status") !== "eq.pending"
        || !/^eq\.\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(params.get("updated_at") || "")) {
        apiError(response, 400, "fixture_guard", "Only conditional status verification is supported."); return;
      }
      const matches = filterRows(records, params);
      const now = revisionNow();
      for (const record of matches) Object.assign(record, { status: "telah_tertasmi", verified_by: ADMIN_ID, verified_at: now, updated_at: now });
      process.stdout.write(`Fixture verification matched=${matches.length}; pending=${records.filter((record) => record.status === "pending").length}\n`);
      if (String(request.headers.prefer).includes("return=representation")) sendRows(request, response, matches, new URLSearchParams({ select: params.get("select") || "*" }));
      else reply(response, 204);
      return;
    }
    if (request.method === "DELETE" && table === "tasmi_records") {
      if (!authenticated) { apiError(response, 403, "42501", "Fixture Admin session required."); return; }
      const params = parsedUrl.searchParams;
      if (!/^eq\.[0-9a-f-]{36}$/i.test(params.get("id") || "")
        || !/^eq\.\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(params.get("updated_at") || "")
        || [...params.keys()].some((key) => !["id", "updated_at", "select"].includes(key))) {
        apiError(response, 400, "fixture_guard", "Only conditional single-record deletion is supported."); return;
      }
      const matches = filterRows(records, params);
      for (const record of matches) records.splice(records.indexOf(record), 1);
      process.stdout.write(`Fixture record deletion matched=${matches.length}; records=${records.length}\n`);
      if (String(request.headers.prefer).includes("return=representation")) sendRows(request, response, matches, new URLSearchParams({ select: params.get("select") || "id" }));
      else reply(response, 204);
      return;
    }
    if (request.method === "PATCH" && table === "system_settings" && authenticated) {
      const input = await readJson(request);
      const keys = Object.keys(input || {});
      const allowed = [...Object.keys(CERTIFICATE_TEXT_LIMITS), "paper_size", "certificate_color_mode", "school_logo_url", "is_input_session_active"];
      const params = parsedUrl.searchParams;
      const isSessionChange = keys.length === 1 && keys[0] === "is_input_session_active" && typeof input.is_input_session_active === "boolean";
      const isCertificateChange = keys.length >= 9 && !Object.hasOwn(input, "is_input_session_active")
        && Object.entries(CERTIFICATE_TEXT_LIMITS).every(([key, limit]) => typeof input[key] === "string" && (key === "school_tagline" || input[key].trim().length > 0) && input[key].length <= limit && !/[\u0000-\u001f\u007f]/.test(input[key]))
        && /^\/[^()\u0000-\u001f\u007f]+\/$/.test(input.certificate_number_prefix)
        && input.certificate_number_prefix.replaceAll("/", "").trim().length > 0
        && input.certificate_number_prefix === input.certificate_number_prefix.trim()
        && ["A4", "F4"].includes(input.paper_size)
        && ["rgb", "cmyk"].includes(input.certificate_color_mode)
        && (!Object.hasOwn(input, "school_logo_url") || input.school_logo_url === null || STORAGE_PATH.test(input.school_logo_url));
      if (!input || typeof input !== "object" || Array.isArray(input) || !keys.length || keys.some((key) => !allowed.includes(key))
        || (!isSessionChange && !isCertificateChange) || params.get("id") !== "eq.1"
        || (!isSessionChange && !/^eq\.\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(params.get("updated_at") || ""))) {
        apiError(response, 400, "fixture_guard", "Only validated conditional certificate settings or input-session updates are supported."); return;
      }
      const matches = filterRows([settings], params);
      if (matches.length) Object.assign(settings, input, { updated_at: revisionNow() });
      process.stdout.write(`Fixture settings saved=${Boolean(matches.length)}; logo=${Boolean(settings.school_logo_url)}; paper=${settings.paper_size}\n`);
      if (String(request.headers.prefer).includes("return=representation")) sendRows(request, response, matches, new URLSearchParams({ select: params.get("select") || "*" }));
      else reply(response, 204);
      return;
    }
    apiError(response, 405, "fixture_method_not_allowed", "This fixture permits reads, local assets, conditional settings, verification, certificate numbering, confirmed record deletion, atomic schedule swaps, and confirmed Tasmi reset only.");
  } catch (error) { apiError(response, error?.message === "body_too_large" ? 413 : 400, "fixture_bad_request", "Invalid fixture request."); }
});
server.requestTimeout = 10_000;
server.headersTimeout = 10_000;
const control = createInterface({ input: process.stdin });
server.on("error", (error) => { process.stderr.write(`Fixture failed: ${error.code || "server_error"}\n`); process.exitCode = 1; control.close(); });
server.listen(PORT, HOST, () => process.stdout.write(`Admin QA fixture ready at ${URL_BASE}; records=${records.length}; memory only, no hosted calls.\n`));
control.on("line", (line) => {
  try {
    const value = JSON.parse(line);
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 1) throw new Error("invalid_control");
    if (value.seedSwapPair === true) {
      const pair = [
        { id: "90000000-0000-4000-8000-000000000001", student_name: "Siswa Tukar A", tasmi_date: "2031-01-01", tasmi_time: "08:00:00", status: "pending" },
        { id: "90000000-0000-4000-8000-000000000002", student_name: "Siswa Tukar B", tasmi_date: "2031-01-02", tasmi_time: "10:00:00", status: "telah_tertasmi" },
      ];
      for (const [index, record] of pair.entries()) {
        if (records.some((existing) => existing.id === record.id)) continue;
        const verified = record.status === "telah_tertasmi";
        records.push({
          ...structuredClone(certificateBaseline), ...record, father_name: null, class_id: classes[index].id, teacher_id: profiles[index + 1].id,
          verified_by: verified ? ADMIN_ID : null, verified_at: verified ? CREATED_AT : null,
          created_at: CREATED_AT, updated_at: CREATED_AT,
        });
      }
      process.stdout.write(`Fixture swap pair: A=${pair[0].id} (2031-01-01 08:00), B=${pair[1].id} (2031-01-02 10:00); records=${records.length}\n`);
      return;
    }
    if (value.seedBulkDate === true) {
      // Idempotent: after deletion this control can seed the date again without duplicating existing rows.
      for (let index = 0; index < 25; index += 1) {
        const id = `80000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
        if (records.some((record) => record.id === id)) continue;
        const minutes = 7 * 60 + index * 40;
        const verified = index % 2 === 0;
        records.push({
          ...structuredClone(certificateBaseline), id, student_name: `Siswa Hapus Tanggal ${String(index + 1).padStart(2, "0")}`, father_name: null,
          tasmi_date: "2030-01-01", tasmi_time: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`,
          class_id: classes[index % classes.length].id, teacher_id: profiles[1 + index % 3].id,
          status: verified ? "telah_tertasmi" : "pending", verified_by: verified ? ADMIN_ID : null,
          verified_at: verified ? CREATED_AT : null, created_at: CREATED_AT, updated_at: CREATED_AT,
        });
      }
      process.stdout.write(`Fixture bulk-delete date=2030-01-01; dateRows=${records.filter((record) => record.tasmi_date === "2030-01-01").length}; records=${records.length}\n`);
      return;
    }
    if (value.changeSettings === true) {
      settings.certificate_city = settings.certificate_city === "Bandar Lampung" ? "Bandar Lampung (diperbarui)" : "Bandar Lampung";
      settings.updated_at = revisionNow();
      process.stdout.write("Fixture settings edit simulated=true\n");
      return;
    }
    if (value.certificateStress === true || value.restoreCertificate === true || value.fatherStress === true) {
      const certificate = records.find((record) => record.id === certificateBaseline.id);
      if (!certificate) throw new Error("certificate_missing");
      if (value.fatherStress === true) {
        Object.assign(certificate, { father_name: "W".repeat(150), updated_at: revisionNow() });
      } else if (value.certificateStress === true) {
        Object.assign(certificate, { student_name: "W".repeat(150), juz_details: Array.from({ length: 30 }, (_, index) => index + 1), updated_at: revisionNow() });
      } else {
        Object.assign(certificate, structuredClone(certificateBaseline), { updated_at: revisionNow() });
      }
      process.stdout.write(`Fixture certificate stress=${value.certificateStress === true}; fatherStress=${value.fatherStress === true}; nameLength=${certificate.student_name.length}; juz=${certificate.juz_details.length}\n`);
      return;
    }
    if (value.losePrintResponse === true) { loseNextPrintResponse=true; process.stdout.write('Next print response will be ambiguous\n'); return; }
    if (value.changePending !== true) throw new Error("invalid_control");
    const pending = records.find((record) => record.status === "pending");
    if (pending) { pending.student_name += " (diperbarui)"; pending.updated_at = revisionNow(); }
    process.stdout.write(`Fixture edit simulated=${Boolean(pending)}; records=${records.length}\n`);
  } catch { process.stdout.write("Fixture control rejected: use {\"changePending\":true}, {\"changeSettings\":true}, {\"certificateStress\":true}, {\"fatherStress\":true}, {\"restoreCertificate\":true}, {\"seedBulkDate\":true}, or {\"seedSwapPair\":true}.\n"); }
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { control.close(); server.close(() => process.exit(0)); server.closeAllConnections(); });
