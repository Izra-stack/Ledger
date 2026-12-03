# AgriLedger

AgriLedger is a React farm management application backed by an Express API, PostgreSQL, and Firebase Authentication. It supports farmers, products and stock, sales, payments, expenses, cash assistance, staff, imports, deletion requests, dashboards, and reports.

## Architecture

- Frontend: React 18, TypeScript, React Router 6, Vite 5.
- API: Express 4 and TypeScript, with Zod validation, Helmet, CORS, and Pino.
- Identity: Firebase browser sign-in; the API verifies Firebase ID tokens (including revocation) and loads role/status from PostgreSQL.
- Data: PostgreSQL via `pg`; ordered SQL migrations live in `server/src/db/migrations`.
- Deployment: static frontend and API are separate services. The frontend calls the API using `VITE_API_URL`.

## Requirements

- Node.js 20 or later and npm.
- PostgreSQL compatible with the migrations.
- Firebase project with Email/Password sign-in enabled.
- Firebase Admin credentials for the API (service account credentials or application default credentials).

## Install and develop

```bash
npm install
npm install --prefix server
cp .env.example .env
cp server/.env.example server/.env
npm run dev
```

Run the API separately in another terminal:

```bash
npm run dev --prefix server
```

Set `DATABASE_TARGET=development` and `DATABASE_URL` to the new development Neon endpoint before starting the local API. Do not point a development process at the production branch. Keep the database-owner credential in `DATABASE_MIGRATION_URL` for explicit migration commands only. The API applies schema changes only when `npm run db:migrate --prefix server` is explicitly run. It does not migrate automatically on server startup.

## Environment variables

Frontend values (root `.env`):

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | API origin; use empty for same-origin/proxy setups or the API HTTPS origin in production. |
| `VITE_FIREBASE_API_KEY` | Firebase web app configuration. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase web app configuration. |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project identifier. |
| `VITE_FIREBASE_APP_ID` | Firebase web app identifier. |

API values (`server/.env`):

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development`, `test`, or `production`; defaults to development. |
| `DATABASE_TARGET` | Required; must match `NODE_ENV` and identify the database environment explicitly. |
| `PORT` | HTTP listen port; defaults to 4000. |
| `TRUST_PROXY_HOPS` | Required in production; set to the exact number of trusted hosting proxies in front of Express. Local development defaults to 0. |
| `DATABASE_POOL_MAX` | PostgreSQL connections per API instance; defaults to 5, configurable from 1 to 20. Include every running instance when checking Neon connection limits. |
| `DATABASE_URL` | PostgreSQL connection URL for the restricted application role. |
| `DATABASE_MIGRATION_URL` | Separate owner/migration-role URL used only by `db:migrate`, `db:init-owner`, and `db:seed`; keep it out of deployed API runtime settings. |
| `FIREBASE_PROJECT_ID` | Firebase project verified by Firebase Admin. |
| `FIREBASE_OWNER_UID` | Required in production; exact Firebase UID of the one provisioned Owner. No built-in UID or fallback exists. |
| `FIREBASE_CLIENT_EMAIL` | Optional Admin service account email; set with the private key when ADC is unavailable. |
| `FIREBASE_PRIVATE_KEY` | Optional Admin service account private key; set with the client email. Store as a secret. |
| `CORS_ORIGIN` | Comma-separated allowed frontend origins; defaults to local Vite origin. |

Never put API credentials in frontend `VITE_` variables. Production must use a least-privilege PostgreSQL account and HTTPS. Set `TRUST_PROXY_HOPS` for the selected provider and budget `DATABASE_POOL_MAX` across all API instances.

## Database and Owner setup

Create an empty PostgreSQL database. Configure `DATABASE_URL` for the restricted app role and `DATABASE_MIGRATION_URL` for a separate migration role, then run:

```bash
npm run db:migrate --prefix server
```

Owner records are not created by demo seeding or first-user registration. Create and verify the intended enabled Firebase identity first. Set `FIREBASE_OWNER_UID`, `OWNER_NAME`, and `OWNER_EMAIL` in the API environment, then run this one-time command from the repository root:

```bash
npm run db:init-owner --prefix server -- --confirm-owner-provision
```

The command verifies the UID exists in the configured Firebase project and that its email matches, uses `DATABASE_MIGRATION_URL` for migrations, and inserts the Owner only if no Owner, matching UID, or matching email is already provisioned. It refuses to modify existing records. Do not grant Owner based only on a client role or an email address. Staff creation is available to an authenticated Owner through the application.

## Seed data

Demo seed data is opt-in and prohibited in production. To use it in a disposable development database only, set `NODE_ENV=development`, `DATABASE_TARGET=development`, and `SEED_DEMO_DATA=true`, configure both database URLs, then run:

```bash
npm run db:seed --prefix server
```

The seed command also applies migrations. It does not provision an Owner. Do not point it at production or a database containing real records.

To clear local business/test records while preserving schema and the single Owner record, use this guarded command only against a disposable local database:

```bash
RESET_TEST_DATA=true npm run db:reset-test-data --prefix server -- --confirm-test-data-reset
```

For a configured remote non-production database, add `RESET_TEST_DATA_REMOTE=true`; production mode is always refused. To inspect counts first, also pass `--dry-run`. The tool verifies exactly one active Owner is linked to `FIREBASE_OWNER_UID`, wraps changes and checks in one transaction, and deletes business records while preserving that Owner. It will clear all business records, so only run it after confirming the target and the records are disposable.

## Testing and builds

```bash
npm run lint
npm run build
npm test --prefix server
npm run build --prefix server
```

The current API test suite covers financial helper calculations. No API integration suite, browser E2E suite, concurrency suite, or live Firebase/PostgreSQL verification is currently configured. A successful build is not proof of those workflows.

## Production build and deployment

```bash
npm run build
npm run build --prefix server
npm start --prefix server
```

Deploy the frontend static `dist` output and API `server` service separately, or configure a same-origin proxy. Set the frontend `VITE_API_URL`, all four Firebase web values, and API `NODE_ENV=production`, `PORT`, `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `FIREBASE_OWNER_UID`, `CORS_ORIGIN`, and Admin credentials as applicable. Values prefixed `VITE_` are public. Apply migrations as a reviewed release step before deploying code that depends on them. `/api/health` checks PostgreSQL with `SELECT 1`.

