# REE — Shop Management

Arabic RTL shop-management starter built for an online-first and offline-capable workflow.

## What is included

- Arabic login screen and dashboard based on the supplied dashboard structure and color palette.
- Local browser database using IndexedDB (Dexie).
- PWA shell caching so the app can reopen without an internet connection after its first successful online visit.
- Online API backed by MongoDB Atlas.
- Online-first conflict handling: shared settings use revision checks. If an offline rename conflicts with a newer online revision, the server version wins.
- Sales, purchase, and expense entries are queued locally and synced with unique IDs. Retrying a sync does not create the same transaction twice.

## First setup

1. Create a MongoDB Atlas database and allow the application server to connect.
2. Copy .env.example to .env.local.
3. Set MONGODB_URI, MONGODB_DB, and a random SESSION_SECRET of at least 32 characters.
4. Set ADMIN_USERNAME and a strong ADMIN_PASSWORD. The first successful login with these credentials creates the owner account.
5. Install dependencies with npm install, then run npm run dev.

The online database is the shared source of truth. Each offline device keeps its own IndexedDB copy and pending operation queue. A device must complete one successful online login before offline login can be enabled on it.

## Online/offline priority

- Online data is authoritative.
- Offline transactions are append-only ledger events. They can be imported without replacing newer online data and use unique operation IDs to prevent duplicates.
- Offline settings updates carry the version they were based on. If the online version changed first, the offline settings update is rejected and the online settings are kept.
- Failed sync attempts remain in the local queue. Do not clear browser storage while unsynced operations are waiting.

## Important deployment note

Deploy this app over HTTPS. Configure the same MongoDB database and environment variables for every online instance. Do not deploy with the example administrator password. This initial build includes the dashboard home and quick sale/purchase/expense entries; the other menu pages are navigation placeholders for the next implementation phase.
