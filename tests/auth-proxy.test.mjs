import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { updateSession } from "../src/lib/supabase/proxy.ts";
import { config } from "../src/proxy.ts";

// This process uses a fake client throughout. No credentials are read from disk
// and no request is ever sent to the user's Supabase project.
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://phase-two-tests.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "unit-test-public-key";

const userId = "10000000-0000-4000-8000-000000000002";
const validUser = { id: userId, user_metadata: { role: "guru" } };

function fixture({
  user = null,
  profile = null,
  authError = null,
  profileError = null,
  authThrows = false,
  profileThrows = false,
  refreshes = [],
} = {}) {
  const calls = { getUser: 0, from: [], select: [], eq: [], factories: [], incomingCookies: [] };
  const createSupabase = (url, key, options) => {
    calls.factories.push({ url, key, options });
    calls.incomingCookies.push(options.cookies.getAll());
    return {
      auth: {
        async getUser() {
          calls.getUser += 1;
          for (const refresh of refreshes) {
            await options.cookies.setAll(refresh.cookies, refresh.headers ?? {});
          }
          if (authThrows) throw new Error("Simulated Auth network failure");
          return { data: { user }, error: authError };
        },
      },
      from(table) {
        calls.from.push(table);
        return {
          select(columns) {
            calls.select.push(columns);
            return {
              eq(column, value) {
                calls.eq.push({ column, value });
                return {
                  async maybeSingle() {
                    if (profileThrows) throw new Error("Simulated database network failure");
                    return { data: profile, error: profileError };
                  },
                };
              },
            };
          },
        };
      },
    };
  };
  return { createSupabase, calls };
}

async function run(path, options = {}, requestOptions = {}) {
  const client = fixture(options);
  const request = new NextRequest(`https://tasmi.example${path}`, requestOptions);
  const response = await updateSession(request, client.createSupabase);
  return { request, response, calls: client.calls };
}

function assertLocation(response, pathname, search = "") {
  assert.equal(response.status, 307);
  assert.equal(response.headers.get("location"), `https://tasmi.example${pathname}${search}`);
}

function assertNoStore(response) {
  assert.match(response.headers.get("cache-control"), /private/);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.equal(response.headers.get("pragma"), "no-cache");
  assert.equal(response.headers.get("expires"), "0");
}

test("proxy matcher protects both roots and every child path, including extension-bearing URLs", () => {
  for (const url of ["/", "/login", "/admin", "/admin/", "/admin/users/deep", "/admin/report.csv", "/admin/photo.png", "/guru", "/guru/input", "/guru/private.json"]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), true, url);
  }
  for (const url of ["/public", "/administrator", "/guruku", "/favicon.ico", "/_next/static/chunk.js", "/_next/image"]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), false, url);
  }
});

test("anonymous requests to admin and guru routes redirect to local login with no cache", async () => {
  for (const path of ["/admin", "/admin/users/details", "/guru", "/guru/input"]) {
    const { response, calls } = await run(path);
    assertLocation(response, "/login");
    assertNoStore(response);
    assert.equal(calls.getUser, 1);
    assert.equal(calls.from.length, 0);
  }
});

test("active roles may access only their own dashboard hierarchy", async () => {
  for (const role of ["admin", "guru"]) {
    const allowed = await run(`/${role}/deep/route`, { user: validUser, profile: { role, is_active: true } });
    assert.equal(allowed.response.status, 200);
    assert.equal(allowed.response.headers.get("x-middleware-next"), "1");
    assertNoStore(allowed.response);
    const opposite = role === "admin" ? "guru" : "admin";
    const denied = await run(`/${opposite}/deep/route`, { user: validUser, profile: { role, is_active: true } });
    assertLocation(denied.response, `/${role}`);
  }
});

test("authorization always fetches the current database profile using the validated Auth user ID", async () => {
  const { calls } = await run("/guru", { user: validUser, profile: { role: "guru", is_active: true } });
  assert.deepEqual(calls.from, ["users_profiles"]);
  assert.deepEqual(calls.select, ["role, is_active"]);
  assert.deepEqual(calls.eq, [{ column: "id", value: userId }]);
  assert.equal(calls.getUser, 1);
});

test("inactive, unprofiled, unknown, and malformed roles cannot enter either dashboard", async () => {
  for (const profile of [null, { role: "admin", is_active: false }, { role: "guru", is_active: false }, { role: "admin", is_active: "true" }, { role: "superadmin", is_active: true }]) {
    for (const path of ["/admin/users", "/guru/input"]) {
      const { response } = await run(path, { user: validUser, profile });
      assertLocation(response, "/login", "?notice=account_unavailable");
      assertNoStore(response);
    }
  }
});

test("user_metadata role never grants admin privileges or bypasses a missing profile", async () => {
  const spoofed = { id: userId, user_metadata: { role: "admin", is_active: true } };
  const guru = await run("/admin/users", { user: spoofed, profile: { role: "guru", is_active: true } });
  assertLocation(guru.response, "/guru");
  const noProfile = await run("/admin/users", { user: spoofed });
  assertLocation(noProfile.response, "/login", "?notice=account_unavailable");
});

test("Auth errors reject even a returned user and never query its profile", async () => {
  const { response, calls } = await run("/admin", {
    user: validUser, profile: { role: "admin", is_active: true }, authError: { message: "Invalid or revoked token" },
  });
  assertLocation(response, "/login");
  assert.equal(calls.from.length, 0);
  assertNoStore(response);
});

