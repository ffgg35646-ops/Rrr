import test from "node:test";
import assert from "node:assert/strict";
import { POST as login } from "../app/api/auth/login/route.ts";
import { POST as register } from "../app/api/auth/register/route.ts";
import { GET as verifyGet, POST as verifyPost } from "../app/api/auth/verify/route.ts";
import { POST as resendVerification } from "../app/api/auth/resend-verification/route.ts";
import { POST as forgotPassword } from "../app/api/auth/forgot-password/route.ts";
import { POST as resetPassword } from "../app/api/auth/reset-password/route.ts";

const json = (body) => new Request("https://system.example/api/test", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body)
});

test("login rejects empty credentials before accessing account storage", async () => {
  const response = await login(json({ username: "", password: "" }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /اسم المستخدم|كلمة المرور/);
});

test("registration rejects weak and mismatched passwords before account creation", async () => {
  const base = {
    fullName: "Test User", username: "test.user", email: "test@example.com",
    phone: "+201000000000", password: "short", confirmPassword: "short"
  };
  const weak = await register(json(base));
  assert.equal(weak.status, 400);
  assert.match((await weak.json()).error, /8/);

  const mismatch = await register(json({ ...base, password: "strong-password", confirmPassword: "different-password" }));
  assert.equal(mismatch.status, 400);
  assert.match((await mismatch.json()).error, /غير مطابق/);
});

test("verification email GET only opens the confirmation page and does not activate an account", async () => {
  const token = "v".repeat(48);
  const response = await verifyGet(new Request("https://system.example/api/auth/verify?token=" + token));
  assert.equal(response.status, 303);
  const target = new URL(response.headers.get("location"));
  assert.equal(target.pathname, "/verify-email");
  assert.equal(target.searchParams.get("token"), token);
});

test("verification POST rejects missing or malformed token", async () => {
  const response = await verifyPost(json({ token: "too-short" }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /رابط التأكيد/);
});

test("resend and recovery reject malformed email without revealing whether an account exists", async () => {
  const resend = await resendVerification(json({ email: "not-an-email" }));
  assert.equal(resend.status, 400);

  const forgot = await forgotPassword(json({ email: "not-an-email" }));
  assert.equal(forgot.status, 400);
});

test("password reset rejects weak and mismatched credentials before token lookup", async () => {
  const token = "r".repeat(48);
  const weak = await resetPassword(json({ token, password: "short", confirmPassword: "short" }));
  assert.equal(weak.status, 400);
  assert.match((await weak.json()).error, /8/);

  const mismatch = await resetPassword(json({ token, password: "strong-password", confirmPassword: "another-password" }));
  assert.equal(mismatch.status, 400);
  assert.match((await mismatch.json()).error, /غير مطابق/);
});
