# AgriLedger

AgriLedger is a React farm management application backed by an Express API, PostgreSQL, and Firebase Authentication. It supports farmers, products and stock, sales, payments, expenses, cash assistance, staff, imports, deletion requests, dashboards, and reports.

## Architecture

- Frontend: React 18, TypeScript, React Router 6, Vite 5.
- API: Express 4 and TypeScript, with Zod validation, Helmet, CORS, and Pino.
- Identity: Firebase browser sign-in; the API verifies Firebase ID tokens (including revocation) and loads role/status from PostgreSQL.
- Data: PostgreSQL via `pg`; ordered SQL migrations live in `server/src/db/migrations`.
- Deployment: static frontend and API are separate services. The frontend calls the API using `VITE_API_URL`.

## Features 
- Owner Dashboard
- Staff Dashboard
- Farmer Management
- Inventory Management
- Transaction Management
- Payment Management
- Expense Management
- Financial Reports
- User Management


on update

