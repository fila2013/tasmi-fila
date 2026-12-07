/**
 * Browser-QA fixture only. Never a production Supabase replacement.
 * Usage: node scripts/preview-guru-fixture.mjs
 * Run a separate Next dev process with inherited environment overrides:
 * NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fixture_only
 * SUPABASE_SECRET_KEY=sb_secret_fixture_only
 * Login: guru.fixture@example.test / Fixture-only-123
 * Send one JSON line to stdin to change this process's in-memory fixture:
 * {"sessionActive":false}, {"classActive":false} (the first class only),
 * {"scheduleError":true} to simulate an unavailable global schedule,
 * {"scheduleDelay":true} to delay schedule RPC responses by 1.5 seconds,
 * or {"bookingRace":true} to simulate another Guru taking the next submitted slot.
 * {"seedDashboard":true} adds five own records and one other-owner row for dashboard QA.
 * No env files are read, no outbound requests are made, and no data is persisted.
 */
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";

const HOST = "127.0.0.1";
const PORT = 54329;
const URL_BASE = `http://${HOST}:${PORT}`;
const PUBLIC_KEY = "sb_publishable_fixture_only";
const SECRET_KEY = "sb_secret_fixture_only";
const FIXTURE_EMAIL = "guru.fixture@example.test";
const FIXTURE_PASSWORD = "Fixture-only-123";
const TEACHER_ID = "10000000-0000-4000-8000-000000000001";
const REFRESH_TOKEN = "fixture-refresh-token-local-only";
const CREATED_AT = "2026-10-23T00:00:00.000Z";
const EXPIRES_AT = 4102444800;
const jwtPart = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const ACCESS_TOKEN = `${jwtPart({ alg: "HS256", typ: "JWT" })}.${jwtPart({
  iss: `${URL_BASE}/auth/v1`, sub: TEACHER_ID, aud: "authenticated", role: "authenticated",
  iat: 1792713600, exp: EXPIRES_AT, email: FIXTURE_EMAIL,
  session_id: "10000000-0000-4000-8000-000000000002", aal: "aal1", amr: [{ method: "password", timestamp: 1792713600 }],
})}.${Buffer.from("fixture-only-not-a-real-signature").toString("base64url")}`;

const user = {
  id: TEACHER_ID, aud: "authenticated", role: "authenticated", email: FIXTURE_EMAIL,
  email_confirmed_at: CREATED_AT, confirmed_at: CREATED_AT, phone: "", created_at: CREATED_AT,
  updated_at: CREATED_AT, last_sign_in_at: CREATED_AT, is_anonymous: false,
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { full_name: "Guru Fixture Lokal" }, identities: [],
};
const profile = {
  id: TEACHER_ID, full_name: "Guru Fixture Lokal", username: "guru.fixture", role: "guru",
  is_active: true, created_at: CREATED_AT, updated_at: CREATED_AT,
};
const classes = [
  { id: "20000000-0000-4000-8000-000000000001", name: "Kelas 1", color_code: "#0e7b28", is_active: true },
  { id: "20000000-0000-4000-8000-000000000002", name: "Kelas 2", color_code: "#2c389a", is_active: true },
  { id: "20000000-0000-4000-8000-000000000003", name: "Kelas 3", color_code: "#b63333", is_active: true },
  { id: "20000000-0000-4000-8000-000000000004", name: "Kelas Arsip", color_code: "#49501f", is_active: false },
].map((schoolClass) => ({ ...schoolClass, created_at: CREATED_AT, updated_at: CREATED_AT }));
const settings = { id: 1, is_input_session_active: true, updated_at: CREATED_AT };
const records = [];
const revokedTokens = new Set();
let scheduleError = false;
let scheduleDelay = false;
let bookingRace = false;

