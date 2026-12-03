import pg from "pg";
import { env } from "../config/env.js";

const businessTables = [
  "farmers", "products", "stock_movements", "sales", "sale_items", "payments",
  "expenses", "cash_assistance", "deletion_requests", "import_batches", "audit_logs",
  "cash_assistance_harvests", "cash_assistance_payments",
  "notification_reads",
] as const;
const auxiliaryTables = ["sessions", "staff_invites", "api_rate_limits", "idempotency_requests"] as const;

async function main() {
  const client = new pg.Client({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 5_000, query_timeout: 10_000 });
  try {
    await client.connect();
    const location = await client.query<{ database: string; schema: string; role: string }>(
      "SELECT current_database() AS database, current_schema() AS schema, current_user AS role",
    );
    const schema = location.rows[0].schema;
    const tableResult = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE' ORDER BY table_name",
      [schema],
    );
    const tables = new Set(tableResult.rows.map((row) => row.table_name));
    const result: Record<string, unknown> = {
      database: location.rows[0].database,
      schema,
      connectedRole: location.rows[0].role,
      tables: [...tables],
    };

    if (tables.has("schema_migrations")) {
      const migrations = await client.query<{ filename: string; applied_at: string }>(
        "SELECT filename, applied_at FROM schema_migrations ORDER BY filename",
      );
      result.appliedMigrations = migrations.rows;
    } else {
      result.appliedMigrations = "schema_migrations table is absent";
    }

    if (tables.has("users")) {
      const columns = await client.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'users' ORDER BY ordinal_position",
        [schema],
      );
      const userColumns = new Set(columns.rows.map((row) => row.column_name));
      const role = userColumns.has("role") ? "role" : null;
      const ownerCounts = role
        ? await client.query<{ role: string; status: string | null; count: string }>(
            `SELECT role::text, ${userColumns.has("status") ? "status::text" : "NULL::text AS status"}, COUNT(*)::text AS count FROM users GROUP BY role${userColumns.has("status") ? ", status" : ""} ORDER BY role`,
          )
        : { rows: [] };
      result.userColumns = [...userColumns];
      result.userCountsByRoleAndStatus = ownerCounts.rows;
      result.ownerUidLinkedCount = userColumns.has("firebase_uid")
        ? (await client.query<{ count: string }>(
            "SELECT COUNT(*)::text AS count FROM users WHERE role = 'owner' AND firebase_uid IS NOT NULL",
          )).rows[0].count
        : "unavailable: firebase_uid column is absent";
    }

    const counts: Record<string, string> = {};
    for (const table of businessTables) {
      if (!tables.has(table)) continue;
      const count = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM "${table}"`);
      counts[table] = count.rows[0].count;
    }
    result.businessRecordCounts = counts;
    const auxiliaryCounts: Record<string, string> = {};
    for (const table of auxiliaryTables) {
      if (!tables.has(table)) continue;
      const count = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM "${table}"`);
      auxiliaryCounts[table] = count.rows[0].count;
    }
    result.auxiliaryRecordCounts = auxiliaryCounts;
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error("Database status check failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
