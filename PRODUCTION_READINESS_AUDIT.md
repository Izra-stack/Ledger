# AgriLedger production readiness audit

**Reviewed:** 4 December 2026  
**Verdict:** **NOT READY FOR PRODUCTION**

This audit combines source/configuration review with the checks listed below. It does not claim a successful live login, end-to-end workflow, production deployment, database migration, or restore. The local API environment is development-only and its configured Neon host did not resolve from this environment, so the intended production database and its records were not inspected or changed.

## Initial status against the remaining requirements

| Area | Status | Evidence |
|---|---|---|
| Frontend/API source and configuration | PARTIALLY DONE | Source reviewed and builds/lint pass; live workflows are not verified. |
| Production Neon target/connectivity | BLOCKED | Local API config is `development` / `neondb` / `agriledger_app`; DNS for that host returns `ENOTFOUND`. Production target is unknown. |
| Schema/migrations | BLOCKED | Migration files reviewed; live migration history, clean migration, and upgrade migration cannot be checked. |
| Registry dependency audit | BLOCKED | Frontend and API registry requests fail with `ENOTFOUND registry.npmjs.org`. |
| Vercel build/output/SPA routing | PARTIALLY DONE | `vercel.json` added, JSON parses, Vite build passes; Preview and direct URL behavior are untested. |
| Backend hosting/production environment | NOT IMPLEMENTED | No API provider, production URL, or deployment environment is configured. |
| Firebase production setup | PARTIALLY DONE | Local browser config and backend Admin integration exist; Firebase Console settings and production identity are unverified. |
| Security/proxy/pool/rate settings | PARTIALLY DONE | API CSP and scoped in-process limits added; Vercel baseline headers, configurable proxy and pool settings added; production behavior untested. |
| Authentication/CRUD/financial integration tests | BLOCKED | Three pure financial helper tests run; Firebase/database/browser are unavailable, and a Supertest loopback attempt failed with sandbox `EACCES`. |
| Production data cleanup | BLOCKED | Local API target is development; production target/records are unknown; no rows deleted. |
| Backups/restore | NOT IMPLEMENTED | No provider policy, RPO/RTO, or successful restore rehearsal. |
| Git/README review | PARTIALLY DONE | No unmerged index entries/conflict markers; README has both staged and unstaged edits. No commit created. |

## Changes made in this follow-up

- Added `vercel.json` with the Vite build/output settings, SPA fallback, and baseline response headers.
- Enabled a strict CSP for API responses; the Vercel browser CSP remains pending exact API/Firebase origins and Preview testing.
- Made `TRUST_PROXY_HOPS` a required production setting (local default 0) and `DATABASE_POOL_MAX` configurable (default 5; allowed 1–20).
- Added per-process rate limits for auth checks, financial writes, imports, and reports alongside the general API limit.
- Added Preview, release, rollback, and restore steps to README. RPO/RTO and provider backup configuration still require owner/provider decisions.
- No production data was changed.

## A. Executive summary

AgriLedger has a React/TypeScript/Vite frontend, an Express/TypeScript API, PostgreSQL SQL migrations, and Firebase Authentication. The source contains role-aware API routes, request validation, parameterized SQL, transaction handling for important writes, a health endpoint, and a guarded development seed command. The frontend and server compile, ESLint passes, and the three existing financial helper tests pass.

It is not ready to deploy because the intended production database and Firebase Console settings could not be verified, the API host and Preview are not configured, the frontend CSP needs exact production origins, dependency vulnerability status could not be checked against npm's registry, and the suite has no live API/browser business-flow coverage. Production data cleanup and migration state are also unverified. A Vercel SPA config and generic rollback instructions now exist, but neither has been exercised on a deployment.

## B. Project and file cleanup

