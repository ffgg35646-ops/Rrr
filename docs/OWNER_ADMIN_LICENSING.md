# RRR Owner Admin and Device Licensing

## Owner portal

The independent owner portal is available at `/admin`. It is separate from store-user accounts and does not appear in the RRR application navigation.

Configure these server environment variables before using it:

- `OWNER_ADMIN_USERNAME`: owner-only login name.
- `OWNER_ADMIN_PASSWORD`: strong owner-only password.
- `OWNER_ADMIN_SECRET`: stable random secret of at least 32 characters. Keep it unchanged so existing owner sessions and activation-code hashes remain valid. If omitted, `SESSION_SECRET` is used.

The portal can manage registrations and activation records for connected service clients.

## Windows offline edition boundary

The current Windows portable RRR build is deliberately offline-only. It does not sign in to the hosted service, create cloud device-pairing codes, synchronize with MongoDB, or call the remote license API. Its local administrator and business records remain in the Windows user profile.

Accordingly, the current Windows portable build does not start a seven-day cloud trial and is not controlled by the owner portal's remote block/unblock actions. Do not describe this edition as a remotely licensed or paired Windows device. The device-management screen in the web edition can still display and unlink legacy registrations created by older connected builds.

## Connected client trial and activation

A connected client starts its seven-day trial on its first successful online license check after login. An installation must connect online at least once to register and start the trial. A previously registered connected device can continue using its locally cached entitlement until the trial expiry; a first-time offline connected-client installation must connect before it can enter the app.

After the seven days, the connected client requires an activation code. A code generated in the owner portal has independent redemption slots for the platform types supported by the connected-client API. A used slot cannot be reused on another device of the same platform. The code itself is shown only at creation; only its last four characters and redemption records remain in the portal.

Successful activation stays valid until the owner blocks the connected device. Blocking is checked on the next online license heartbeat (about once per minute) and is also enforced on the cloud synchronization API. A client that is offline cannot receive a remote block until it reconnects.

## Device identity

The offline Windows portable edition stores its local device identity in the Electron application's user-data folder so ordinary browser storage cleanup does not change the local installation identity. This identity is for stable local installation identification only; it is not a cloud pairing credential.
