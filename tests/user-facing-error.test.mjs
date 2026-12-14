import test from "node:test";
import assert from "node:assert/strict";
import { getUserFacingError } from "../lib/user-facing-error.ts";

test("infrastructure errors are replaced with a retry-later message", () => {
  assert.equal(getUserFacingError(new Error("MongoServerSelectionError: connection refused"), "fallback"), "تعذر إتمام العملية الآن، يمكنك التجربة لاحقًا.");
  assert.equal(getUserFacingError(new Error("Internal Server Error 503"), "fallback"), "تعذر إتمام العملية الآن، يمكنك التجربة لاحقًا.");
});

test("business validation messages remain useful", () => {
  assert.equal(getUserFacingError(new Error("اسم الصنف مطلوب."), "fallback"), "اسم الصنف مطلوب.");
  assert.equal(getUserFacingError(new Error("كلمة المرور غير صحيحة."), "fallback"), "كلمة المرور غير صحيحة.");
});

test("unknown errors use the supplied safe fallback", () => {
  assert.equal(getUserFacingError("unexpected", "تعذر الحفظ."), "تعذر الحفظ.");
});