- Removed the unused starter asset `public/vite.svg` and unused `src/data/staffRequestUpdates.ts`.
- Removed dead browser-only demo datasets, preview persistence, and local CSV/Excel importer code from the `src/data` modules. Those modules now retain only types and utilities still referenced by API-backed screens. This prevents those obsolete fixtures from being reused accidentally.
- Removed frontend-only `papaparse`, `read-excel-file`, and `@types/papaparse` dependencies; the API retains the CSV/Excel packages it uses. Removed the unused `agriledger-frontend` local file dependency from the API package. Updated both lockfiles offline.
- Corrected stale seed-script comments. The development seed data remains in `server/src/db/seed.ts`; it requires explicit opt-in and refuses production. Keep it only for disposable development databases.
- Updated financial report default dates to the current month through today rather than a fixed November 2026 range.
- Kept `.backups/pre-firebase-auth.dump` and `.backups/system-roots.pem`. The dump may be needed for recovery and the PEM file's provenance/use is unclear; review them manually before sharing or packaging this ignored folder.
- The ignored `.env` files are not tracked by Git. The repository scan found no committed private-key markers or credential-bearing database URLs; only placeholders in `server/.env.example` matched. This is a static scan, not a provider-side secret scan.
- `README.md` is modified both in the index and working tree (`MM`), but `git ls-files -u` is empty and no conflict markers remain. Review the staged and unstaged README versions before committing so no work is accidentally lost.
- No Docker, CI workflow, Netlify, Render, or API hosting manifest was found. `vercel.json` was added in this follow-up. No project files outside the confirmed unused items above were deleted.
- Declared Node.js `>=20` in both package manifests; the available local runtime is Node `v22.23.4`. No hosting runtime was checked.

## C. Findings and required work

### Must fix before deployment

1. **[P0] Verify the intended production Firebase project, Owner UID, and PostgreSQL target** (`server/.env`, hosting environment). Local API config targets `development`, database `neondb`, role `agriledger_app`; DNS resolution of its configured Neon host fails with `ENOTFOUND`. This is not production verification. Production migration history, role grants, data, and test-data presence are **NOT VERIFIED**.
2. **[P0] Complete frontend and API dependency audits.** Both `npm audit` calls failed to reach `registry.npmjs.org` (`ENOTFOUND`). Vulnerability status is unknown; rerun with registry access and fix any relevant high/critical findings.
3. **[P0] Configure and test Preview plus production hosting.** No provider deployment was made. Configure Vercel environment values, separate API host, HTTPS, exact CORS, Firebase, health checks, migration release order, and rollback; test direct routes and API connectivity.
4. **[P0] Add/run critical integration workflows.** Owner/Staff auth, authorization denials, financial and CRUD workflows, imports, duplicate submissions, and concurrent updates were not dynamically tested. Use Firebase emulator/test project and disposable PostgreSQL.
5. **[P0] Verify and classify data on the confirmed production target.** No records were inspected or deleted. Back up first and remove only records explicitly confirmed as test data after authorization.
6. **[P0] Configure and rehearse backup recovery.** No policy, RPO/RTO, or restore evidence exists. Configure provider retention and complete an isolated restore plus app verification.

### Should fix before deployment

- `vercel.json` still has no browser CSP. Exact API and Firebase origins are unavailable, so a restrictive compatible `connect-src` and `frame-src` cannot yet be set/tested. **P1:** configure the exact domains and test sign-in/API in Preview.
- `TRUST_PROXY_HOPS` now must be explicitly set for production. **P1:** confirm the exact proxy chain with the API host; a wrong value changes client IP/rate-limit behavior.
- Rate limits (general plus auth, financial writes, imports, reports) are in-memory per process. **P1:** before multi-instance/serverless use, select shared counters or explicitly accept/monitor per-instance limits.
- `DATABASE_POOL_MAX` is now configurable (default 5, maximum 20). **P1:** size the aggregate across all API instances against the actual Neon plan limit.
- Several record-list APIs return unpaginated data (including farmer, product/movement, sales, payment, expense, and assistance listings). Add pagination/server-side filters as expected record volumes grow; run query-plan checks with representative data.
- API and browser lists are not comprehensively keyboard, screen-reader, contrast, or mobile tested. The 477 KB production JavaScript bundle (123 KB gzip) is serviceable for now, but monitor it.
- The objective mentions a public landing page and Settings. The inspected router currently presents login at `/` and has protected Owner/Staff routes, but no separate landing page or Settings route. Confirm whether those are actually launch requirements.
- The 10-second Firebase token verification cache reduces repeated revocation checks; role/status are still read from PostgreSQL per request. Document the maximum revocation detection delay and validate it against policy.

