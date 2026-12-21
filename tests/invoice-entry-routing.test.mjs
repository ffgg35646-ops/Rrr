import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workspaceSource = readFileSync(new URL("../components/erp-workspace.tsx", import.meta.url), "utf8");
const invoiceSource = readFileSync(new URL("../components/invoice-management-screen.tsx", import.meta.url), "utf8");

test("the standalone add-invoice route opens the editor without the saved invoice registry", () => {
  assert.match(
    workspaceSource,
    /if \(page === "إضافة فاتورة"\) return <Stable\.InvoiceScreen key=\{page\} name="المبيعات" initialEditorOpen accessToken=\{authSession\?\.localUser/;
  );
  assert.match(invoiceSource, /const \[editorOpen, setEditorOpen\] = useState\(initialEditorOpen\);/);
  assert.match(invoiceSource, /\{\(!initialEditorOpen \|\| !editorOpen\) && <section className="rrr-invoice-list">/);
});

test("closing, saving a draft, or issuing a standalone invoice returns to the sales registry", () => {
  assert.match(
    invoiceSource,
    /const closeEditor = \(\) => \{\s*setEditorOpen\(false\);\s*if \(initialEditorOpen\) onNavigate\?\.\("المبيعات"\);\s*\};/
  );
  assert.equal((invoiceSource.match(/if \(initialEditorOpen\) onNavigate\?\.\("المبيعات"\);/g) || []).length, 3);
});
