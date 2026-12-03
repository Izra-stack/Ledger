
import "dotenv/config";
import pg from "pg";

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
});

try {
  await client.connect();

  const result = await client.query(`
    SELECT
      current_user,
      current_database(),
      current_schema();
  `);

  console.table(result.rows);

} catch (error) {
  console.error("Database check failed:", error.message);
} finally {
  await client.end();
}
