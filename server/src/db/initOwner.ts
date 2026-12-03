import { fileURLToPath } from "node:url";
import { pool, withTransaction } from "./pool.js";
import { firebaseAuth } from "../config/firebase.js";
import { env } from "../config/env.js";
import { runMigrations } from "./migrate.js";

async function initOwner() {
  if (process.argv.includes("--confirm-owner-provision") === false) {
    throw new Error("Refusing Owner provisioning without --confirm-owner-provision.");
  }
  const uid = env.FIREBASE_OWNER_UID;
  const name = process.env.OWNER_NAME?.trim();
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!uid || !name || !email) {
    throw new Error("Set FIREBASE_OWNER_UID, OWNER_NAME, and OWNER_EMAIL before provisioning.");
  }

  const firebaseUser = await firebaseAuth.getUser(uid);
  if (!firebaseUser.email || firebaseUser.email.toLowerCase() !== email || firebaseUser.disabled) {
    throw new Error("The configured Firebase UID must be an enabled account with the exact OWNER_EMAIL.");
  }

  await runMigrations();
  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('agriledger:init-owner'))");
    const existing = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE role = 'owner' OR firebase_uid = $1 OR LOWER(email) = LOWER($2) FOR UPDATE",
      [uid, email],
    );
    if (existing.rowCount) {
      throw new Error("An Owner, Firebase UID, or email is already provisioned; refusing to modify it.");
    }
    await client.query(
      `INSERT INTO users (name, email, role, status, firebase_uid)
       VALUES ($1, $2, 'owner', 'active', $3)`,
      [name, email, uid],
    );
  });
  console.info("Owner PostgreSQL record provisioned for the verified Firebase identity.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  initOwner()
    .catch((err) => {
      console.error("Owner provisioning failed:", err instanceof Error ? err.message : "unknown error");
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
