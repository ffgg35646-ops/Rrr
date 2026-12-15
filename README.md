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

In a normal web browser, complete one successful online login before using that same browser profile offline. The standalone Windows portable build uses a separate local profile and creates its initial `admin` / `1234` account without a website login.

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


## Windows offline portable application

The Windows portable build packages the application interface and static assets inside the executable. It opens directly into the local application; it does not ask for a website URL, does not require Vercel or MongoDB, and does not need an internet connection for normal local work.

1. Build on a Windows GitHub Actions runner with `npm install`, `npm install --prefix desktop`, then `npm run desktop:build`. This creates the static offline app bundle before packaging.
2. Download the `System-Windows-Portable` artifact from the REE Build Check workflow. It contains separate x64 and ia32 executables for Windows 7 compatibility.
3. On first run, the app creates the local administrator automatically.
4. Sign in with **admin / 1234** on a fresh installation. The program requires a new password of at least ten characters before opening the workspace. Existing installations still using the factory password are prompted to change it on the next launch.
5. Create other local users and roles from **المستخدمين المحليين**. Supported sales, purchases, stock, cash, accounting and management records are saved on that computer.

The local database uses the Windows app's persistent browser-storage profile (IndexedDB/Dexie). It is not a shared cloud database, and the portable build intentionally does not pair or synchronize with the website. Public internet features such as the hosted customer menu, public invoice links, email delivery and remote device pairing require an online service and are not available in this standalone build. The current Windows portable build never issues a device-pairing code; the web device-management screen is retained only to inspect or unlink legacy registrations. Keep regular backups using the local backup screen. The Windows package uses Electron 22.3.27 for the existing legacy-Windows compatibility target.

### Portable build delivery

- Pushes to the offline portable branch and matching pull requests run the Windows build workflow and publish a downloadable `System-Windows-Portable` artifact.
- Version tags such as `v1.0.1` publish the x64 and ia32 portable executables to a GitHub Release.
- The portable application does not download or install updates itself. Download and replace the EXE manually; the local Windows profile and its database remain separate from the executable.

## Local Windows users

- The portable build creates `admin` with the temporary first-run password `1234`. The account is forced to change it to a password of at least ten characters before the workspace opens. No email verification, hosted login or license-server check is required.
- A local manager can create additional managers and employees, assign their local roles/branches, reset passwords, and disable or re-enable accounts from **المستخدمين المحليين**.
- User credentials and business records remain in the local Windows profile. They are not uploaded to a website or synchronized with another device in this offline-only build.
- Use the local backup and restore screen to protect or move the business data. Restoring a backup on another computer is a separate operation; there is no automatic cloud sync.

### Online account lifecycle

- Website registration is available at `/signup`; every new account must verify its email before the first login.
- The email link opens `/verify-email`; the user confirms the action on the page. A link preview or email security scanner cannot activate the account by simply opening the URL.
- An expired or missing verification link can be re-sent from the signup/verification screen. Verification links are single-use and expire after 30 minutes.
- Password recovery starts at `/forgot-password`; a verified account receives a single-use `/reset-password` link that expires after 30 minutes. The new password must be at least ten characters.
- Login, registration, resend, recovery, and reset endpoints apply shared MongoDB-backed rate limits. Authentication infrastructure errors are logged server-side and shown as safe retry messages.
- The website login, email verification and password recovery apply only to the hosted web edition. The standalone portable Windows build does not expose cloud pairing or synchronization.

### Email verification and password recovery configuration

New online registrations and password recovery require a verified email address. Configure these server environment variables before enabling registration and recovery:

- `GMAIL_USER`: your personal Gmail address.
- `GMAIL_APP_PASSWORD`: a Google App Password generated for this same Gmail account (not the normal Gmail password).
- `APP_URL`: preferred public HTTPS origin of the deployed السيستم website. If omitted, the app falls back to the Vercel project/deployment URL.

Enable 2-Step Verification on the Google account and create an App Password. Store the values as server-side environment variables in the hosting environment; never commit the App Password. The verification link expires after 30 minutes and can be used once. CI checks the code path but cannot send a real email without valid Gmail environment variables.
