# Deployment and acceptance checkpoint

**Snapshot date:** 28 November 2026

**Initial web/API implementation:** `45dbe9f56383179f1227d3eed90b1690fa562271`

**Production application code commit:** `8dd808bb6699ee81d61c5e400b0619f4274ff41f` (PR #25)

The current production deployment includes PR #25's scoped Google administrator provisioning fix. The Supabase Google provider is now enabled, and the requested Google-only administrator account was provisioned through the audited database-owner path. The first interactive sign-in failed at Google's token exchange because Supabase had an invalid client secret; the provider configuration has since been updated from the private OAuth client credentials. A fresh browser sign-in and identity link remain to be verified. Earlier PR #15 closed the global PostgreSQL function-default grant gap and stopped the guest map from recentering when a poll returns the same location. Route probes below record the behavior observed on 28 November 2026.

This records production deployment, hosted migration, drive-end validator evidence, public route probes, and Android domain-verification state. Signed-in member acceptance still needs the administrator's first successful sign-in and disposable synthetic member credentials.

## Production deployment and route probes

The existing Vercel project `opentrack360` serves [track.srishanth.me](https://track.srishanth.me). A read-only Vercel project inspection confirmed the project root is `apps/web` and the build command is `npm run build`. The latest production deployment is READY at docs-only commit `85a3710494c1d222dc4aa30284c7ac4581c781a9`, based on application code commit `8dd808bb6699ee81d61c5e400b0619f4274ff41f`, and aliased to the custom domain. The application includes the guest viewer, API, public OAuth client configuration, release App Links association, and Google admin sign-in routes.

| Production request | Observed result | What it proves |
| --- | --- | --- |
| `GET /` | HTTP 200 | The public site is serving. |
| `GET /admin` | HTTP 200; `X-Robots-Tag: noindex, nofollow, noarchive`; `Referrer-Policy: no-referrer` | The admin login shell loads without granting access to account data. |
| `GET /s/00000000-0000-0000-0000-000000000000` | HTTP 200; private no-store; no-referrer; noindex | Guest viewer shell loads without a share credential or location. |
| `GET /p/00000000-0000-0000-0000-000000000000` | HTTP 200; private no-store; no-referrer; noindex | Pet recovery shell loads without revealing pet details. |
| `GET /i` | HTTP 200 | Circle invitation landing route is deployed. |
| `GET /api/v1/me` without bearer | HTTP 401; no-store | Member API rejects a signed-out caller. |
| `GET /api/v1/admin/accounts` without admin session | HTTP 401; no-store | Account administration API rejects a signed-out caller. |
| `GET /api/v1/admin/session` | HTTP 200; `googleOAuthEnabled=true`; `authenticated=false` | The production shell is configured to show the Google sign-in affordance; this flag does not verify Supabase provider credentials or establish an admin session. |
| `GET /api/v1/admin/google/start` | HTTP 303; Secure, HttpOnly PKCE cookie | The production route starts the Google sign-in flow. The Supabase provider was configured separately; a fresh browser callback and session still need verification. |
| `GET /api/v1/shares` without member bearer | HTTP 401; private no-store | Sender-only share list rejects a signed-out caller. |
| `GET /api/v1/public/shares/{unknown-id}` without bearer | HTTP 404 | A public ID by itself returns no location. |
| `GET /api/v1/auth/oauth-config` | HTTP 200; public client ID, `openid`, S256, and exact `/oauth/callback` URI | The first-party Supabase OAuth Server client is registered as public PKCE and has no client secret. |
| Supabase OAuth discovery | HTTP 200 | The project publishes its OAuth 2.1 issuer and authorization/token discovery endpoints. |
| `GET /.well-known/assetlinks.json` | HTTP 200; `application/json`; one statement for package `me.srishanth.opentrack360` and release SHA-256 `22:32:AD:A1:CA:CB:94:55:50:16:AB:83:68:D8:DF:48:DF:10:36:33:A9:E3:A1:63:88:2F:64:3E:D0:44:32:24` | Production serves the expected release association. Google's Digital Asset Links check reports `linked: true`; a read-only `adb pm get-app-links` check reports `track.srishanth.me: verified` on the connected emulator and both Moto G57 Power devices. Android reports user link selection disabled on the emulator and Moto; actual message-app taps remain unverified. |

These route probes verify shell and signed-out behavior; they do not substitute for valid-member or valid-share flows.

## Supabase hosted database

The ignored local `.env.local` targets the existing Supabase Free project `OpenTrack360` (`oxfcxucpzrvbifefnwvp`). Supabase CLI 3.4.0 is authenticated and linked to that project. No credential values are committed to Git or included in fixtures.

The hosted database already contained the OpenTrack360 private schema, but it had no migration ledger. Before changing the ledger, read-only checks verified the existing structures and function markers for the first six repository migrations. Those six versions were reconciled as already applied with `supabase migration repair`; the later migrations were applied with the Supabase CLI. The owner-only synthetic-admin migration `20261127000500` passed the isolated CI database suite. Migration `20261128000200` and, after PR #22, `20261128000300` passed clean-database CI and were applied through Supabase CLI to the existing production project. The remote ledger now reports all 12 repository migrations applied.

Read-only checks confirm the Google-admin grant and operator provisioning functions are executable by `postgres` only; `service_role`, `anon`, and `authenticated` cannot call them. `service_role` has no direct `INSERT`, `UPDATE`, or `DELETE` privilege on `private.member_accounts`, and the operator audit table has RLS enabled. Across the 37 `opentrack_*` functions, `anon` and `authenticated` have no execute access; `service_role` can execute 35, while the two private operator functions are postgres-only. PostgreSQL's public function default ACL grants execute to `postgres` and `service_role`, not `anon` or `authenticated`. Migration `20261128000300` added the Google admin auth method and audited postgres-only grant function. The requested Google-only administrator was later created through the audited owner-only operator command; the existing administrator was preserved, sharing was disabled for the new account, and the operator audit record was verified. Production currently has two active administrator records, including one Google-only record, and zero linked Google identities. The one-time administrator bootstrap remains consumed. Auth settings still report `disable_signup=true`, `mailer_autoconfirm=false`, and `phone_autoconfirm=false`; the public settings endpoint omits Google provider state.

On 28 November, Supabase CLI 3.4.0 validated a minimal config targeting `oxfcxucpzrvbifefnwvp`; `config push --remote=oxfcxucpzrvbifefnwvp --yes` succeeded with only the Google provider fields declared. The provider client ID matches the local private Google OAuth client file. Supabase masks provider secrets in remote reads, so the CLI cannot confirm the secret by reading it back. A direct Google token-endpoint probe with an intentionally invalid authorization code returned `invalid_grant` rather than `invalid_client`, confirming that Google accepted the client credentials without completing a user sign-in. A live production request now returns HTTP 303 from `/api/v1/admin/google/start`, followed by HTTP 302 from Supabase Auth to `accounts.google.com/o/oauth2/v2/auth`; this verifies that Supabase routes the configured provider to Google. The earlier failed production attempt logged `invalid_client`. The user-authorized consent, code exchange, and admin session remain the end-to-end check.

On 28 November, a fresh production query confirmed that all 27 `private` tables have RLS enabled; `anon` and `authenticated` have neither `USAGE` on the `private` schema nor `SELECT` on `private.member_accounts`. The `storage.objects` table has RLS enabled and the `pet-photos` bucket is not public.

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
- After PR #25, Vercel reported application deployment `8dd808bb6699ee81d61c5e400b0619f4274ff41f` READY. Documentation PR #26 then produced the latest READY production deployment at `85a3710494c1d222dc4aa30284c7ac4581c781a9`, aliased to the custom domain. Production `/api/v1/admin/session` returned HTTP 200 with the Google sign-in affordance configured and no authenticated session; `/api/v1/admin/google/start` returned HTTP 303 and set a Secure, HttpOnly PKCE cookie. Earlier shell checks for `/`, `/s/{id}`, `/p/{id}`, `/i`, `/oauth/consent`, and `/oauth/callback` returned 200; signed-out `/api/v1/shares` returned 401; an unknown public share without a secret returned 404. Guest shells returned `private, no-store`, `no-referrer`, and `noindex` headers. The release association contains the expected package and fingerprint.

## Remaining acceptance and provider prerequisites

- The requested Google-only admin record is provisioned, but no browser sign-in has completed and its Google identity is not yet linked. A fresh `/admin` sign-in must confirm the provider secret update. No synthetic member accounts or active guest test link have been created yet. The production one-time administrator bootstrap remains consumed; the existing administrator was preserved. The local-only, database-owner-gated operator command and migration passed isolated CI, and all 12 migrations are applied to production.
- The Supabase project has no preview branch. [Supabase deployment guidance](https://supabase.com/docs/guides/deployment) says preview branching requires the Pro plan, which would add cost; no paid branch or additional project was created. After authorized admin access is available, provision two disposable synthetic members and run password rotation/disable, Circle isolation, location ingest, valid link revocation, and valid guest reads. No production member records were used as test data.
- A fresh user-initiated Google sign-in is still required to verify the Supabase code exchange and link the admin identity. Then create two disposable members in separate Circles, exercise member provisioning/password change and sharing, and create a valid active share with its credential stored in a local user-private file for Android acceptance. No production member records are to be used as test data. Public signup remains disabled. The local `.env.local` server key and Vercel production `SUPABASE_SECRET_KEY` were updated to the current named project server key; secret values were not disclosed.
- A Supabase CLI API-key metadata listing shows the named `opentrack360_server_20261127` key and the legacy `service_role` key. The listing did not provide a revocation field, and no key was changed or revoked in this task; the separate legacy-key rotation/revocation must be confirmed by the operator who owns that change.
- OAuth Server setup for Android is live: authorization path `/oauth/consent`, dynamic registration disabled, a public Android PKCE client with `openid`, no client secret, and exact callback `https://track.srishanth.me/oauth/callback`. The Android OAuth Authorization Code + PKCE implementation remains in open PR #4 at `dba9432096018dc9d4f8c25e8b1ec6e2caa9bda0`; its Android checks, database workflow, and Vercel preview pass. A real OAuth member sign-in/exchange, refresh, password change, and logout still need a synthetic member account. This Android OAuth Server client is separate from the Google external provider used by `/admin`.
- Android's release association is live: Google's Digital Asset Links check reports linked, and `adb` previously verified the domain on an emulator and Moto G57 Power RC1 before it disconnected. User link selection remains disabled, no device is connected in this checkout, and an actual external messaging-app tap remains unverified. No app default was forced or changed.
- FCM receipt testing needs Firebase server credentials and an opted-in test device.
- Weather and flight feeds remain unavailable until a free commercial source suitable for this product is confirmed. The map uses MapLibre with OpenFreeMap; attribution is required, there is no SLA, and tile requests disclose the viewed map area to the tile provider. See [feature scope](feature-scope.md).
- The owner confirmed OpenTrack360 is a personal project. The existing Vercel Hobby and Supabase Free setup remains in use; no paid upgrade or preview branch is needed for the current scope.
