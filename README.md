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

A device must complete one successful online login before offline login can be enabled on that device. The local database is stored in the browser's IndexedDB.

## Online/offline priority

- MongoDB is the shared source of truth. Every device reads its latest snapshot from the server when connected.
- Offline transactions are submitted as individual operations with unique IDs; retrying the same operation does not apply it twice.
- Additive operations (invoices, receipts, payments, expense entries, transfers, and stock deltas) are applied to the latest server snapshot, with current balance and stock validation.
- Absolute edits (for example, store settings, editing an existing item/customer/branch/user/seller, setting opening balances, or replacing stock quantities) carry the server revision they were based on. If a newer online revision exists, the stale offline edit is rejected and the online data is retained.
- Operations created while a clean sync is in progress are rebased only when every operation in that sync was accepted and no external server revision appeared during the request.
- Failed or conflicting edits are reported in the UI. Transient append-only sync failures remain queued for retry. Keep the browser storage intact while operations are waiting to sync.

## Known implementation limits

- User records and roles can be maintained in the system, but separate login credentials and server-enforced per-page permissions for every staff member are not yet connected to the authentication layer.
- The shifts screen currently shows daily cash movement summaries; full cashier shift opening/closing and handover controls are not yet implemented.
- The barcode screen renders Code 39 labels for numeric barcodes. It does not yet include a barcode scanner input workflow.
- Use the same MongoDB database and environment variables for every online instance. Deploy over HTTPS and never use an example administrator password.
