import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(path.join(root, file), "utf8");

test("Windows desktop licensing endpoints answer CORS preflight and expose CORS headers on every response", () => {
  const cors = read("lib/license-cors.ts");
  for (const routePath of ["app/api/license/check/route.ts", "app/api/license/redeem/route.ts"]) {
    const route = read(routePath);
    assert.match(route, /import \{ licenseJson, licenseOptions \} from "@\/lib\/license-cors"/);
    assert.match(route, /export function OPTIONS\(request: Request\)/);
    assert.match(route, /licenseOptions\(request\)/);
    assert.doesNotMatch(route, /NextResponse\.json\(/);
    assert.match(route, /licenseJson\(request,/);
  }
  assert.match(cors, /const DESKTOP_ORIGIN = "rrr:\/\/app"/);
  assert.match(cors, /Access-Control-Allow-Origin/);
  assert.match(cors, /Access-Control-Allow-Methods/);
  assert.match(cors, /Access-Control-Allow-Headers/);
  assert.match(cors, /Authorization, Content-Type/);
});

test("owner trial duration defaults to seven days consistently across owner UI and APIs", () => {
  const settings = read("app/api/owner-admin/settings/route.ts");
  const admin = read("app/admin/page.tsx");
  const check = read("app/api/license/check/route.ts");
  assert.match(settings, /trialDuration: record\?\.trialDuration \|\| \{ value: 7, unit: "days" \}/);
  assert.match(admin, /const \[trialValue, setTrialValue\] = useState\(7\)/);
  assert.match(admin, /Number\(settingsData\.trialDuration\?\.value\) \|\| 7/);
  assert.match(check, /DEFAULT_TRIAL_DURATION = \{ value: 7, unit: "days"/);
  assert.doesNotMatch(settings, /value: 1000/);
  assert.doesNotMatch(admin, /useState\(1000\)|\|\| 1000/);
});
