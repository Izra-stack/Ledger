# Firebase Authentication Setup

## Firebase project

1. Create or select the Firebase project for AgriLedger.
2. Enable **Email/Password** under Authentication sign-in providers.
3. Add the web app configuration values to the frontend `.env` using `.env.example` as a template.
4. Configure the API with the same `FIREBASE_PROJECT_ID` in `server/.env`. On Google-hosted infrastructure, use Application Default Credentials. Elsewhere, set `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` on the API only.

The frontend Firebase API key and web app configuration are public client configuration. Never put the Admin SDK private key in the frontend or commit either environment file.

## Database and existing accounts

Back up the database before applying migrations. Migration `002_firebase_auth.sql` adds Firebase UID mappings and removes the old password hashes, session table, and invitation tokens. The original database migration is preserved; the migration runner applies `002` to existing databases.

Existing Owner and Staff rows retain their business data and roles. The configured `FIREBASE_OWNER_UID` is bound only to a matching Owner record and Firebase email. Existing Staff rows can link on their first sign-in with a verified matching email; an Owner can also use **Create setup link** in Staff Management. New Staff accounts are created by the Owner in AgriLedger and receive a Firebase password setup link to share privately.

For a new database, set `SEED_OWNER_EMAIL` to the email address of the Firebase Owner account before running `npm run db:seed` from `server`. The first Owner sign-in must use that verified email. Staff accounts are not seeded or publicly registered.

## Application configuration

- Frontend: set `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` in the frontend environment. Set `VITE_API_URL` to the API origin when frontend and API are hosted separately.
- API: set `FIREBASE_PROJECT_ID`; provide `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` together when Application Default Credentials are unavailable.
- Keep Owner/Staff roles in PostgreSQL. The API verifies Firebase ID tokens and loads the role from the matching database user; frontend role values are not trusted.
