# License activation setup

## Production host

The portable Windows build uses the HTTPS licensing host configured in `lib/license-server.ts`.
When the production domain is supplied, replace `https://YOUR-LICENSE-SERVER-DOMAIN` with the final HTTPS origin in that file, then rebuild the Windows package. The hosted web app continues to use same-origin API routes.

The host must serve the existing Next.js API routes:

- `POST /api/license/check` — registers the device and starts its seven-day trial on first successful check.
- `POST /api/license/redeem` — validates and claims the owner's activation code, then permanently activates the device.
- `POST /api/owner-admin/login` — owner control-panel login.
- `GET|POST /api/owner-admin/codes` — list and create activation codes.
- `GET|PATCH /api/owner-admin/devices` — list devices and block/unblock them.

## Owner workflow

1. Configure `OWNER_ADMIN_USERNAME`, `OWNER_ADMIN_PASSWORD`, `OWNER_ADMIN_SECRET`, `SESSION_SECRET`, and the production MongoDB connection on the licensing host.
2. Sign in to `/admin` as the system owner.
3. Create a code in the activation-code panel and copy it immediately; the full code is shown only once.
4. The customer enters the code in the home-page license card. The server verifies it online and binds it to the Windows device identity.
5. A successful redemption records `activatedAt` and the device remains active without a trial expiry. The owner can still block or unblock the device.

## Offline behavior

A first-time Windows device must reach the licensing host once to register and start its trial. After a successful check, the seven-day trial can continue offline until its locally cached server-issued expiry. A permanently activated device remains usable offline using its cached activation. First-time registration and code redemption always require internet access.

The portable build must not ship with the old local-only license bypass enabled. The desktop shell can remain offline-first for business data and synchronization; only license registration and redemption require the configured HTTPS host.
