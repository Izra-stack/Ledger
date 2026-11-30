AgriLedger

AgriLedger is a web-based farm management system designed to help manage agricultural operations, including farmers, inventory, transactions, payments, expenses, and financial reports.


Main Features

User Authentication
Owner Dashboard
Staff Dashboard
Farmer Management
Inventory Management
Transaction Management
Payment Management
Expense Management
Financial Reports
User Management

## Deployment notes

- Deploy the frontend and API as separate Vercel projects. Set the API project's root directory to `server`; keep the frontend project at the repository root.
- In the frontend Vercel project, set `API_ORIGIN` to the API deployment's HTTPS origin. In the API project, set `CORS_ORIGIN` to the frontend origin, `DATABASE_URL` to Neon’s pooled application-role URL, `SESSION_SECRET` to a unique secret, `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY_HOPS=1`, and `DATABASE_POOL_MAX=5`.
- Keep the Neon owner URL out of the API project. Use it as local `DATABASE_ADMIN_URL` only from a controlled migration setup. Apply migrations with `npm run db:migrate` before deploying code that requires them.
- The API uses PostgreSQL-backed shared login and invite throttling. Import files are limited to 4 MiB and 2,000 data rows to fit the default Vercel request-size limit and reduce request duration.
- Before opening access, confirm Neon point-in-time recovery/backup retention in the Neon console, test restoring to a separate branch, deploy both Vercel projects to Preview, create the Owner interactively with `npm run db:init-owner` from `server`, and verify sign-in plus the main Owner and Staff flows against preview data.
