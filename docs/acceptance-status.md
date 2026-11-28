# Deployment and acceptance checkpoint

**Snapshot date:** 28 November 2026

**Initial web/API implementation:** `45dbe9f56383179f1227d3eed90b1690fa562271`

**Production application code commit:** `6fe09564ddce65ca0f79b9f6afbe6b69b724135f` (PR #22)

The current production deployment includes PR #22's Google-only platform-admin sign-in and operator provisioning boundary. Earlier PR #15 closed the global PostgreSQL function-default grant gap and stopped the guest map from recentering when a poll returns the same location. Route probes below record the behavior observed on 28 November 2026.

This records production deployment, hosted migration, drive-end validator evidence, public route probes, and Android domain-verification state. Signed-in end-to-end acceptance still needs an authorized platform administrator and disposable synthetic member credentials.

## Production deployment and route probes

The existing Vercel project `opentrack360` serves [track.srishanth.me](https://track.srishanth.me). A read-only Vercel project inspection confirmed the project root is `apps/web` and the build command is `npm run build`. The latest production deployment is READY at `6fe09564ddce65ca0f79b9f6afbe6b69b724135f` and aliased to the custom domain. The deployment includes the earlier guest viewer, API, public OAuth client configuration, release App Links association, and the Google admin sign-in routes.

| Production request | Observed result | What it proves |
| --- | --- | --- |
| `GET /` | HTTP 200 | The public site is serving. |
| `GET /admin` | HTTP 200; `X-Robots-Tag: noindex, nofollow, noarchive`; `Referrer-Policy: no-referrer` | The admin login shell loads without granting access to account data. |
| `GET /s/00000000-0000-0000-0000-000000000000` | HTTP 200; private no-store; no-referrer; noindex | Guest viewer shell loads without a share credential or location. |
| `GET /p/00000000-0000-0000-0000-000000000000` | HTTP 200; private no-store; no-referrer; noindex | Pet recovery shell loads without revealing pet details. |
| `GET /i` | HTTP 200 | Circle invitation landing route is deployed. |
| `GET /api/v1/me` without bearer | HTTP 401; no-store | Member API rejects a signed-out caller. |
| `GET /api/v1/admin/accounts` without admin session | HTTP 401; no-store | Account administration API rejects a signed-out caller. |
| `GET /api/v1/admin/session` | HTTP 200; `googleOAuthEnabled=false` | The production admin shell is live, while Google sign-in stays disabled until the Supabase Google provider is configured. |
| `GET /api/v1/admin/google/start` | HTTP 303 to the generic `/admin?auth=google-unavailable` state | The Google sign-in start route fails closed without sending an OAuth request or exposing a code. |
| `GET /api/v1/shares` without member bearer | HTTP 401; private no-store | Sender-only share list rejects a signed-out caller. |
| `GET /api/v1/public/shares/{unknown-id}` without bearer | HTTP 404 | A public ID by itself returns no location. |
| `GET /api/v1/auth/oauth-config` | HTTP 200; public client ID, `openid`, S256, and exact `/oauth/callback` URI | The first-party Supabase OAuth Server client is registered as public PKCE and has no client secret. |
| Supabase OAuth discovery | HTTP 200 | The project publishes its OAuth 2.1 issuer and authorization/token discovery endpoints. |
| `GET /.well-known/assetlinks.json` | HTTP 200; `application/json`; one statement for package `me.srishanth.opentrack360` and release SHA-256 `22:32:AD:A1:CA:CB:94:55:50:16:AB:83:68:D8:DF:48:DF:10:36:33:A9:E3:A1:63:88:2F:64:3E:D0:44:32:24` | Production serves the expected release association. Google's Digital Asset Links check reports `linked: true`; a read-only `adb pm get-app-links` check reports `track.srishanth.me: verified` on the connected emulator and both Moto G57 Power devices. Android reports user link selection disabled on the emulator and Moto; actual message-app taps remain unverified. |

These route probes verify shell and signed-out behavior; they do not substitute for valid-member or valid-share flows.

## Supabase hosted database

The ignored local `.env.local` targets the existing Supabase Free project `OpenTrack360` (`oxfcxucpzrvbifefnwvp`). Supabase CLI 3.4.0 is authenticated and linked to that project. No credential values are committed to Git or included in fixtures.

The hosted database already contained the OpenTrack360 private schema, but it had no migration ledger. Before changing the ledger, read-only checks verified the existing structures and function markers for the first six repository migrations. Those six versions were reconciled as already applied with `supabase migration repair`; the later migrations were applied with the Supabase CLI. The owner-only synthetic-admin migration `20261127000500` passed the isolated CI database suite. Migration `20261128000200` and, after PR #22, `20261128000300` passed clean-database CI and were applied through Supabase CLI to the existing production project. The remote ledger now reports all 12 repository migrations applied.

Read-only checks confirm the operator functions are executable by `postgres` only; `service_role`, `anon`, and `authenticated` cannot call the Google-admin grant function. `service_role` has no direct `INSERT`, `UPDATE`, or `DELETE` privilege on `private.member_accounts`, and the operator audit table has RLS enabled. The new global function default ACL contains only the `postgres` owner; `anon` and `authenticated` are absent, while the `public` schema still grants the required default `EXECUTE` to `service_role`. A production query found 34 `opentrack_*` functions, with zero executable by `anon` or `authenticated` and 34 executable by `service_role`. Migration `20261128000300` added the Google admin auth method and audited postgres-only grant function; it did not create or change any account. Earlier checks confirmed the one-time administrator bootstrap is consumed and an active platform-administrator record exists; no account identity or credential was read. A read-only Auth settings request using the publishable key on 28 November returned `disable_signup=true`, `mailer_autoconfirm=false`, and `phone_autoconfirm=false`; a fresh post-PR #22 check still reports Google disabled and no Google client ID configured.

On 28 November, a fresh Supabase CLI check confirmed that all 26 `private` tables have RLS enabled; `anon` and `authenticated` have neither `USAGE` on the `private` schema nor `SELECT` on `private.member_accounts`. The `storage.objects` table has RLS enabled and the `pet-photos` bucket is not public.

## Drive-end validator examples

The 9-minute movement-to-stop gap remains a negative case: the actual hosted `public.opentrack_share_event` validator leaves the share pending, and the guest read remains HTTP 200. The positive fixture supplies continuous qualifying movement evidence within the permitted transition window followed by five minutes of stationary evidence: the validator confirms the event, and the guest read returns HTTP 410 with no location or speed. Both cases were executed inside a transaction and rolled back. A read-only postcheck found no persisted fixture accounts, shares, or location samples.

## Build and test evidence

- `npm run test:api`: 30/30 passed after the OAuth and viewer updates.
- PR #22: `npm run test:api` 38/38, `npm run test:operator-admin` 7/7, `npm run typecheck`, and `npm run build` passed. The [Supabase database workflow](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46147569006) applied all migrations to a clean local database and passed the full pgTAP suite.
- `npm run typecheck`: passed.
- `npm run build`: passed and generated the guest share, pet recovery, invitation, admin, and versioned API routes.
- Redocly lint for `contracts/openapi.yaml`: passed; all 125 contract JSON examples parsed.
- The [Supabase database workflow](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46138607684) passed on PR #15, including operator helper tests, a clean local migration reset, and the full pgTAP suite. The migration is now applied to production.
- PR #18 replaced the 43-character fragments in the share and pet recovery response fixtures with a documented fixed non-secret marker. Its [Supabase database workflow](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46140894496) passed fixture generation, operator helper tests, a clean local migration reset, and pgTAP on rerun after a GitHub runner port conflict.
- `node --test scripts/operator-provision-admin.test.mjs` passed 6/6; the non-mutating CLI check verified the expected project and `postgres` database-management session.
- After PR #22 merged, the production deployment at `6fe09564ddce65ca0f79b9f6afbe6b69b724135f` reached READY on 28 November 2026. Production probes returned 200 for `/admin` and `/api/v1/admin/session`, with `googleOAuthEnabled=false`; `/api/v1/admin/google/start` returned the generic disabled redirect. Earlier shell checks for `/`, `/s/{id}`, `/p/{id}`, `/i`, `/oauth/consent`, and `/oauth/callback` returned 200; signed-out `/api/v1/shares` returned 401; an unknown public share without a secret returned 404. Guest shells returned `private, no-store`, `no-referrer`, and `noindex` headers. The release association contained the expected package and fingerprint.

## Remaining acceptance and provider prerequisites

- No signed-in account flow or valid guest share was exercised, and no synthetic account or active test link has been created. The production one-time administrator bootstrap is consumed; no existing admin credential was used or changed. The local-only, database-owner-gated synthetic-admin command and migration passed isolated CI, and all 12 migrations are applied to production.
- The Supabase project has no preview branch. [Supabase deployment guidance](https://supabase.com/docs/guides/deployment) says preview branching requires the Pro plan, which would add cost; no paid branch or additional project was created. After authorized admin access is available, provision two disposable synthetic members and run password rotation/disable, Circle isolation, location ingest, valid link revocation, and valid guest reads. No production member records were used as test data.
- Production admin-account creation remains blocked by configuration state. The owner-only operator command verifies the latest named Supabase server key and refuses a stale local `.env.local`; the current local key does not match that latest key. Vercel metadata still dates its production `SUPABASE_SECRET_KEY` record to 26 November, before the latest named server key was created on 27 November; the secret value was not retrieved. The `OPENTRACK_ADMIN_GOOGLE_EMAIL` variable is present in production, but its value was not decrypted. Supabase Auth currently reports the external Google provider disabled with no client ID configured; public signup remains disabled. Configure the Google Web OAuth client in Supabase Auth and align `.env.local` and Vercel to the latest server key before running the operator command.
- The Supabase CLI's unfiltered API-key listing unexpectedly included legacy `service_role` key material. No key value was copied into repository files or repeated in the acceptance report. The legacy key remains listed in Supabase metadata and must be revoked or rotated by the designated operator.
- OAuth Server setup is live: authorization path `/oauth/consent`, dynamic registration disabled, a public Android PKCE client with `openid`, no client secret, and exact callback `https://track.srishanth.me/oauth/callback`. Production `/api/v1/auth/oauth-config` returns HTTP 200 with the issuer, authorization endpoint, token exchange and refresh endpoints, public client ID, exact callback, `responseType=code`, `codeChallengeMethod=S256`, and `openid` scope. Android OAuth Authorization Code + PKCE is implemented in `android/implementation` at `0a0aecf88eb35575ba2b33c3bc93cb527ee23b37`, included in release candidate `android-v1.0.0-rc.3`. Open PR #4 is at `981c070fd95a927a3e8da6a154c7293e9a35f801`; Android runs [46141859305](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46141859305) and [46141863023](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46141863023), database run [46141863031](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46141863031), and its Vercel preview all pass. Its 107 Android unit tests cover PKCE, callback/state validation, pending-state encryption, expiry, and redaction. A real OAuth member sign-in/exchange, refresh, password change, and logout still need a synthetic member account.
- OAuth Server setup for Android is live: authorization path `/oauth/consent`, dynamic registration disabled, a public Android PKCE client with `openid`, no client secret, and exact callback `https://track.srishanth.me/oauth/callback`. The Android OAuth Authorization Code + PKCE implementation remains in open PR #4 at `dba9432096018dc9d4f8c25e8b1ec6e2caa9bda0`; its Android checks, database workflow, and Vercel preview currently pass. A real OAuth member sign-in/exchange, refresh, password change, and logout still need a synthetic member account. This Android OAuth Server client is separate from the Google external provider used by `/admin`.
- Android's release association is live and domain verification is confirmed by Google and read-only package checks. The Android acceptance report records user link selection disabled on both the emulator and Moto, and the implicit app-launch attempt was blocked by automatic review. A real external messaging-app tap and user-selected app dispatch remain unverified; no app default was forced or changed.
- FCM receipt testing needs Firebase server credentials and an opted-in test device.
- Weather and flight feeds remain unavailable until a free commercial source suitable for this product is confirmed. The map uses MapLibre with OpenFreeMap; attribution is required, there is no SLA, and tile requests disclose the viewed map area to the tile provider. See [feature scope](feature-scope.md).
- The owner confirmed OpenTrack360 is a personal project. The existing Vercel Hobby and Supabase Free setup remains in use; no paid upgrade or preview branch is needed for the current scope.
