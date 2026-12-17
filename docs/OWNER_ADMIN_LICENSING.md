# RRR Owner Admin and Device Licensing

## Owner portal

The independent owner portal is available at `/admin`. It is separate from store-user accounts and does not appear in the RRR application navigation.

Configure these server environment variables before using it:

- `OWNER_ADMIN_USERNAME`: owner-only login name.
- `OWNER_ADMIN_PASSWORD`: strong owner-only password.
- `OWNER_ADMIN_SECRET`: stable random secret of at least 32 characters. Keep it unchanged so existing owner sessions and activation-code hashes remain valid. If omitted, `SESSION_SECRET` is used.

The portal manages registered web and Windows installations, block/unblock, activation codes, and the WhatsApp support number.

## Trial and activation

A device starts its trial on its first successful online license check after login. The owner controls the duration from the owner portal and can choose any whole-number duration in hours or days (default: 1,000 days). The configured duration is recalculated for registered devices that have not yet been activated; activated devices are unaffected. An installation must connect online at least once to register and start the trial. A previously registered device can continue offline using its locally cached entitlement until the trial expiry; a first-time offline installation must connect before it can enter the app.

After the configured trial duration, the device requires an activation code. A code generated in the owner portal has two independent redemption slots:

- One redemption on a single web installation.
- One redemption on a single Windows installation.

A used slot cannot be reused on another device of that same platform. The code itself is shown only at creation; only its last four characters and redemption records remain in the portal.

Successful activation stays valid until the owner blocks the device. Blocking is checked on the next online license heartbeat (about once per minute) and is also enforced on the cloud synchronization API. A device that is offline cannot receive a remote block until it reconnects.

## Device identity

Web installations use a persistent local installation ID. Windows installations additionally keep their ID and secret in the Electron application's user-data folder so ordinary browser storage cleanup does not change the Windows installation identity.