`vercel.json` configures the Vite build output, security headers, and SPA route fallback. The frontend must set `VITE_API_URL` to the separately hosted API so API requests do not use the SPA fallback. The actual production API/Firebase origins are not known in this repository; configure and test a restrictive frontend Content Security Policy in Vercel when those exact origins are available. The Vercel project and Preview deployment have not been verified.

## Backups, restore, and rollback

Configure backup retention and point-in-time recovery with the chosen PostgreSQL provider. Restore a backup into an isolated database/branch before relying on it, then verify migrations and representative records there. No restore rehearsal, RPO, or RTO has been verified by this repository. Keep the previous frontend and API release artifacts available for rollback. Database migrations may not be reversible; prepare and review a forward-fix or restore plan before schema changes.

### Release and rollback steps

1. Configure Vercel Preview variables (`VITE_API_URL` and Firebase web settings) separately from Production. Configure the API Preview with an isolated database, matching `NODE_ENV`/`DATABASE_TARGET`, Firebase Admin settings, exact `CORS_ORIGIN`, hosting-specific `TRUST_PROXY_HOPS`, and an appropriate `DATABASE_POOL_MAX`.
2. Apply reviewed migrations to the isolated Preview database with `npm run db:migrate --prefix server`. Deploy Preview and verify direct nested routes, `/api/health`, Owner/Staff sign-in and permissions, and critical workflows with test records.
3. To diagnose a failed deployment, check Vercel build/deployment logs, API host logs, browser network/console errors, `/api/health`, database status, and the deployed environment settings. Stop if the target database or migration state is unclear.
4. To roll back the frontend, promote or redeploy the last known-good Vercel Production deployment. To roll back the API, redeploy the last known-good API artifact with its compatible environment settings.
5. Do not assume database migrations are reversible. Prefer a forward corrective migration. If restore is required, first restore to an isolated database and verify schema/data; then review compatibility and data-loss impact before any production cutover.
6. After rollback, verify health and database status, Owner and Staff login and access boundaries, and representative farmer, inventory, sales, payment, assistance, expense, and report data. Review logs/alerts before closing the incident.

The business owner must define acceptable RPO and RTO. Configure backup frequency, retention, encryption, and access controls with the selected provider, then complete an isolated restore rehearsal that verifies schema, records, and application workflows. This repository has no verified backup policy or restore evidence.

## Troubleshooting

- API startup exits with configuration errors: check required API settings and set the Owner UID in production.
- Firebase sign-in succeeds but API returns access denied: confirm the Firebase UID, email, role, and active status match the PostgreSQL `users` row and that Admin credentials target the same project.
- Browser requests fail: check `VITE_API_URL`, API availability, HTTPS, and exact `CORS_ORIGIN` values.
- Database health fails: check PostgreSQL availability, network/TLS requirements, and the application role's permissions.

## Readiness status

This repository has not been verified against a production-like deployment, configured Firebase project, or representative PostgreSQL database. Dependency audits, API integration tests, E2E tests, concurrency tests, backup restore, accessibility/responsive review, and deployment/rollback validation remain outstanding. Do not treat the project as production-ready until these are completed.