test("Auth and database network errors fail closed", async () => {
  const authFailure = await run("/admin", { authThrows: true });
  assertLocation(authFailure.response, "/login");
  const databaseFailure = await run("/admin", { user: validUser, profileThrows: true });
  assertLocation(databaseFailure.response, "/login", "?notice=account_unavailable");
  assertNoStore(authFailure.response);
  assertNoStore(databaseFailure.response);
});

test("database query errors never authorize a returned admin profile", async () => {
  const { response } = await run("/admin", {
    user: validUser, profile: { role: "admin", is_active: true }, profileError: { code: "PGRST205" },
  });
  assertLocation(response, "/login", "?notice=account_unavailable");
});

test("root and login GET route to the appropriate fixed dashboard or login", async () => {
  assertLocation((await run("/")).response, "/login");
  assert.equal((await run("/login")).response.status, 200);
  for (const role of ["admin", "guru"]) {
    for (const path of ["/", "/login"]) {
      assertLocation((await run(path, { user: validUser, profile: { role, is_active: true } })).response, `/${role}`);
    }
  }
});

test("login POST reaches its Server Action even when an authenticated old session exists", async () => {
  for (const profile of [null, { role: "admin", is_active: true }, { role: "guru", is_active: true }]) {
    const { response } = await run("/login", { user: validUser, profile }, { method: "POST" });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("location"), null);
    assertNoStore(response);
  }
});

test("redirects strip arbitrary query values and never follow external return destinations", async () => {
  for (const query of ["?next=https://evil.example/steal", "?redirect=//evil.example", "?returnTo=%2F%2Fevil.example&notice=evil"]) {
    assertLocation((await run(`/admin/users${query}`)).response, "/login");
    const { response } = await run(`/login${query}`, { user: validUser, profile: { role: "admin", is_active: true } });
    assertLocation(response, "/admin");
  }
  const publicPath = await run("/unknown?next=https://evil.example");
  assert.equal(publicPath.response.status, 200);
  assert.equal(publicPath.response.headers.get("location"), null);
});

test("refresh cookies and options survive on both an allowed response and a redirect", async () => {
  for (const path of ["/guru/input", "/admin/users"]) {
    const { response } = await run(path, {
      user: validUser, profile: { role: "guru", is_active: true },
      refreshes: [{ cookies: [{ name: "sb-session", value: "fresh-token", options: { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 3600 } }] }],
    });
    const cookie = response.cookies.get("sb-session");
    assert.equal(cookie.value, "fresh-token");
    assert.equal(cookie.path, "/");
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, "lax");
    assert.equal(cookie.secure, true);
    assert.equal(cookie.maxAge, 3600);
    assertNoStore(response);
  }
});

test("invalid sessions retain cookie removals on the redirect to login", async () => {
  const { response } = await run("/admin/users", {
    authError: { message: "Expired refresh token" },
    refreshes: [{ cookies: [{ name: "sb-session", value: "", options: { path: "/", maxAge: 0 } }] }],
  }, { headers: { cookie: "sb-session=expired" } });
  assertLocation(response, "/login");
  assert.equal(response.cookies.get("sb-session").value, "");
  assert.equal(response.cookies.get("sb-session").maxAge, 0);
  assertNoStore(response);
});

test("sequential cookie writes retain earlier chunks and apply later changes", async () => {
  const { response } = await run("/guru", {
    user: validUser, profile: { role: "guru", is_active: true },
    refreshes: [
      { cookies: [{ name: "sb-chunk.0", value: "first", options: { path: "/", httpOnly: true } }, { name: "sb-old", value: "expired", options: { path: "/" } }], headers: { "Cache-Control": "private, no-store", Pragma: "no-cache", Expires: "0" } },
      { cookies: [{ name: "sb-chunk.1", value: "second", options: { path: "/", httpOnly: true } }, { name: "sb-old", value: "", options: { path: "/", maxAge: 0 } }] },
    ],
  });
  assert.equal(response.cookies.get("sb-chunk.0").value, "first");
  assert.equal(response.cookies.get("sb-chunk.0").httpOnly, true);
  assert.equal(response.cookies.get("sb-chunk.1").value, "second");
  assert.equal(response.cookies.get("sb-old").value, "");
  assert.equal(response.cookies.get("sb-old").maxAge, 0);
  assertNoStore(response);
});

test("refreshed request cookies are forwarded to downstream Server Components", async () => {
  const { request, response, calls } = await run("/guru", {
    user: validUser, profile: { role: "guru", is_active: true },
    refreshes: [{ cookies: [{ name: "sb-session", value: "fresh", options: { path: "/" } }] }],
  }, { headers: { cookie: "sb-session=stale; preference=keep" } });
  assert.deepEqual(calls.incomingCookies[0], [{ name: "sb-session", value: "stale" }, { name: "preference", value: "keep" }]);
  assert.equal(request.cookies.get("sb-session").value, "fresh");
  assert.equal(request.cookies.get("preference").value, "keep");
  assert.match(response.headers.get("x-middleware-request-cookie"), /sb-session=fresh/);
  assert.match(response.headers.get("x-middleware-request-cookie"), /preference=keep/);
});

test("cookie defaults use the root path, lax SameSite, and production-aware Secure", async () => {
  const { calls } = await run("/login");
  assert.equal(calls.factories.length, 1);
  assert.equal(calls.factories[0].options.cookieOptions.path, "/");
  assert.equal(calls.factories[0].options.cookieOptions.sameSite, "lax");
  assert.equal(calls.factories[0].options.cookieOptions.secure, process.env.NODE_ENV === "production");
});
