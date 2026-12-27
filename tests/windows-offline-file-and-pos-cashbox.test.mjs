import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(path.join(root, file), "utf8");

test("Windows local users can set and persist explicit page permissions", () => {
  const users = read("components/local-users-screen.tsx");
  const workspace = read("components/erp-workspace.tsx");
  assert.match(users, /الصفحات المسموح بها لهذا المستخدم/);
  assert.match(users, /تحديد الكل/);
  assert.match(users, /إلغاء التحديد/);
  assert.match(users, /pages:scopedPages/);
  assert.match(users, /user\.pages\?\./);
  assert.match(workspace, /roles=\{snapshot\.systemSettings\.roles\.map\(role => \(\{name:role\.name,pages:role\.pages\}\)\)\}/);
});

test("POS tills and employee custody auto-create a dedicated leaf account when the default account is not usable", () => {
  const source = read("lib/shop-data.ts");
  const autoCreate = source.indexOf('if ((category === "pos" || category === "employee")');
  const validation = source.indexOf('if (!isDetailedActiveAccount(accountCode))');
  assert.ok(autoCreate >= 0);
  assert.ok(validation > autoCreate);
  assert.match(source, /while \(usedCodes\.has\(String\(sequence\)\)\) sequence \+= 1/);
  assert.match(source, /parent: "11"/);
});

test("Windows CSV import falls back to FileReader and CSV export does not revoke the Blob URL immediately", () => {
  const source = read("components/data-import-screen.tsx");
  assert.match(source, /typeof file\.text === "function"/);
  assert.match(source, /reader\.readAsText\(file,"UTF-8"\)/);
  assert.match(source, /accept="\.csv"/);
  assert.match(source, /window\.setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 30000\)/);
});

test("Windows attachment readers process files sequentially to limit offline memory spikes", () => {
  const source = read("components/erp-workspace.tsx");
  assert.match(source, /for \(const file of files\) attachments\.push\(await readFile\(file\)\)/);
  assert.match(source, /for \(const file of files\) attachments\.push\(await readAttachment\(file\)\)/);
  assert.match(source, /for \(const file of picked\)/);
  assert.match(source, /for \(const file of selectedFiles\) loaded\.push\(await readTransferFile\(file\)\)/);
  assert.match(source, /for \(const file of files\) \{/);
});

test("Windows local saves do not await cloud upload completion", () => {
  const source = read("app/page.tsx");
  assert.match(source, /void uploadPendingOnly\(auth, "automatic", true\)\.then\(async \(sent\) =>/);
  assert.match(source, /File attachments are already committed to IndexedDB/);
});

test("offline logo upload accepts common Windows image formats and validates decoded image data locally", () => {
  const source = read("components/system-settings-screen.tsx");
  assert.match(source, /accept="image\/\*,\.svg,\.bmp,\.gif,\.ico"/);
  assert.match(source, /\["png","jpg","jpeg","webp","svg","bmp","gif","ico"\]/);
  assert.match(source, /new Image\(\)/);
  assert.match(source, /readAsDataURL\(file\)/);
  assert.match(source, /تتم قراءة الصورة محليًا دون إنترنت/);
});