### Source review positives (not dynamic proof)

- Firebase ID tokens are verified on the API with revocation checking; user identity, role, and active status are loaded from PostgreSQL. Role middleware separates Owner and Staff endpoints.
- Zod schemas validate route input, SQL calls use parameters, and the global error handler avoids returning internal stack traces in production.
- Sales, payment, stock movement, cash assistance, harvest-interest, and deletion operations use database transactions/row locks in the reviewed paths. Financial values are stored as integer cents, with bounded/safe-number checks in key handlers.
- Migrations add foreign keys, checks, indexes, and partial uniqueness rules. Migration execution is an explicit script, not an API startup side effect.
- Demo seeding requires `SEED_DEMO_DATA=true`, a development target, and rejects production. The guarded reset script refuses production and requires explicit flags; it was not run.

## D. Financial and data-integrity review

The assistance policy in source uses a 5% harvest charge on remaining principal, applies repayments to interest before principal, and records separate harvest/payment history. The existing tests exercise only three pure financial helper cases; they do not verify database persistence, concurrent repayment, or end-to-end examples. Sales and regular payments use cents and transactional updates, but no concurrent or duplicate-submit test was run. Confirm the precise business policy (including repeated harvests and unpaid balances) with the owner before release.

Report totals, farmer balances, imports, product stock movements, and record-deletion effects were reviewed at source level only. No live records or reports were queried. Important list APIs are unpaginated, and their performance with production-sized data is unknown.

## E. Security review

- **Authentication/authorization:** source uses Firebase bearer tokens and database roles/status; endpoints are protected by middleware. Bypass/IDOR tests were not run.
- **CORS:** allowlist comes from `CORS_ORIGIN`; the default is local development. Production must explicitly set exact HTTPS frontend origins.
- **Secrets:** `.env`/`server/.env` are ignored; only `.env.example` templates are tracked/visible. No private key or real credential was found by the static repository scan. Rotate any credential that may have been committed historically.
- **Headers:** API JSON responses now receive a strict Helmet CSP; Vercel has baseline content-type, frame, referrer, and permissions headers. Browser CSP is pending exact origins and Preview testing.
- **SQL/XSS/uploads:** reviewed handlers use parameterized SQL and Zod validation; import endpoints have file/row limits. Fuzzing, adversarial upload tests, CSP verification, and dependency advisory checks are **NOT TESTED**.
- **Rate limiting:** currently per-process memory; see deployment finding above.
- CSRF is not a standalone expected risk in the current bearer-token API design; confirm no cookie-authenticated endpoints are introduced.

## F. Database and migration review

The project uses PostgreSQL through `pg` and handwritten SQL migrations; Prisma is not present. Migration files define constraints and indexes, and the migration runner is explicit. The local API env identifies `development`, `neondb`, role `agriledger_app`, and `sslmode=require`, but the host's DNS lookup fails. These values do not verify the intended production target. Live schema/migration status is **NOT VERIFIED**; neither a clean-database migration nor an upgrade rehearsal was run. TLS, least-privilege grants, backups, and restore behavior need operator verification. The connection warning recommends explicitly using `sslmode=verify-full` to preserve current driver behavior across the upcoming driver-major change.

## G. Frontend review

React Router routes login at `/`, with protected nested Owner/Staff destinations. Screens use the API client and display loading/error/empty states; source and production compilation passed. `vercel.json` now includes the documented Vite SPA fallback and baseline headers. Direct-refresh behavior remains **NOT VERIFIED** until a Vercel Preview deployment is tested. Responsive layouts, browser console behavior, accessibility, navigation history, and all CRUD flows require browser-based checks.

