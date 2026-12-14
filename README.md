# السيستم — نظام إدارة الأعمال

Arabic RTL shop-management and point-of-sale system built with an offline-first workflow and automatic synchronization when connectivity is available. The interface uses a navy-and-gold visual identity.

## Current functionality

- Arabic login screen, dashboard, store-name editing, online/offline indicator, and pending-sync banner.
- Local IndexedDB storage using Dexie, with a queue of unique operations waiting for the server.
- Local IndexedDB is the immediate working store; queued operations synchronize with MongoDB when online. The PWA shell supports reopening previously loaded screens.
- Sales, purchases, sales returns, purchase returns, discounts, multiple payment accounts, deferred invoices, seller attribution, and stock updates.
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

In a normal web browser, complete one successful online login before using that same browser profile offline. The Windows desktop client has separate local users stored in its persistent IndexedDB profile; on first launch it asks you to create the local administrator account and does not require a website login.

## Online/offline priority

- IndexedDB is the local working source for the device. MongoDB is the shared synchronization target; the client must preserve pending local operations and never replace local data with an empty or older cloud snapshot.
- Offline transactions are submitted as individual operations with unique IDs; retrying the same operation does not apply it twice.
- Additive operations (invoices, receipts, payments, expense entries, transfers, and stock deltas) are applied to the latest server snapshot, with current balance and stock validation.
- Absolute edits (for example, store settings, editing an existing item/customer/branch/user/seller, setting opening balances, or replacing stock quantities) carry the server revision they were based on. If a newer online revision exists, the stale offline edit is rejected and the online data is retained.
- Operations created while a clean sync is in progress are rebased only when every operation in that sync was accepted and no external server revision appeared during the request.
- Pending operations are sent in ordered batches capped at 100 operations and 3.5 MiB of serialized JSON. The client removes only operation IDs explicitly accepted by the server; rejected or unconfirmed work stays queued.
- When a conflict remains, the client fetches the latest cloud snapshot and overlays the still-pending local operations for visibility. The queue is preserved for review and retry; a failed sync never silently discards a local edit.
- Failed or conflicting edits are reported in the UI. Keep the browser storage intact while operations are waiting to sync.

## Known implementation limits

- Online staff accounts use separate email/password credentials. Passwords are stored as salted PBKDF2 hashes; disabling a staff account blocks login. Module permissions are checked before local web writes and again in the server sync transaction. Read access is filtered by role and assigned branch.
- Windows-only local users remain stored on that device and are not copied to MongoDB. A local account may optionally be linked to an existing online staff account; linked sync uses that staff account's own identity, role and branch, while an unlinked local account remains local-only and cannot borrow the paired device owner's token.
- API clients use generated, hashed and revocable keys. The current integration endpoint is read-only and applies role/branch visibility. Outgoing webhook delivery is not implemented.
- The clinic, pharmacy, gym, real-estate, law-office and other specialized activity screens still provide generic activity records rather than a complete industry-specific application workflow. Do not treat their headings as proof that every listed module is fully implemented.
- Settings for product price editing, invoice discounts, configured payment methods, purchase approvals/tax, negative stock, customer custom fields and HR attendance/payroll validation are connected to their workflows. Unsupported controls for price lists, product options, sales line discounts, settlements, overtime calculation and automatic/multiple-copy printing are not exposed as active settings.
- The barcode screen renders Code 39 labels for numeric barcodes. POS supports USB/Bluetooth keyboard-wedge scanners through the barcode/search field (scan then Enter); camera-based scanning is not included.
- Data import supports validated CSV files; direct Excel workbook import is not included.
- Use the same MongoDB database and environment variables for every online instance. Deploy over HTTPS and never use an example administrator password.


## Windows 7 desktop application

The desktop wrapper uses Electron 22.3.27, the final Electron major line selected for Windows 7 compatibility. It opens the hosted السيستم web application in a persistent browser profile; IndexedDB and the service-worker cache remain on the Windows device between launches.

1. Build the installers from a Windows runner with `npm install --prefix desktop` and `npm run desktop:build`.
2. Install the matching x64 or 32-bit (ia32) setup file.
3. On first launch, enter the HTTPS URL of the deployed السيستم web application.
4. On first launch, stay online and allow the home page and required screens to load so the app shell is cached. Create the local Windows administrator username and password when prompted; there is no default password.
5. The same Windows profile can then sign in locally while offline. To share data with the website, pair it using the one-time code described below. Local operations remain in IndexedDB and sync after pairing when the connection returns.