// Schedule examples are separate from submitted records: existing dashboard/input QA
// still begins with zero records, while the global read-only RPC spans several Gurus.
const todayParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
}).formatToParts(new Date());
const todayPart = (type) => todayParts.find((part) => part.type === type).value;
const scheduleToday = `${todayPart("year")}-${todayPart("month")}-${todayPart("day")}`;
function scheduleDay(offset) {
  const date = new Date(`${scheduleToday}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
const scheduleTomorrow = scheduleDay(1);
const scheduleYesterday = scheduleDay(-1);
function scheduleExample(index, date, time, student, schoolClass, teacher, status = "pending", father = null) {
  return {
    id: `70000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    tasmi_date: date, tasmi_time: time, student_name: student,
    class_name: schoolClass.name, class_color: schoolClass.color_code,
    teacher_name: teacher, status, father_name: father,
  };
}
const scheduleExamples = [
  scheduleExample(1, scheduleToday, "10:20:00", "Zahra Aisyah", classes[1], "Ustazah Salma", "telah_tertasmi", "Hasan"),
  scheduleExample(2, scheduleToday, "08:00:00", "Ali Fathurrahman", classes[0], profile.full_name, "pending", "Abdullah"),
  scheduleExample(3, scheduleToday, "09:10:00", "Yusuf Ibrahim", classes[3], "Ustaz Hasan (Arsip)"),
  scheduleExample(4, scheduleTomorrow, "10:00:00", "Maryam Az Zahra", classes[2], "Ustazah Salma"),
  scheduleExample(5, scheduleTomorrow, "07:30:00", "Ahmad Rayyan", classes[0], profile.full_name),
  scheduleExample(6, scheduleYesterday, "08:40:00", "Fatimah Naila", classes[1], "Ustaz Hasan (Arsip)", "telah_tertasmi"),
  ...Array.from({ length: 51 }, (_, index) => {
    const minutes = 7 * 60 + (50 - index) * 5;
    const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`;
    return scheduleExample(100 + index, "2026-11-01", time, `Siswa Pagination ${String(51 - index).padStart(2, "0")}`, classes[index % 3], index % 2 ? profile.full_name : "Ustazah Salma");
  }),
];

function globalSchedule(date) {
  const inserted = records.map((record) => {
    const schoolClass = classes.find((item) => item.id === record.class_id);
    return { ...record, class_name: schoolClass.name, class_color: schoolClass.color_code, teacher_name: profile.full_name };
  });
  return [...scheduleExamples, ...inserted].filter((row) => row.tasmi_date === date).map((row) => ({
    id: row.id, tasmi_date: row.tasmi_date, tasmi_time: row.tasmi_time,
    student_name: row.student_name, class_name: row.class_name,
    class_color: row.class_color, teacher_name: row.teacher_name, father_name: row.father_name ?? null,
  }));
}

function secondsOfDay(time) {
  const [hours, minutes, seconds = "0"] = time.split(":");
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

function slotConflicts(input) {
  const start = secondsOfDay(input.tasmi_time);
  // Half-open intervals: starts exactly 40 minutes apart are allowed. Existing
  // legacy times and verified rows remain blockers even if not five-minute aligned.
  return globalSchedule(input.tasmi_date).some((row) => Math.abs(start - secondsOfDay(row.tasmi_time)) < 40 * 60);
}

function reply(response, status, body, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
  response.end(status === 204 ? undefined : JSON.stringify(body));
}

function apiError(response, status, code, message) {
  reply(response, status, { code, message, details: null, hint: null });
}

async function readJson(request) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 64 * 1024) throw new Error("body_too_large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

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
    if (select[index] === "," && depth === 0) {
      parts.push(select.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(select.slice(start).trim());
  return parts;
}

function project(row, select = "*") {
  if (select === "*") return { ...row };
  const result = {};
  for (const column of splitColumns(select)) {
    if (column === "*") { Object.assign(result, row); continue; }
    const nested = /^(([^:]+):)?classes(?:!\w+)?\((.*)\)$/.exec(column);
    if (nested) {
      const schoolClass = classes.find((item) => item.id === row.class_id);
      result[nested[2] || "classes"] = schoolClass ? project(schoolClass, nested[3]) : null;
    } else if (Object.hasOwn(row, column)) result[column] = row[column];
  }
  return result;
}

function filterRows(rows, params) {
  return rows.filter((row) => {
    for (const [key, filter] of params) {
      if (!["id", "username", "teacher_id", "class_id", "status", "is_active", "tasmi_date"].includes(key)) continue;
      if (filter.startsWith("eq.") && String(row[key]) !== filter.slice(3)) return false;
      if (filter.startsWith("neq.") && String(row[key]) === filter.slice(4)) return false;
    }
    return true;
  });
}

function sendRows(request, response, rows, params, status = 200) {
  let selected = filterRows(rows, params);
  const total = selected.length;
  const order = params.get("order");
  if (order) {
    const ordering = order.split(",").map((item) => item.split("."));
    selected = [...selected].sort((left, right) => {
      for (const [field, direction] of ordering) {
        const difference = String(left[field]).localeCompare(String(right[field])) * (direction === "desc" ? -1 : 1);
        if (difference) return difference;
      }
      return 0;
    });
  }
  const offset = Math.max(0, Number(params.get("offset")) || 0);
  const limit = Math.max(0, Number(params.get("limit")) || selected.length);
  selected = selected.slice(offset, offset + limit).map((row) => project(row, params.get("select") || "*"));
  const range = selected.length ? `${offset}-${offset + selected.length - 1}/${total}` : `*/${total}`;
  const headers = { "Content-Range": range, "Range-Unit": "items", "Access-Control-Expose-Headers": "Content-Range" };
  if (request.method === "HEAD") { response.writeHead(status, headers); response.end(); return; }
  if (String(request.headers.accept).includes("application/vnd.pgrst.object+json")) {
    if (selected.length !== 1) { apiError(response, 406, "PGRST116", "JSON object requested, multiple (or no) rows returned"); return; }
    reply(response, status, selected[0], headers);
    return;
  }
  reply(response, status, selected, headers);
}

function validRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const allowed = ["student_name", "father_name", "class_id", "tasmi_date", "tasmi_time", "is_mutqin", "juz_details", "score_fashohah", "score_tajwid", "score_kelancaran", "score_kompilasi", "teacher_id", "status"];
  if (Object.keys(value).some((key) => !allowed.includes(key))) return false;
  const scores = [value.score_fashohah, value.score_tajwid, value.score_kelancaran, value.score_kompilasi];
  const juz = value.juz_details;
  const parsedDate = typeof value.tasmi_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.tasmi_date)
    ? new Date(`${value.tasmi_date}T00:00:00.000Z`) : null;
  const validDate = parsedDate && Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value.tasmi_date;
  return typeof value.student_name === "string" && value.student_name.trim().length >= 1 && value.student_name.length <= 150
    && (value.father_name == null || (typeof value.father_name === "string" && value.father_name.trim().length <= 150))
    && validDate && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.tasmi_time)
    && Number(value.tasmi_time.slice(3, 5)) % 5 === 0
    && typeof value.is_mutqin === "boolean" && Array.isArray(juz) && juz.length >= 1 && juz.length <= 30
    && (value.is_mutqin || juz.length === 1) && new Set(juz).size === juz.length
    && juz.every((item) => Number.isInteger(item) && item >= 1 && item <= 30)
    && scores.every((score) => Number.isInteger(score) && score >= 86 && score <= 95);
}

const server = createServer(async (request, response) => {
  try {
    const host = request.headers.host;
    if (host !== `${HOST}:${PORT}` && host !== `localhost:${PORT}`) { apiError(response, 403, "fixture_local_only", "Loopback fixture only."); return; }
    const origin = request.headers.origin;
    if (origin && !isLocalOrigin(origin)) { apiError(response, 403, "fixture_local_only", "Loopback origins only."); return; }
    if (origin) response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info, prefer, accept, range, x-supabase-api-version");
    response.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
    if (request.method === "OPTIONS") { reply(response, 204); return; }
    if (![PUBLIC_KEY, SECRET_KEY].includes(request.headers.apikey)) { apiError(response, 401, "invalid_api_key", "Fixture API key required."); return; }
    const parsedUrl = new URL(request.url, URL_BASE);
    const pathname = parsedUrl.pathname;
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
      reply(response, 200, { access_token: ACCESS_TOKEN, token_type: "bearer", expires_in: EXPIRES_AT - Math.floor(Date.now() / 1000), expires_at: EXPIRES_AT, refresh_token: REFRESH_TOKEN, user });
      return;
    }
    if (pathname === "/auth/v1/user" && request.method === "GET") {
      if (!authenticated) { reply(response, 401, { code: "bad_jwt", message: "Fixture session required." }); return; }
      reply(response, 200, user); return;
    }
    if (pathname === "/auth/v1/logout" && request.method === "POST") {
      if (!authenticated) { reply(response, 401, { code: "bad_jwt", message: "Fixture session required." }); return; }
      revokedTokens.add(ACCESS_TOKEN);
      reply(response, 204); return;
    }
    if (pathname === `/auth/v1/admin/users/${TEACHER_ID}` && request.method === "GET" && privileged) {
      reply(response, 200, { user }); return;
    }
    if (!pathname.startsWith("/rest/v1/")) { apiError(response, 404, "fixture_not_found", "Unsupported fixture endpoint."); return; }
    if (!authenticated && !privileged) { apiError(response, 401, "42501", "Fixture session required."); return; }
    const table = pathname.slice("/rest/v1/".length);
    if (request.method === "POST" && table === "rpc/get_global_tasmi_schedule") {
      if (!authenticated || !profile.is_active || profile.role !== "guru") {
        apiError(response, 403, "42501", "Only active Guru accounts can read the global schedule."); return;
      }
      const input = await readJson(request);
      const date = input?.p_date;
      const validDate = typeof date === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)
        && Number.isFinite(new Date(`${date}T12:00:00Z`).getTime())
        && new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date;
      if (!input || Array.isArray(input) || Object.keys(input).some((key) => key !== "p_date") || !validDate) {
        apiError(response, 400, "22023", "A valid schedule date is required."); return;
      }
      if (scheduleError) { apiError(response, 503, "fixture_schedule_unavailable", "Schedule unavailable for QA."); return; }
      if (scheduleDelay) await new Promise((resolve) => setTimeout(resolve, 1500));
      const params = new URLSearchParams(parsedUrl.searchParams);
      if (!params.has("order")) params.set("order", "tasmi_date.asc,tasmi_time.asc,id.asc");
      sendRows(request, response, globalSchedule(date), params); return;
    }
    if (["GET", "HEAD"].includes(request.method)) {
      const rows = { users_profiles: [profile], classes, system_settings: [settings], tasmi_records: records }[table];
      if (!rows) { apiError(response, 404, "fixture_not_found", "Unsupported fixture table."); return; }
      sendRows(request, response, rows, parsedUrl.searchParams); return;
    }
    if (request.method === "POST" && table === "tasmi_records" && authenticated) {
      if (records.length >= 1000) { apiError(response, 429, "fixture_limit", "Restart the local fixture after 1000 records."); return; }
      const input = await readJson(request);
      if (Array.isArray(input)) { apiError(response, 400, "fixture_single_insert", "Fixture supports one record per request."); return; }
      if (!settings.is_input_session_active || input.teacher_id !== TEACHER_ID || input.status !== "pending" || input.verified_by != null || input.verified_at != null) {
        apiError(response, 403, "42501", "Fixture RLS denied this insert."); return;
      }
      if (!classes.some((schoolClass) => schoolClass.id === input.class_id && schoolClass.is_active) || !validRecord(input)) {
        apiError(response, 400, "23514", "Fixture record constraints failed."); return;
      }
      if (bookingRace) {
        bookingRace = false;
        const schoolClass = classes.find((item) => item.id === input.class_id);
        scheduleExamples.push({
          id: randomUUID(), tasmi_date: input.tasmi_date, tasmi_time: input.tasmi_time,
          student_name: "Siswa Booking Serentak", class_name: schoolClass.name,
          class_color: schoolClass.color_code, teacher_name: "Guru Booking Serentak", status: "pending",
        });
        process.stdout.write("Fixture competing booking inserted; next submitted slot must be rejected.\n");
      }
      if (slotConflicts(input)) {
        apiError(response, 409, "23P01", "Jadwal bentrok. Jam tersebut masih dalam sesi Tasmi' siswa lain (jeda 40 menit)"); return;
      }
      const record = { ...input, father_name: typeof input.father_name === "string" ? input.father_name.trim() || null : null,
        id: randomUUID(), verified_at: null, verified_by: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      records.push(record);
      const prefer = String(request.headers.prefer);
      if (prefer.includes("return=representation")) sendRows(request, response, [record], parsedUrl.searchParams, 201);
      else reply(response, 201, null);
      process.stdout.write(`Fixture insert accepted; records=${records.length}\n`);
      return;
    }
    apiError(response, 405, "fixture_method_not_allowed", "This fixture supports read-only tables and Tasmi inserts only.");
  } catch (error) {
    apiError(response, error?.message === "body_too_large" ? 413 : 400, "fixture_bad_request", "Invalid fixture request.");
  }
});

server.requestTimeout = 10_000;
server.headersTimeout = 10_000;
server.on("error", (error) => {
  process.stderr.write(`Fixture failed: ${error.code || "server_error"}\n`);
  process.exitCode = 1;
  control.close();
});
server.listen(PORT, HOST, () => process.stdout.write(`Guru QA fixture ready at ${URL_BASE}; memory only, no hosted calls.\nSchedule: today=${scheduleToday}, tomorrow=${scheduleTomorrow}, past=${scheduleYesterday}; pagination=2026-11-01 (51 rows), empty=2026-12-31.\n`));

const control = createInterface({ input: process.stdin });
control.on("line", (line) => {
  try {
    const value = JSON.parse(line);
    if (!value || typeof value !== "object" || Array.isArray(value)
      || Object.keys(value).some((key) => !["sessionActive", "classActive", "scheduleError", "scheduleDelay", "bookingRace", "seedDashboard"].includes(key))
      || Object.values(value).some((item) => typeof item !== "boolean")) throw new Error("invalid_control");
    if (Object.hasOwn(value, "sessionActive")) settings.is_input_session_active = value.sessionActive;
    if (Object.hasOwn(value, "classActive")) classes[0].is_active = value.classActive;
    if (Object.hasOwn(value, "scheduleError")) scheduleError = value.scheduleError;
    if (Object.hasOwn(value, "scheduleDelay")) scheduleDelay = value.scheduleDelay;
    if (Object.hasOwn(value, "bookingRace")) bookingRace = value.bookingRace;
    if (value.seedDashboard === true) {
      for (let index = 0; index < 6; index += 1) {
        const id = `81000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
        if (records.some((row) => row.id === id)) continue;
        const verified = index % 2 === 1;
        const timestamp = `2026-12-07T03:${String(59 - index).padStart(2, "0")}:00.000Z`;
        records.push({
          id, student_name: index === 5 ? "Siswa Guru Lain (Tidak Boleh Tampil)" : ["Ahmad Hafizh", "Maryam Azzahra", "Muhammad Rayyan Fathurrahman Abdullah", "Aisyah Humaira", "Zaid Abdurrahman"][index],
          father_name: null, class_id: classes[index % 3].id, teacher_id: index === 5 ? "10000000-0000-4000-8000-000000000099" : TEACHER_ID,
          tasmi_date: `2026-12-${String(7 - index).padStart(2, "0")}`, tasmi_time: "08:00:00",
          juz_details: index === 1 ? [28,29,30] : [30], is_mutqin: index === 1,
          score_fashohah: 86 + index, score_tajwid: 89 + index, score_kelancaran: 95 - index, score_kompilasi: 92 - index,
          status: verified ? "telah_tertasmi" : "pending", verified_at: verified ? timestamp : null, verified_by: verified ? "10000000-0000-4000-8000-000000000098" : null,
          created_at: timestamp, updated_at: timestamp,
        });
      }
    }
    process.stdout.write(`Fixture state: sessionActive=${settings.is_input_session_active}, class1Active=${classes[0].is_active}, scheduleError=${scheduleError}, scheduleDelay=${scheduleDelay}, bookingRace=${bookingRace}, records=${records.length}\n`);
  } catch { process.stdout.write("Fixture control rejected: use only boolean sessionActive/classActive/scheduleError/scheduleDelay/bookingRace/seedDashboard JSON.\n"); }
});

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
  control.close();
  server.close(() => process.exit(0));
  server.closeAllConnections();
});
