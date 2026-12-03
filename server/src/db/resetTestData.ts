import { fileURLToPath } from "node:url";
import { pool, withTransaction } from "./pool.js";
import { env } from "../config/env.js";

const businessTables = [
  "deletion_requests", "cash_assistance_payments", "cash_assistance_harvests",
  "payments", "sales", "stock_movements", "cash_assistance",
  "expenses", "import_batches", "audit_logs", "notification_reads", "products", "farmers",
] as const;

async function resetTestData() {
  if (env.NODE_ENV === "production" || env.DATABASE_TARGET !== "development") {
    throw new Error("Data reset is allowed only for a development database target.");
  }
  if (process.env.RESET_TEST_DATA !== "true" || !process.argv.includes("--confirm-test-data-reset")) {
    throw new Error("Set RESET_TEST_DATA=true and pass --confirm-test-data-reset to continue.");
  }
  const database = new URL(env.DATABASE_URL);
  const localHost = /^(localhost|127\.0\.0\.1|::1)$/.test(database.hostname);
  if (!localHost && process.env.RESET_TEST_DATA_REMOTE !== "true") {
    throw new Error("Remote database reset requires the additional RESET_TEST_DATA_REMOTE=true confirmation.");
  }

  await withTransaction(async (client) => {
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '60s'");
    const owner = await client.query<{ firebase_uid: string | null; status: string }>(
      "SELECT firebase_uid, status FROM users WHERE role = 'owner' FOR UPDATE",
    );
    if (owner.rowCount !== 1 || !env.FIREBASE_OWNER_UID || owner.rows[0].firebase_uid !== env.FIREBASE_OWNER_UID || owner.rows[0].status !== "active") {
      throw new Error("Reset requires exactly one active Owner linked to FIREBASE_OWNER_UID; no changes were made.");
    }
    if (process.argv.includes("--dry-run")) {
      const counts = await client.query<{ table_name: string; count: string }>(
        `SELECT table_name, row_count::text AS count FROM (
          ${businessTables.map((table) => `SELECT '${table}' AS table_name, COUNT(*) AS row_count FROM ${table}`).join(" UNION ALL ")}
        ) AS counts ORDER BY table_name`,
      );
      const staff = await client.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users WHERE role = 'staff'");
      console.info(JSON.stringify({ tables: counts.rows, staffUsers: staff.rows[0]?.count, ownerStatus: owner.rows[0].status }, null, 2));
      return;
    }
    for (const table of businessTables) await client.query(`DELETE FROM ${table}`);
    await client.query("DELETE FROM users WHERE role = 'staff'");

    const remaining = await client.query<{ table_name: string; count: string }>(
      `SELECT table_name, row_count::text AS count FROM (
        ${businessTables.map((table) => `SELECT '${table}' AS table_name, COUNT(*) AS row_count FROM ${table}`).join(" UNION ALL ")}
      ) AS counts WHERE row_count <> 0`,
    );
    if (remaining.rowCount) throw new Error("Reset verification found remaining business records.");
    const owners = await client.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users WHERE role = 'owner'");
    if (Number(owners.rows[0]?.count) !== 1) throw new Error("Reset verification requires exactly one preserved Owner record.");
  });
  console.info("Local business/test records cleared; schema and the single Owner record were preserved.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  resetTestData()
    .catch((err) => {
      console.error("Test-data reset refused or failed:", err instanceof Error ? err.message : "unknown error");
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
