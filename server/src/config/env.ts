import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  TRUST_PROXY_HOPS: z.preprocess(
    (value) => value === "" || value === undefined ? undefined : value,
    z.coerce.number().int().min(0).max(10).optional(),
  ),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  DATABASE_TARGET: z.preprocess(
    (value) => typeof value === "string" && ["development", "test", "production"].includes(value)
      ? value
      : undefined,
    z.enum(["development", "test", "production"]),
  ),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_MIGRATION_URL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1).optional(),
  ),
  FIREBASE_PROJECT_ID: z.string().min(1, "FIREBASE_PROJECT_ID is required"),
  FIREBASE_OWNER_UID: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1).optional(),
  ),
  FIREBASE_CLIENT_EMAIL: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().email().optional(),
  ),
  FIREBASE_PRIVATE_KEY: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1).optional(),
  ),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error(
    "Invalid environment configuration:",
    parsed.error.flatten().fieldErrors,
  );
  process.exit(1);
}

if (Boolean(parsed.data.FIREBASE_CLIENT_EMAIL) !== Boolean(parsed.data.FIREBASE_PRIVATE_KEY)) {
  console.error(
    "Invalid environment configuration: FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must be set together.",
  );
  process.exit(1);
}

export const env = parsed.data;

if (env.NODE_ENV !== env.DATABASE_TARGET) {
  console.error("Invalid environment configuration: NODE_ENV and DATABASE_TARGET must identify the same environment.");
  process.exit(1);
}

if (env.NODE_ENV === "production" && !env.FIREBASE_OWNER_UID) {
  console.error("Invalid environment configuration: FIREBASE_OWNER_UID is required in production.");
  process.exit(1);
}

if (env.NODE_ENV === "production" && env.TRUST_PROXY_HOPS === undefined) {
  console.error("Invalid environment configuration: TRUST_PROXY_HOPS must match the production hosting proxy chain.");
  process.exit(1);
}