The desktop executable is a Windows client, not a bundled MongoDB server. Online authentication and synchronization still require the existing hosted API and MongoDB configuration. First-time setup requires internet access. The Windows 7 build uses an older Chromium/Electron runtime because newer Electron releases dropped Windows 7; keep this client limited to the trusted السيستم application URL and do not browse arbitrary sites inside it.

### Automatic Windows application updates

- The Windows client checks GitHub Releases shortly after startup, when its window regains focus, and every hour while running.
- New installer packages download in the background. When the download finishes, the program offers **إعادة التشغيل الآن** or **لاحقًا**; choosing later installs the downloaded update when the program is next closed.
- Update checks and downloads are skipped while offline. The application and its local IndexedDB data remain available as before.
- To publish a desktop update, push a version tag such as `v1.0.1`. The **Publish Windows Desktop Update** workflow builds both x64 and ia32 NSIS installers and publishes the installer files plus updater metadata to a public GitHub Release.
- The first installer that contains the updater must be installed manually once. Installers built before this feature do not contain the updater and cannot update themselves. After that one-time upgrade, later desktop releases can install automatically.
- Updating the hosted website through Vercel remains separate: web pages refresh from the hosted site, while changes to the Electron desktop shell require a new tagged Windows release.

## Local Windows users and secure device pairing

- On first launch, the Windows client asks you to create a local administrator username and password (at least eight characters); it does not embed a default password. Existing installations that still use the historical `admin` / `1234` credential are required to change it before entering the program. Local managers can reset another Windows user’s password; that user must change it at the next login.
- Local managers can create additional managers and users. These credentials live only in that Windows profile's IndexedDB and are never sent to MongoDB or included in sync operations.
- A local Windows user does not need an online email/password login. To connect the shop to an online account, open **ربط الجهاز والمزامنة** in the Windows program while online and generate a 40-character one-time code.
- Sign in to the website from another device, open the same screen, and redeem the code. The code expires after 15 minutes. The Windows program polls for approval and receives a device-only sync token; it does not store the website password.
- One online account can have multiple active Windows device links. Each installation has its own device identity and token; an owner can unlink one device or all devices. Unlinking revokes only those tokens and does not delete local or cloud shop data.
- Manual sync is available in both clients. The existing operation/event log remains the sync mechanism; the application does not replace an entire database during sync.
- The **ملاحظاتي** workspace is personal to the signed-in account. Note ownership is stamped by the server and both initial snapshots and incremental sync events are filtered so another employee or an owner/admin cannot read someone else's notes.

### Online account lifecycle

- Website registration is available at `/signup`; every new account must verify its email before the first login.
- The email link opens `/verify-email`; the user confirms the action on the page. A link preview or email security scanner cannot activate the account by simply opening the URL.
- An expired or missing verification link can be re-sent from the signup/verification screen. Verification links are single-use and expire after 30 minutes.
- Password recovery starts at `/forgot-password`; a verified account receives a single-use `/reset-password` link that expires after 30 minutes. The new password must be at least eight characters.
- Login, registration, resend, recovery, and reset endpoints apply shared MongoDB-backed rate limits. Authentication infrastructure errors are logged server-side and shown as safe retry messages.
- The Windows local login is intentionally separate from the website account. The website signup page can be opened from Windows setup/login in the default browser. After the website account is verified, pair the Windows device to enable synchronization.

### Email verification and password recovery configuration

New online registrations and password recovery require a verified email address. Configure these server environment variables before enabling registration and recovery:

- `GMAIL_USER`: your personal Gmail address.
- `GMAIL_APP_PASSWORD`: a Google App Password generated for this same Gmail account (not the normal Gmail password).
- `APP_URL`: preferred public HTTPS origin of the deployed السيستم website. If omitted, the app falls back to the Vercel project/deployment URL.

Enable 2-Step Verification on the Google account and create an App Password. Store the values as server-side environment variables in the hosting environment; never commit the App Password. The verification link expires after 30 minutes and can be used once. CI checks the code path but cannot send a real email without valid Gmail environment variables.