## H. Backend/API review

Express mounts authentication, farmers, products, sales/transactions, payments, expenses, cash assistance, deletion requests, staff, imports, dashboard, and health routes. There is a global response/error layer, input validation, a PostgreSQL health query, JSON size limit, CORS allowlist, structured logging, and graceful shutdown. TypeScript compilation passed. Route-level integration/status-code/auth tests, production hosting behavior, and live health were **NOT TESTED**. The health endpoint's database result was not observed because the database host did not resolve.

## I. Deployment review

Vercel build command (`npm run build`), output (`dist`), and SPA fallback are configured in `vercel.json`; the API provides a `start` command and health endpoint. The frontend requires public `VITE_*` Firebase settings and `VITE_API_URL`; the server requires `NODE_ENV`, matching `DATABASE_TARGET`, `DATABASE_URL`, Firebase project, production Owner UID, exact CORS configuration, production proxy hops, and Admin credentials as applicable. Templates contain development values/placeholders. No Vercel project, API host, production URL/HTTPS, Preview deployment, or provider rollback was verified.

## J. Testing results

| Feature/check | Status | Evidence or limitation | Required next step |
|---|---|---|---|
| Frontend lint | PASS | `npm run lint` | Keep in CI |
| Frontend production build | PASS | `npm run build` | Keep in CI |
| API TypeScript build | PASS | `npm run build --prefix server` | Keep in CI |
| Existing financial helper tests | PASS | `npm test --prefix server`: 3 tests | Add database/business-flow coverage |
| Node compatibility declaration | PASS | Package manifests now declare `node >=20`; local Node is `v22.23.4` | Confirm API host uses Node 20+ |
| Vercel config syntax | PASS | `vercel.json` parsed as JSON; no Vercel CLI/project available | Validate on Vercel Preview |
| Login/logout/session | NOT TESTED | Firebase and browser flow unavailable | Test valid/invalid login, logout, expiry, refresh |
| Owner/Staff authorization | NOT TESTED | Source middleware reviewed; no API attack tests | Assert role boundaries and ID access with integration tests |
| Farmers CRUD/search/profile | NOT TESTED | No browser/API integration run | Exercise create/read/update/delete/search and duplicates |
| Sales/transactions | NOT TESTED | Source transactions reviewed | Verify totals, balances, repeat submission, concurrency |
| Payments | NOT TESTED | Source transaction reviewed | Verify partial/full/overpayment and race behavior |
| Inventory/stock | NOT TESTED | Source transaction reviewed | Verify CRUD, stock movement, thresholds and concurrency |
| Cash assistance | NOT TESTED | Helpers pass only; database flow untested | Verify issue, 5% harvest, partial/full repayment, remaining balance |
| Expenses/deletion requests | NOT TESTED | Source reviewed only | Exercise rejection/resubmission/approval/removal lifecycle |
| Reports/dashboard | NOT TESTED | SQL reviewed; no live aggregate data | Reconcile aggregates against known records and date ranges |
| Imports | NOT TESTED | No file upload integration run | Test malformed/large/duplicate CSV and Excel files |
| API health/database | BLOCKED | `npm run db:status --prefix server` and DNS lookup failed `ENOTFOUND`; local config is development-only | Restore DNS/network, then verify the intended production branch/role |
| Migrations/production DB data | NOT TESTED | No live connection; no migration/reset was run in this audit | Verify migration state and records on the correct branch |
| Registry dependency audit | BLOCKED | Frontend `npm audit` and API `npm audit --prefix server` failed `ENOTFOUND registry.npmjs.org`; no vulnerability verdict is available | Rerun both audits with registry access |
| API security-header/rate-limit behavior | NOT TESTED | Configuration compiles; attempted Supertest requests failed to open loopback (`EACCES`) | Verify headers and 429 behavior in an allowed local/Preview environment |
| Browser E2E/accessibility/responsive | NOT TESTED | No browser automation; loopback-backed API tests were denied in this environment | Test target browsers/mobile, keyboard, screen reader, contrast and live workflows |
| Preview/deployment/rollback | NOT TESTED | Static Vercel config and generic runbook exist; no Vercel project or API provider is connected | Configure hosts and verify Preview, health, migrations, rollback |
| Backup/restore | NOT TESTED | No provider configuration or restore evidence | Restore to isolated database and document RPO/RTO |

