import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEmail,
  isValidEmail,
  passwordValidationError,
  isUnexpiredAction,
  buildAuthActionUrl
} from "../lib/auth-flow.ts";

test("email normalization and validation are deterministic", () => {
  assert.equal(normalizeEmail("  USER@Example.COM "), "user@example.com");
  assert.equal(isValidEmail(" User@Example.com "), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(isValidEmail("a@b"), false);
});

test("password policy rejects weak, long, or mismatched passwords", () => {
  assert.match(passwordValidationError("123456789") || "", /10/);
  assert.match(passwordValidationError("long-enough", "different") || "", /غير مطابق/);
  assert.equal(passwordValidationError("1234567890"), null);
  assert.equal(passwordValidationError("a-strong-password"), null);
  assert.match(passwordValidationError("x".repeat(257)) || "", /256/);
});

test("email action tokens must be within their expiry window", () => {
  const now = Date.parse("2026-12-14T12:00:00.000Z");
  assert.equal(isUnexpiredAction("2026-12-14T12:30:00.000Z", now), true);
  assert.equal(isUnexpiredAction("2026-12-14T11:59:59.000Z", now), false);
  assert.equal(isUnexpiredAction("invalid", now), false);
  assert.equal(isUnexpiredAction(null, now), false);
});

test("auth links remain on the configured HTTPS origin", () => {
  const url = new URL(buildAuthActionUrl("https://app.example.com", "/verify-email", "secret"));
  assert.equal(url.origin, "https://app.example.com");
  assert.equal(url.pathname, "/verify-email");
  assert.equal(url.searchParams.get("token"), "secret");
  assert.throws(() => buildAuthActionUrl("http://app.example.com", "/reset-password", "x"), /HTTPS/);
  assert.throws(() => buildAuthActionUrl("https://app.example.com", "//attacker.example", "x"), /Invalid/);
});
