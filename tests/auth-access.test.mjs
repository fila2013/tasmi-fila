import assert from "node:assert/strict";
import test from "node:test";
import { getActiveRole, getDashboardPath, getProtectedRole, getRouteRedirect } from "../src/lib/auth/access.ts";
import { loginSchema } from "../src/lib/auth/validation.ts";

test("authorization accepts only known roles on a strictly active database profile", () => {
  assert.equal(getActiveRole({ role: "admin", is_active: true }), "admin");
  assert.equal(getActiveRole({ role: "guru", is_active: true }), "guru");
  for (const profile of [
    null, {}, { role: "admin" }, { role: "admin", is_active: false },
    { role: "admin", is_active: "true" }, { role: "admin", is_active: 1 },
    { role: "superadmin", is_active: true }, { role: "ADMIN", is_active: true },
    { role: null, is_active: true },
  ]) {
    assert.equal(getActiveRole(profile), null);
  }
});

test("dashboard destinations are fixed application paths", () => {
  assert.equal(getDashboardPath("admin"), "/admin");
  assert.equal(getDashboardPath("guru"), "/guru");
});

test("every child of a protected root retains its role requirement, including files", () => {
  for (const role of ["admin", "guru"]) {
    for (const suffix of ["", "/", "/dashboard", "/deep/nested/page", "/report.csv", "/asset.png"]) {
      assert.equal(getProtectedRole(`/${role}${suffix}`), role);
    }
  }
});

test("similar public prefixes are not mistaken for protected route roots", () => {
  for (const pathname of ["/", "/login", "/administrator", "/admin-public", "/guruku", "/public/admin", "/unknown"]) {
    assert.equal(getProtectedRole(pathname), null);
  }
});

test("anonymous visitors to either protected dashboard are redirected to login", () => {
  for (const pathname of ["/admin", "/admin/users", "/guru", "/guru/input/detail"]) {
    assert.equal(getRouteRedirect(pathname, null), "/login");
  }
});

test("the correct role is admitted and a different role returns to its own dashboard", () => {
  assert.equal(getRouteRedirect("/admin/users", "admin"), null);
  assert.equal(getRouteRedirect("/guru/input", "guru"), null);
  assert.equal(getRouteRedirect("/admin/users", "guru"), "/guru");
  assert.equal(getRouteRedirect("/guru/input", "admin"), "/admin");
});

test("root and login resolve to fixed destinations without accepting return URLs", () => {
  assert.equal(getRouteRedirect("/", null), "/login");
  assert.equal(getRouteRedirect("/", "admin"), "/admin");
  assert.equal(getRouteRedirect("/", "guru"), "/guru");
  assert.equal(getRouteRedirect("/login", null), null);
  assert.equal(getRouteRedirect("/login", "admin"), "/admin");
  assert.equal(getRouteRedirect("/login", "guru"), "/guru");
  assert.equal(getRouteRedirect("/public", "admin"), null);
});

test("login validation normalizes email and username while preserving the exact password", () => {
  assert.deepEqual(loginSchema.parse({ identifier: "  GURU.SATU  ", password: "  password  " }), {
    identifier: "guru.satu", password: "  password  ",
  });
  assert.equal(loginSchema.parse({ identifier: "  FINSANI52@GMAIL.COM ", password: "password" }).identifier, "finsani52@gmail.com");
});

test("login validation rejects empty and malformed identifiers or oversized input", () => {
  for (const identifier of ["", "  ", "ab", "guru satu", "https://evil.example", "a".repeat(255)]) {
    assert.equal(loginSchema.safeParse({ identifier, password: "valid" }).success, false);
  }
  for (const password of ["", "a".repeat(1025), null, 1234]) {
    assert.equal(loginSchema.safeParse({ identifier: "guru.satu", password }).success, false);
  }
});
