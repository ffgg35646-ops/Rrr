# السيستم — نظام إدارة الأعمال

Arabic RTL shop-management and point-of-sale system built with an offline-first workflow and automatic synchronization when connectivity is available. The interface uses a navy-and-gold visual identity.

## Current functionality

- Arabic login screen, dashboard, store-name editing, online/offline indicator, and pending-sync banner.
- Local IndexedDB storage using Dexie, with a queue of unique operations waiting for the server.
- Local IndexedDB is the immediate working store; queued operations synchronize with MongoDB when online. The PWA shell supports reopening previously loaded screens.
- Sales, purchases, sales returns, purchase returns, discounts, multiple payment accounts, deferred invoices, seller attribution, and stock updates.
- Invoice dates are validated against closed accounting periods; stock/cash/customer movements keep the invoice date. Sales costs are read from the saved item/variant, not trusted from browser payloads.
- Sales, purchases, and returns create balanced, invoice-linked general-ledger entries. Sales costing posts COGS/inventory, output VAT is posted separately, and purchase input VAT is posted to a dedicated recoverable-tax account.
- Customer accounts may have an optional credit limit. Unpaid invoice amounts beyond that limit are rejected before inventory or balances are changed.
- Invoice cancellation is a soft cancellation: it preserves the original invoice, records the reason, and creates dated stock, balance, and reversing-journal entries. Cancellation is blocked for linked returns, allocated vouchers, received purchase orders, delivered shipments, closed periods, insufficient cash, or insufficient stock.
- Items, categories, barcode values, customer/supplier accounts, branches, branch transfers, opening inventory, adjustments, waste, stocktaking sessions, and printable Code 39 barcode labels.
- Apparel product variants with size, color, model, season, distinct SKU/barcode, price/cost/reorder level, and branch-level stock. Variants flow through POS/invoices/returns, purchase orders, quotations, stock adjustments, stocktaking, branch transfers, and printable variant barcode labels.
- CSV import for items with opening stock, customers, and suppliers. Each import batch is validated and applied atomically; duplicate item codes and counterparties are rejected.
- Central approval inbox for expenses, purchase requests, stock requests, journal entries, employee leave/loan requests, and payroll, with decision history. Expense requests only affect balances after approval; rejected purchase requests remain recorded.
- Cash receipts, supplier payments, customer refunds, cash/bank/wallet movements, categorized expenses and income, opening balances, financial transfers, cheques, and bank reconciliation.
- Sales/purchase reports, return reports, comparison between periods, payment-method and peak-hour reports, seller commissions, inventory movement/catalog/stock-card/minimum-level reports, account reports, customer/supplier analysis, and debt aging.
- CRM pipeline for prospective customers, contact history, next follow-up dates, expected deal value, and conversion into customer accounts.
- Project tracking with project budgets and dates, assigned tasks, priorities, due dates, task status, and update history.
- Cashier shifts with opening cash custody, POS invoice linkage, expected-cash calculation, physical closing count, and variance reporting.

## First setup

1. Create a MongoDB Atlas database and allow the application server to connect.
2. Copy .env.example to .env.local.
3. Set MONGODB_URI, MONGODB_DB, and a random SESSION_SECRET of at least 32 characters.
4. Set ADMIN_USERNAME and a strong ADMIN_PASSWORD. The first successful login with these credentials creates the owner account.
5. Install dependencies with npm install, then run npm run dev.

In a normal web browser, complete one successful online login before using that same browser profile offline. The standalone Windows build uses a separate local profile. On a fresh device, its first-run screen creates the local administrator credentials; no default password or website login is required.

## Online/offline priority

