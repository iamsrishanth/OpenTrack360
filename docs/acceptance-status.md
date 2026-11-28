# Deployment and acceptance checkpoint

**Snapshot date:** 28 November 2026

**Initial web/API implementation:** `45dbe9f56383179f1227d3eed90b1690fa562271`

**Production application code commit:** `68f9c2181f746e26d19fddd9514dda088671e188` (PR #31)

The production application revision exercised by the live acceptance checks was main commit `224c41d2eb5f4570bb9401ba4b4a29d34c37ac08` (PR #34), READY and aliased to the custom domain. The Supabase Google provider is enabled and configured with the Google Web OAuth client. The first sign-in failure (`invalid_client`, 14:31:27 UTC) predates the provider configuration update around 14:36–14:38 UTC. Auth logs from 14:39 through 16:15 UTC contain no `invalid_client` or OAuth exchange errors. The account owner confirmed that a fresh Google sign-in opened `/admin`; a read-only Supabase CLI query found one Google identity linked to one active platform-admin record. The production allowlist matches the requested account; its sensitive Vercel value was not read back. Earlier PR #15 closed the global PostgreSQL function-default grant gap and stopped the guest map from recentering when a poll returns the same location. Route probes below record the behavior observed on 28 November 2026.

This records production deployment, hosted migrations, drive-end validator evidence, public route probes, Google administrator sign-in, synthetic member acceptance, and Android domain-verification state. Member acceptance used disposable accounts only; credentials and the active share fragment remain in a local user-private file.

## Production deployment and route probes

The existing Vercel project `opentrack360` serves [track.srishanth.me](https://track.srishanth.me). A read-only Vercel project inspection confirmed the project root is `apps/web` and the build command is `npm run build`. At the start of the live API acceptance, the latest deployment was main commit `224c41d2eb5f4570bb9401ba4b4a29d34c37ac08` (PR #34), reported READY and aliased to the custom domain. The application includes the guest viewer, API, public OAuth client configuration, release App Links association, and Google admin sign-in routes.

| Production request | Observed result | What it proves |
| --- | --- | --- |
| `GET /` | HTTP 200 | The public site is serving. |
| `GET /admin` | HTTP 200; `X-Robots-Tag: noindex, nofollow, noarchive`; `Referrer-Policy: no-referrer` | The admin login shell loads without granting access to account data. |
| `GET /s/00000000-0000-0000-0000-000000000000` | HTTP 200; private no-store; no-referrer; noindex | Guest viewer shell loads without a share credential or location. |
| `GET /p/00000000-0000-0000-0000-000000000000` | HTTP 200; private no-store; no-referrer; noindex | Pet recovery shell loads without revealing pet details. |
| `GET /i` | HTTP 200 | Circle invitation landing route is deployed. |
| `GET /api/v1/me` without bearer | HTTP 401; no-store | Member API rejects a signed-out caller. |
| `GET /api/v1/admin/accounts` without admin session | HTTP 401; no-store | Account administration API rejects a signed-out caller. |
| `GET /api/v1/admin/session` | HTTP 200; `Cache-Control: no-store`; sets the `ot_admin_csrf` cookie and returns `csrfToken` plus `googleOAuthEnabled=true`. It does not report an authenticated state. | The response bootstraps the admin sign-in shell only. Signed-out `GET /api/v1/admin/accounts` returns 401. A separate fresh Google sign-in opened `/admin`, and the linked identity was confirmed in a read-only database count. |
| `GET /api/v1/admin/google/start` | HTTP 303; redirects to the project's Supabase `/auth/v1/authorize` endpoint | The production route starts the Google sign-in flow. The owner confirmed a fresh sign-in reached `/admin`. |
| `GET /api/v1/shares` without member bearer | HTTP 401; private no-store | Sender-only share list rejects a signed-out caller. |
| `GET /api/v1/public/shares/{unknown-id}` without bearer | HTTP 404 | A public ID by itself returns no location. |
| `GET /api/v1/auth/oauth-config` | HTTP 200; public client ID, `openid`, S256, and exact `/oauth/callback` URI | The first-party Supabase OAuth Server client is registered as public PKCE and has no client secret. |
| Supabase OAuth discovery | HTTP 200 | The project publishes its OAuth 2.1 issuer and authorization/token discovery endpoints. |
| `GET /.well-known/assetlinks.json` | HTTP 200; `application/json`; one statement for package `me.srishanth.opentrack360` and release SHA-256 `22:32:AD:A1:CA:CB:94:55:50:16:AB:83:68:D8:DF:48:DF:10:36:33:A9:E3:A1:63:88:2F:64:3E:D0:44:32:24` | Production serves the expected release association. Google's Digital Asset Links check reports `linked: true`; a read-only `adb pm get-app-links` check reports `track.srishanth.me: verified` on the connected emulator and both Moto G57 Power devices. Android reports user link selection disabled on the emulator and Moto; actual message-app taps remain unverified. |

These route probes verify shell and signed-out behavior; they do not substitute for valid-member or valid-share flows.

## Supabase hosted database

The ignored local `.env.local` targets the existing Supabase Free project `OpenTrack360` (`oxfcxucpzrvbifefnwvp`). Supabase CLI 3.4.0 is authenticated and linked to that project. No credential values are committed to Git or included in fixtures.

The hosted database already contained the OpenTrack360 private schema, but it had no migration ledger. Before changing the ledger, read-only checks verified the existing structures and function markers for the first six repository migrations. Those six versions were reconciled as already applied with `supabase migration repair`; the later migrations were applied with the Supabase CLI. The owner-only synthetic-admin migration `20261127000500` passed the isolated CI database suite. Migration `20261128000200` and, after PR #22, `20261128000300` passed clean-database CI and were applied through Supabase CLI to the existing production project. The remote ledger now reports all 12 repository migrations applied.

Read-only checks confirm the Google-admin grant and operator provisioning functions are executable by `postgres` only; `service_role`, `anon`, and `authenticated` cannot call them. `service_role` has no direct `INSERT`, `UPDATE`, or `DELETE` privilege on `private.member_accounts`, and the operator audit table has RLS enabled. Across the 37 `opentrack_*` functions, `anon` and `authenticated` have no execute access; `service_role` can execute 35, while the two private operator functions are postgres-only. PostgreSQL's public function default ACL grants execute to `postgres` and `service_role`, not `anon` or `authenticated`. Migration `20261128000300` added the Google admin auth method and audited postgres-only grant function. The requested Google-only administrator was created through the audited owner-only operator command; the existing administrator was preserved, sharing was disabled for the new account, and the operator audit record was verified. Production has two active administrator records, and a read-only query confirms the newly provisioned Google-only administrator has one linked Google identity. The one-time administrator bootstrap remains consumed. Auth settings still report `disable_signup=true`, `mailer_autoconfirm=false`, and `phone_autoconfirm=false`; the public settings endpoint omits Google provider state.

On 28 November, Supabase CLI 3.4.0 validated the provider configuration targeting `oxfcxucpzrvbifefnwvp`. The provider client ID matches the private Google OAuth client file. `config push` reports the declared Auth configuration up to date; the remote API masks provider secrets, so the literal value cannot be read back. A direct Google token-endpoint probe with an intentionally invalid authorization code returned `invalid_grant` rather than `invalid_client`. Production `/api/v1/admin/google/start` returns HTTP 303 to Supabase Auth, which redirects to Google's authorization endpoint. After the provider update, the owner completed a fresh Google sign-in and confirmed `/admin` opened; a read-only database query confirmed exactly one linked Google identity on an active platform-admin record. The production allowlist is set to the requested address, but its sensitive Vercel value remains masked.

The web callback now emits only fixed failure-stage names and, for a Supabase exchange rejection, the numeric HTTP status. It never logs the authorization code, PKCE verifier, email, response body, or tokens. A content-free success event is written only after the admin session is registered. The API test suite includes a redaction check for the failure path.

On 28 November, a fresh production query confirmed that all 27 `private` tables have RLS enabled; `anon` and `authenticated` have neither `USAGE` on the `private` schema nor `SELECT` on `private.member_accounts`. The `storage.objects` table has RLS enabled and the `pet-photos` bucket is not public.

## Drive-end validator examples

The 9-minute movement-to-stop gap remains a negative case: the actual hosted `public.opentrack_share_event` validator leaves the share pending, and the guest read remains HTTP 200. The positive fixture supplies continuous qualifying movement evidence within the permitted transition window followed by five minutes of stationary evidence: the validator confirms the event, and the guest read returns HTTP 410 with no location or speed. Both cases were executed inside a transaction and rolled back. A read-only postcheck found no persisted fixture accounts, shares, or location samples.

## Production synthetic member and guest acceptance

On 28 November, the owner-authorized local operator provisioned two disposable members through the production admin API. Both temporary passwords were rotated through `POST /me/password`; each member owns a different standard Circle. No production member records were used. The checks ran against the production API and deployed public viewer:

| Flow | Observed result | What it proves |
| --- | --- | --- |
| Synthetic operator admin login and member provisioning | HTTP 200 login; `POST /admin/accounts` returned HTTP 201 with forced password rotation | The deployed private account-administration route provisions members through the supported workflow. |
| Member password rotation and profile | `POST /me/password` HTTP 200; fresh login and `GET /me` HTTP 200 with `sharingEpoch` | A member can complete the required first-password rotation and read the API state needed for location uploads. |
| Circle isolation | `POST /circles` HTTP 201 for each synthetic member | The members own separate Circles. |
| Time-limited guest link and location ingest | `POST /shares` HTTP 201; a two-sample `POST /locations/batch` accepted both samples | The sender can create a time link and submit synthetic movement fixes with speed. |
| Valid public guest read | `GET /api/v1/public/shares/{id}` with the secret only in `Authorization: Bearer …` returned HTTP 200 and a latest location containing latitude, longitude, accuracy, captured time, and numeric speed | The deployed guest API serves the expected synthetic movement payload. The fragment was not sent in the request URL. |
| Invalid secret | HTTP 404 with no location or speed fields | An invalid credential receives no location data. |
| Revocation | `DELETE /shares/{id}` returned HTTP 200 twice; the valid-secret guest read then returned HTTP 410 with no location fields | Revocation is idempotent and terminal. |
| Expiry | The guest read returned HTTP 200 before expiry and HTTP 410 after expiry, with no location fields | Expiration is enforced by the deployed API. |
| Sender link list and viewer shell | `GET /shares` returned HTTP 200 without the link URL or secret; `GET /s/{id}` returned HTTP 200 | The sender list does not repeat the secret, and the deployed web viewer shell loads. |

The private Android handoff is at `%LOCALAPPDATA%\OpenTrack360\release-test-20261128\android-handoff.json`. It contains the two synthetic logins, their separate Circle IDs, and one active time-limited guest link. It is outside the repository and must be deleted after Android device acceptance. The active link belongs to `memberA`, which is ready for immediate device testing. `memberB` may return HTTP 429 until its 15-minute sign-in rate-limit window expires. Test records remain until Android confirms device testing, then only these disposable records and the synthetic operator should be removed.

## Build and test evidence

- `npm run test:api`: 30/30 passed after the OAuth and viewer updates.
- PR #22: `npm run test:api` 38/38, `npm run test:operator-admin` 7/7, `npm run typecheck`, and `npm run build` passed. The [Supabase database workflow](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46147569006) applied all migrations to a clean local database and passed the full pgTAP suite.
- `npm run typecheck`: passed.
- `npm run build`: passed and generated the guest share, pet recovery, invitation, admin, and versioned API routes.
- Redocly lint for `contracts/openapi.yaml`: passed; all 125 contract JSON examples parsed.
- The admin OAuth callback diagnostics change passed `npm run test:api` 38/38, `npm run typecheck`, `npm run build`, and `npm audit --audit-level=high` with zero vulnerabilities. The added test verifies that an upstream OAuth error body, email, and authorization code do not enter application log records.
- Rechecked against the source tree at `04e4d854cecda63f5f479d6cb803b32bc8362daa`: `npm run test:api` passed 37/37, `npm run test:operator-admin` passed 8/8, `npm run typecheck`, `npm run build`, Redocly lint, and parsing all 125 JSON fixtures passed.
- `supabase migration list --remote=oxfcxucpzrvbifefnwvp` reports all 12 local migration versions equal to the production ledger. PR #4's database workflow run `46143431976` passed at Android head `dba9432096018dc9d4f8c25e8b1ec6e2caa9bda0`; the workflow resets a clean local Supabase database and runs the PgTAP suite, including contract-generated drive-end examples.
- The [Supabase database workflow](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46138607684) passed on PR #15, including operator helper tests, a clean local migration reset, and the full pgTAP suite. The migration is now applied to production.
- PR #18 replaced the 43-character fragments in the share and pet recovery response fixtures with a documented fixed non-secret marker. Its [Supabase database workflow](https://github.com/iamsrishanth/OpenTrack360/actions/runs/46140894496) passed fixture generation, operator helper tests, a clean local migration reset, and pgTAP on rerun after a GitHub runner port conflict.
- `node --test scripts/operator-provision-admin.test.mjs` passed 6/6; the non-mutating CLI check verified the expected project and `postgres` database-management session.
- PR #32 merged as `22b31845fc7f62d36f7ab544a8ef54b1e0ef40c3`. Its Vercel preview passed, the Supabase database workflow passed a local stack start, clean migration reset, and full pgTAP suite, and its production deployment is READY with `track.srishanth.me` assigned.
- After PR #25, Vercel reported application deployment `8dd808bb6699ee81d61c5e400b0619f4274ff41f` READY. Documentation-only production deployments from PRs #26 (`85a3710494c1d222dc4aa30284c7ac4581c781a9`), #27 (`6a02651d72183979922b97153a131faa96f1b4b2`), and #28 (`77c7b0171d1194ef8ad9441006ee07ccdb9b4ba6`) also reached READY with the custom-domain alias. Production `/api/v1/admin/session` returned HTTP 200 with the Google sign-in affordance configured and no authenticated session; `/api/v1/admin/google/start` returned HTTP 303 and set a Secure, HttpOnly PKCE cookie. Earlier shell checks for `/`, `/s/{id}`, `/p/{id}`, `/i`, `/oauth/consent`, and `/oauth/callback` returned 200; signed-out `/api/v1/shares` returned 401; an unknown public share without a secret returned 404. Guest shells returned `private, no-store`, `no-referrer`, and `noindex` headers. The release association contains the expected package and fingerprint.

## Remaining acceptance and provider prerequisites

- The Google-only administrator is provisioned and has completed a browser sign-in; the linked Google identity is confirmed by a read-only database count. Two synthetic members in separate Circles, password rotation, location upload, guest viewing, invalid-secret handling, expiry, and revocation have been verified against production. The production one-time administrator bootstrap remains consumed, and the existing administrator was preserved. The local-only, database-owner-gated operator command and migration passed isolated CI; all 12 migrations are applied to production.
- Android device acceptance against the private handoff is the next checkpoint. It can exercise member login, separate Circle membership, the active guest link, and fresh location display. The Android PKCE/OAuth app flow, external messaging-app link taps, and post-device cleanup remain pending. Public signup remains disabled. The local `.env.local` server key and Vercel production `SUPABASE_SECRET_KEY` were updated to the current named project server key; secret values were not disclosed.
- A Supabase CLI API-key metadata listing shows the named `opentrack360_server_20261127` key and the legacy `service_role` key. The listing did not provide a revocation field, and no key was changed or revoked in this task; the separate legacy-key rotation/revocation must be confirmed by the operator who owns that change.
- OAuth Server setup for Android is live: authorization path `/oauth/consent`, dynamic registration disabled, a public Android PKCE client with `openid`, no client secret, and exact callback `https://track.srishanth.me/oauth/callback`. The Android OAuth Authorization Code + PKCE implementation remains in open draft PR #4 at `dba9432096018dc9d4f8c25e8b1ec6e2caa9bda0`; its Android checks, database workflow, and Vercel preview pass. The production member tests above used username/password; an Android Google/OAuth exchange, refresh, password-change, and logout run against these synthetic accounts remains unverified. This Android OAuth Server client is separate from the Google external provider used by `/admin`.
- Android's release association is live: Google's Digital Asset Links check reports linked, and `adb` previously verified the domain on an emulator and Moto G57 Power RC1 before it disconnected. User link selection remains disabled, no device is connected in this checkout, and an actual external messaging-app tap remains unverified. No app default was forced or changed.
- FCM receipt testing needs Firebase server credentials and an opted-in test device.
- Weather and flight feeds remain unavailable until a free commercial source suitable for this product is confirmed. The map uses MapLibre with OpenFreeMap; attribution is required, there is no SLA, and tile requests disclose the viewed map area to the tile provider. See [feature scope](feature-scope.md).
- The owner confirmed OpenTrack360 is a personal project. The existing Vercel Hobby and Supabase Free setup remains in use; no paid upgrade or preview branch is needed for the current scope.
