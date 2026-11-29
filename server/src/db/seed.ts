import crypto from "node:crypto";
import argon2 from "argon2";
import { pool } from "./pool.js";
import { runMigrations } from "./migrate.js";

function normalizeName(v: string) {
  return v.trim().toLowerCase().replace(/\s+/g, " ");
}
function normalizeContact(v: string) {
  return v.replace(/[\s()+-]/g, "").replace(/^63(?=9\d{9}$)/, "0");
}

async function seed() {
  await runMigrations();

  const ownerEmail = process.env.SEED_OWNER_EMAIL || "owner@agriledger.local";
  const staffEmail = process.env.SEED_STAFF_EMAIL || "staff@agriledger.local";
  const ownerPassword =
    process.env.SEED_OWNER_PASSWORD || crypto.randomBytes(12).toString("base64url");
  const staffPassword =
    process.env.SEED_STAFF_PASSWORD || crypto.randomBytes(12).toString("base64url");

  const existingUsers = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM users",
  );
  if (Number(existingUsers.rows[0].count) === 0) {
    const ownerHash = await argon2.hash(ownerPassword, { type: argon2.argon2id });
    const staffHash = await argon2.hash(staffPassword, { type: argon2.argon2id });

    await pool.query(
      `INSERT INTO users (name, email, password_hash, role, status)
       VALUES ($1, $2, $3, 'owner', 'active'),
              ($4, $5, $6, 'staff', 'active')`,
      ["Farm Owner", ownerEmail, ownerHash, "Sidray Ocha", staffEmail, staffHash],
    );

    console.log("Seeded initial users:");
    console.log(`  Owner: ${ownerEmail} / ${ownerPassword}`);
    console.log(`  Staff: ${staffEmail} / ${staffPassword}`);
  } else {
    console.log("Users already exist; skipping user seed.");
  }

  const existingFarmers = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM farmers",
  );
  if (Number(existingFarmers.rows[0].count) === 0) {
    const sampleFarmers = [
      ["Sidray Ochavillo", "09633436301", "Maco, Davao de Oro"],
      ["Anthony Ong", "09111111111", ""],
      ["Mojo", "09112220789", ""],
      ["Rex Orange", "09170000004", ""],
      ["Niki Niki", "09170000005", ""],
      ["Luke Chiang", "09170000006", ""],
      ["Rini Rini", "09170000007", ""],
      ["Jeff Bernat", "09170000008", ""],
      ["Bruno Major", "09170000009", ""],
    ];
    for (const [name, contact, address] of sampleFarmers) {
      await pool.query(
        `INSERT INTO farmers (name, normalized_name, contact, normalized_contact, address)
         VALUES ($1, $2, $3, $4, $5)`,
        [name, normalizeName(name), contact, normalizeContact(contact), address],
      );
    }
    console.log(`Seeded ${sampleFarmers.length} sample farmers.`);
  }

  const existingProducts = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM products",
  );
  if (Number(existingProducts.rows[0].count) === 0) {
    const sampleProducts: [string, string, string, number, number, number, string][] = [
      ["PS-001", "Palay seed", "bags", 100000, 8, 10, "2027-01-12"],
      ["FT-002", "Fertilizer", "bags", 65000, 14, 5, "2027-02-18"],
      ["PE-003", "Pesticide", "bottles", 45000, 3, 4, "2027-03-20"],
      ["CS-004", "Corn seed", "bags", 90000, 6, 8, "2027-04-15"],
      ["UF-005", "Urea fertilizer", "bags", 125000, 9, 12, "2027-05-10"],
      ["TS-006", "Tomato seed", "packs", 18000, 11, 6, "2026-12-08"],
      ["CO-007", "Compost", "bags", 45000, 4, 6, "2027-06-15"],
      ["MB-008", "Mung bean seed", "bags", 85000, 5, 8, "2027-07-12"],
      ["LM-009", "Lime", "bags", 25000, 7, 10, "2027-08-28"],
    ];
    for (const [code, name, unit, price, onHand, threshold, expiry] of sampleProducts) {
      await pool.query(
        `INSERT INTO products (code, name, unit, unit_price_cents, on_hand, threshold, expiry_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [code, name, unit, price, onHand, threshold, expiry],
      );
    }
    console.log(`Seeded ${sampleProducts.length} sample products.`);
  }

  await pool.end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