## Files and dependencies removed

- `public/vite.svg`
- `src/data/staffRequestUpdates.ts`
- Dead mock/demo fixtures and preview persistence/import logic within the retained `src/data` modules
- Frontend dependencies `papaparse`, `read-excel-file`, and `@types/papaparse`
- Server dependency `agriledger-frontend` (`file:..`)

## Git and release status

- **Staged:** `README.md` only.
- **Unstaged:** 60 tracked paths; includes the working copy of README and the audit/config/source work. There are also 18 untracked paths from this and earlier work.
- **README:** `MM` (staged and unstaged edits); no unmerged index entries and no conflict markers. Review the staged/working versions together before commit.
- **Secrets accidentally exposed:** **NO detected** in tracked files by a high-confidence pattern scan; only placeholder database URLs in `server/.env.example` matched. This does not scan external services or guarantee old Git history is clean.
- **Release commit:** **not created**.

## Final deployment checklist

- [ ] Production database verified
- [ ] Neon connectivity verified
- [ ] Application database role verified
- [ ] Migrations verified
- [ ] Frontend dependency audit completed
- [ ] Backend dependency audit completed
- [ ] Production hosting configured
- [ ] HTTPS verified
- [ ] Firebase production configuration verified
- [x] Secrets are excluded from Git and examples use placeholders (static scan only)
- [ ] Production CORS verified
- [ ] Vercel SPA routing verified in Preview (static rewrite config exists)
- [ ] Preview deployment tested
- [x] Generic rollback/recovery steps documented in README
- [ ] Provider-specific rollback plan tested
- [ ] Owner authentication verified
- [ ] Staff authentication verified
- [ ] Role permissions verified
- [ ] Farmer workflows tested
- [ ] Inventory workflows tested
- [ ] Sales workflows tested
- [ ] Payment workflows tested
- [ ] Cash Assistance tested
- [ ] Expenses tested
- [ ] Deletion requests tested
- [ ] Imports tested
- [ ] 5% harvest interest verified end-to-end
- [ ] Partial/full payments verified end-to-end
- [ ] Financial calculations verified against live-like DB data
- [ ] Duplicate submissions tested
- [ ] Concurrent updates tested
- [ ] Database backup configured
- [ ] Database restore tested
- [ ] Application verified against restored database
- [ ] Browser CSP configured and tested with exact origins
- [x] API response CSP configured (runtime header test blocked)
- [ ] Proxy configuration verified against chosen API provider
- [ ] Rate limits reviewed for actual instance topology
- [ ] Database pool sized for actual Neon/provider limit
- [ ] Pagination reviewed/implemented for expected data scale
- [ ] Query performance reviewed with `EXPLAIN` on representative data
- [ ] Desktop browser tested
- [ ] Mobile browser tested
- [ ] Accessibility reviewed
- [ ] Git changes reviewed completely
- [ ] README staged/unstaged changes reconciled
- [x] Frontend lint passed
- [x] Frontend build passed
- [x] Backend build passed
- [x] Existing unit tests passed (3 financial helper cases)
- [ ] No unresolved P0 blockers

## Final decision

**NOT READY FOR PRODUCTION.** Builds, lint, and the existing three financial helper tests pass, but they do not prove live behavior. Complete the blocked database, dependency, integration, Firebase, deployment, CSP, backup, and recovery checks before launch. No production records were deleted and no deployment was performed.
