import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspaceSource = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const appSource = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const invoiceSource = readFileSync(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");

test("invoice creation opens from the sales registry instead of a duplicate add-invoice page", () => {
  assert.ok(workspaceSource.includes('if (page === "إضافة فاتورة") return <Stable.InvoiceScreen key="المبيعات" name="المبيعات" accessToken={authSession?.localUser'));
  assert.match(appSource, /"إضافة فاتورة"\s*:\s*"المبيعات"/);
  assert.match(appSource, /hiddenDuplicateEntryPages = new Set\(\["إضافة فاتورة", "إضافة فاتورة بيع", "إضافة فاتورة شراء", "إضافة مورد"\]\)/);
  assert.match(invoiceSource, /const openCreate = \(\) =>/);
  assert.match(invoiceSource, /<Action onClick=\{openCreate\}>＋ إضافة<\/Action>/);
  assert.match(invoiceSource, /\{editorOpen && <Modal wide onClose=\{closeEditor\}>/);
});;

test("closing, saving a draft, or issuing a legacy standalone invoice editor returns to the sales registry", () => {
  assert.match(
    invoiceSource,
    /const closeEditor = \(\) => \{\s*setEditorOpen\(false\);\s*if \(initialEditorOpen\) onNavigate\?\.\("المبيعات"\);\s*\};/
  );
  assert.ok((invoiceSource.match(/if \(initialEditorOpen\) onNavigate\?\.\("المبيعات"\);/g) || []).length >= 3);
});