- IndexedDB is the local working source for the device. MongoDB is the shared synchronization target; the client must preserve pending local operations and never replace local data with an empty or older cloud snapshot.
- Offline transactions are submitted as individual operations with unique IDs; retrying the same operation does not apply it twice.
- Specialized activity records are stored in the top-level `ShopSnapshot.businessSystems` field, separate from system preferences. Existing snapshots using `systemSettings.preferences.businessSystems` are migrated automatically during normalization. They remain in the same `shop_state.snapshot` MongoDB document, so the existing size warning and write guard still apply.
- Additive operations (invoices, receipts, payments, expense entries, transfers, and stock deltas) are applied to the latest server snapshot, with current balance and stock validation.
- Absolute edits (for example, store settings, editing an existing item/customer/branch/user/seller, setting opening balances, or replacing stock quantities) carry the server revision they were based on. If a newer online revision exists, the stale offline edit is rejected and the online data is retained.
- Operations created while a clean sync is in progress are rebased only when every operation in that sync was accepted and no external server revision appeared during the request.
- Failed or conflicting edits are reported in the UI. Transient append-only sync failures remain queued for retry. Keep the browser storage intact while operations are waiting to sync.

## Known implementation limits

- Online staff accounts use separate email/password credentials. Passwords are stored as salted PBKDF2 hashes; disabling a staff account blocks login. Module permissions are checked before local web writes and again in the server sync transaction. Read access is filtered by role and assigned branch.
- Windows-only local users remain stored on that device and are not the same identity as web staff accounts; their local roles are not synchronized with web role permissions.
- API clients use generated, hashed and revocable keys. The current integration endpoint is read-only and applies role/branch visibility. Outgoing webhook delivery is not implemented.
- The clinic, pharmacy, gym, real-estate, law-office and other specialized activity screens still provide generic activity records rather than a complete industry-specific application workflow. Do not treat their headings as proof that every listed module is fully implemented.
- Settings for product price editing, invoice discounts, configured payment methods, purchase approvals/tax, negative stock, customer custom fields and HR attendance/payroll validation are connected to their workflows. Unsupported controls for price lists, product options, sales line discounts, settlements, overtime calculation and automatic/multiple-copy printing are not exposed as active settings.
- The barcode screen renders Code 39 labels for numeric barcodes. POS supports USB/Bluetooth keyboard-wedge scanners through the barcode/search field (scan then Enter); camera-based scanning is not included.
- Data import supports validated CSV files; direct Excel workbook import is not included.
- Use the same MongoDB database and environment variables for every online instance. Deploy over HTTPS and never use an example administrator password.


## Windows 7 offline setup installer

The Windows installer contains the complete local application and static assets. Installation and normal operation do not require a website, Vercel, MongoDB, Capgo, or an internet connection.

1. GitHub Actions builds separate `ia32` and `x64` Windows installers with Electron `22.3.27`, preserving the Windows 7 compatibility target.
2. Download `RRR-Windows-7-Offline-Setup` from the REE Build Check workflow and run the setup matching the computer architecture.
3. The installer places the complete offline app bundle locally and creates Start Menu and Desktop shortcuts. No online bootstrap or OTA download is performed.
4. On a fresh installation, create the local administrator username and password in the first-run setup screen. There is no default password; the username and password are stored locally on this computer.
5. Create other local users and roles from **المستخدمين المحليين**. Records stay in the local Windows profile and remain available without internet.
6. The app includes native printer discovery and selection, silent page printing, silent PDF file printing with automatic or selected paper sizing, saving the current page as PDF, RAW ESC/POS spooler support, app-version display, and local diagnostic log/error events.

### Windows offline printing

The **إعدادات النظام ← الطباعة ← الطابعات والطباعة** control lists printers installed in Windows and stores the selected printer locally on that device. Existing receipt, kitchen ticket, report, and barcode print buttons route through the native printer service in Desktop builds. External PDF files can be selected and printed silently; the first-page dimensions are read locally and converted from PDF points to printer microns, with automatic sizing, A4/LETTER presets, and custom micron dimensions supported by the native bridge. PDF save uses Electron's native PDF output and a Windows Save dialog. RAW printing sends the supplied bytes directly to the selected printer through the Windows spooler; printer encoding and ESC/POS commands must match the specific printer model. The same screen shows the installed app version and the recent local log/error events.

