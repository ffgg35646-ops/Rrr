# REE — Shop Management

Arabic RTL shop-management and point-of-sale system built with an online-first, offline-capable workflow. The interface uses the REE navy-and-gold visual identity.

## Current functionality

- Arabic login screen, dashboard, store-name editing, online/offline indicator, and pending-sync banner.
- Local IndexedDB storage using Dexie, with a queue of unique operations waiting for the server.
- MongoDB-backed online source of truth and a PWA shell for reopening the app after a successful first online visit.
- Sales, purchases, sales returns, purchase returns, discounts, multiple payment accounts, deferred invoices, seller attribution, and stock updates.
- Items, categories, barcode values, customer/supplier accounts, branches, branch transfers, opening inventory, adjustments, waste, stocktaking sessions, and printable Code 39 barcode labels.
- Cash receipts, supplier payments, customer refunds, cash/bank/wallet movements, categorized expenses and income, opening balances, financial transfers, cheques, and bank reconciliation.
- Sales/purchase reports, return reports, comparison between periods, payment-method and peak-hour reports, seller commissions, inventory movement/catalog/stock-card/minimum-level reports, account reports, customer/supplier analysis, and debt aging.

## First setup

1. Create a MongoDB Atlas database and allow the application server to connect.
2. Copy .env.example to .env.local.
3. Set MONGODB_URI, MONGODB_DB, and a random SESSION_SECRET of at least 32 characters.
4. Set ADMIN_USERNAME and a strong ADMIN_PASSWORD. The first successful login with these credentials creates the owner account.
5. Install dependencies with npm install, then run npm run dev.

In a normal web browser, complete one successful online login before using that same browser profile offline. The Windows desktop client has separate local users stored in its persistent IndexedDB profile; it starts with local admin credentials and does not require a website login.

## Online/offline priority

- MongoDB is the shared source of truth. Every device reads its latest snapshot from the server when connected.
- Offline transactions are submitted as individual operations with unique IDs; retrying the same operation does not apply it twice.
- Additive operations (invoices, receipts, payments, expense entries, transfers, and stock deltas) are applied to the latest server snapshot, with current balance and stock validation.
- Absolute edits (for example, store settings, editing an existing item/customer/branch/user/seller, setting opening balances, or replacing stock quantities) carry the server revision they were based on. If a newer online revision exists, the stale offline edit is rejected and the online data is retained.
- Operations created while a clean sync is in progress are rebased only when every operation in that sync was accepted and no external server revision appeared during the request.
- Failed or conflicting edits are reported in the UI. Transient append-only sync failures remain queued for retry. Keep the browser storage intact while operations are waiting to sync.

## Known implementation limits

- Online staff accounts use independent credentials. Their current role and branch are reloaded from MongoDB during sync, and the server checks page/action permissions before applying operations. A Windows local user must be linked to an existing online staff account to sync with that staff identity; an unlinked local user remains local-only and cannot upload with the device-owner token.
- The shifts screen currently shows daily cash movement summaries; full cashier shift opening/closing and handover controls are not yet implemented.
- The barcode screen renders Code 39 labels for numeric barcodes. It does not yet include a barcode scanner input workflow.
- Use the same MongoDB database and environment variables for every online instance. Deploy over HTTPS and never use an example administrator password.


## Windows 7 desktop application

The desktop wrapper uses Electron 22.3.27, the final Electron major line selected for Windows 7 compatibility. It opens the hosted RRR web application in a persistent browser profile; IndexedDB and the service-worker cache remain on the Windows device between launches.

1. Build the installers from a Windows runner with `npm install --prefix desktop` and `npm run desktop:build`.
2. Install the matching x64 or 32-bit (ia32) setup file.
3. On first launch, enter the HTTPS URL of the deployed RRR web application.
4. On first launch, stay online and allow the home page and required screens to load so the app shell is cached. Sign in locally with `admin` / `1234` and change the default password.
5. The same Windows profile can then sign in locally while offline. To share data with the website, pair it using the one-time code described below. Local operations remain in IndexedDB and sync after pairing when the connection returns.

The desktop executable is a Windows client, not a bundled MongoDB server. Online authentication and synchronization still require the existing hosted API and MongoDB configuration. First-time setup requires internet access. The Windows 7 build uses an older Chromium/Electron runtime because newer Electron releases dropped Windows 7; keep this client limited to the trusted RRR application URL and do not browse arbitrary sites inside it.

### Automatic Windows application updates

- The Windows client checks GitHub Releases shortly after startup, when its window regains focus, and every hour while running.
- New installer packages download in the background. When the download finishes, the program offers **إعادة التشغيل الآن** or **لاحقًا**; choosing later installs the downloaded update when the program is next closed.
- Update checks and downloads are skipped while offline. The application and its local IndexedDB data remain available as before.
- To publish a desktop update, push a version tag such as `v1.0.1`. The **Publish Windows Desktop Update** workflow builds both x64 and ia32 NSIS installers and publishes the installer files plus updater metadata to a public GitHub Release.
- The first installer that contains the updater must be installed manually once. Installers built before this feature do not contain the updater and cannot update themselves. After that one-time upgrade, later desktop releases can install automatically.
- Updating the hosted website through Vercel remains separate: web pages refresh from the hosted site, while changes to the Electron desktop shell require a new tagged Windows release.

## Local Windows users and secure device pairing

- The Windows client creates a local `admin` account on first launch with the requested initial password `1234`. Change it from **المستخدمين المحليين** immediately.
- Local managers can create additional managers and users. These credentials live only in that Windows profile's IndexedDB and are never sent to MongoDB or included in sync operations.
- The local Windows `admin` account pairs the computer with the organization using **ربط الجهاز والمزامنة** and a 40-character one-time code. Local staff credentials are not uploaded to MongoDB.
- Sign in to the website from another device, open the same screen, and redeem the code. The code expires after 15 minutes. The Windows program polls for approval and receives a device-only sync token; it does not store the website password.
- To let a local Windows staff member sync as that staff member, first create their account in the website under **المستخدمون**, then enter that online username/email in the **اسم المستخدم الأونلاين المرتبط** field when creating the local Windows user. Use the same password for the first online login. The server-issued staff session controls the role and branch; the paired device-owner token is never used as a fallback for an ordinary local user. Leave the field blank for a device-local account whose operations must stay on that computer.
- One online account can have multiple active Windows device links. Each device has its own token; unlinking one device revokes only that device token and does not delete local or cloud shop data.
- Manual sync is available in both clients. The existing operation/event log remains the sync mechanism; the application does not replace an entire database during sync.

## Personal notes

The **ملاحظاتي** page stores multiple notes per user, with create/edit/delete, font family and size, text/background colors, and up to eight compressed images per note. Notes and images join the normal offline operation queue. A note is visible and editable only by its owner under the configured role permissions.

### Email verification configuration

New online registrations require a verified email address. Configure these server environment variables before enabling registration:

- `RESEND_API_KEY`: API key for a Resend account.
- `EMAIL_FROM`: sender address on a domain verified with Resend.
- `APP_URL`: public HTTPS origin of the deployed RRR website.

The verification link expires after 30 minutes and can be used once. Email delivery cannot be tested in CI without a valid Resend key and verified sender domain.