### Portable automatic updates and service boundaries

- The Portable EXE checks the public GitHub Releases feed 30 seconds after startup and every six hours while online. If there is no connection, the installed version continues working offline and the check is retried later.
- When a newer stable release exists, the app downloads the complete portable EXE, verifies its declared size and SHA-256 hash, and asks before restarting to apply it. The replacement is performed after the running app and its portable launcher have exited.
- The updater replaces only the EXE. The adjacent `RRR-Data` folder, IndexedDB profile, business records, device identity, and cached license are kept separate and are not deleted or overwritten. A previous EXE is retained as a recovery copy.
- A successful push/merge to `main` builds and smoke-tests the Windows packages, then publishes the portable EXE and its update manifest as a GitHub Release. The Vercel website deployment remains independent; a Vercel-only redeploy without a new `main` build does not publish a Windows update.
- The standalone NSIS setup installers remain downloadable build artifacts; this self-update mechanism currently targets the Portable EXE.
- The Windows package remains on Electron `22.3.27` for the Windows 7 compatibility target. The business application itself continues to work offline; internet is needed only for release checks/downloads and online license activation/validation.

## Local Windows users

- The offline installer creates `admin` with the initial password `1234` on first launch, with no email verification, hosted login or license-server check.
- A local manager can create additional managers and employees, assign their local roles/branches, reset passwords, and disable or re-enable accounts from **المستخدمين المحليين**.
- User credentials and business records remain in the local Windows profile. They are not uploaded to a website or synchronized with another device in this offline-only build.
- Use the local backup and restore screen to protect or move the business data. Restoring a backup on another computer is a separate operation; there is no automatic cloud sync.

### Online account lifecycle

- Website registration is available at `/signup`; every new account must verify its email before the first login.
- The email link opens `/verify-email`; the user confirms the action on the page. A link preview or email security scanner cannot activate the account by simply opening the URL.
- An expired or missing verification link can be re-sent from the signup/verification screen. Verification links are single-use and expire after 30 minutes.
- Password recovery starts at `/forgot-password`; a verified account receives a single-use `/reset-password` link that expires after 30 minutes. The new password must be at least eight characters.
- Login, registration, resend, recovery, and reset endpoints apply shared MongoDB-backed rate limits. Authentication infrastructure errors are logged server-side and shown as safe retry messages.
- The website login, email verification and password recovery apply only to the hosted web edition. The standalone Windows 7 offline installation does not expose cloud pairing or synchronization.

### Email verification and password recovery configuration

New online registrations and password recovery require a verified email address. Configure these server environment variables before enabling registration and recovery:

- `GMAIL_USER`: your personal Gmail address.
- `GMAIL_APP_PASSWORD`: a Google App Password generated for this same Gmail account (not the normal Gmail password).
- `APP_URL`: preferred public HTTPS origin of the deployed السيستم website. If omitted, the app falls back to the Vercel project/deployment URL.

Enable 2-Step Verification on the Google account and create an App Password. Store the values as server-side environment variables in the hosting environment; never commit the App Password. The verification link expires after 30 minutes and can be used once. CI checks the code path but cannot send a real email without valid Gmail environment variables.


## Standalone Windows portable EXE

- The portable artifact is a single **32-bit Electron executable**. The 32-bit build runs on both 32-bit and 64-bit Windows, including the supported Windows 7 target.
- It opens directly without running an installer or requiring a website, MongoDB, or an internet connection.
- On first run, it creates an `RRR-Data` folder beside the EXE. The local IndexedDB profile, business data, and device identity are kept under that folder.
- To move the portable program to another computer or folder, copy **both** the EXE and its adjacent `RRR-Data` folder. Keep the folder beside the EXE; do not copy only the EXE if you need to preserve the local database.
- The portable build is smoke-tested by launching the actual packaged EXE and verifying its local app assets, printer/PDF bridge, and portable data path.
- GitHub Actions publishes the `RRR-Windows-Portable` artifact separately from the optional x64/ia32 setup installers.
