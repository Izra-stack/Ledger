import type { NextFunction, Request, Response } from "express";
import { createHash } from "node:crypto";
import { pool, withTransaction } from "../db/pool.js";
import { firebaseAuth } from "../config/firebase.js";
import { env } from "../config/env.js";
import { AppError } from "./errorHandler.js";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "staff";
};

type VerifiedToken = Awaited<ReturnType<typeof firebaseAuth.verifyIdToken>>;
const tokenVerificationCache = new Map<
  string,
  { expiresAt: number; result: Promise<VerifiedToken> }
>();
// Avoid repeating Firebase's network revocation lookup for the same token across
// rapid page refreshes and parallel API calls. User status is still checked in
// PostgreSQL on every request, and this cache never outlives the token itself.
const TOKEN_VERIFICATION_CACHE_MS = 10_000;
const TOKEN_VERIFICATION_CACHE_MAX = 500;

function verifyRecentlyCheckedToken(token: string): Promise<VerifiedToken> {
  const now = Date.now();
  const key = createHash("sha256").update(token).digest("hex");
  const cached = tokenVerificationCache.get(key);
  if (cached && cached.expiresAt > now) return cached.result;
  if (cached) tokenVerificationCache.delete(key);

  for (const [cacheKey, entry] of tokenVerificationCache) {
    if (entry.expiresAt <= now) tokenVerificationCache.delete(cacheKey);
  }
  if (tokenVerificationCache.size >= TOKEN_VERIFICATION_CACHE_MAX) {
    const oldestKey = tokenVerificationCache.keys().next().value;
    if (oldestKey) tokenVerificationCache.delete(oldestKey);
  }

  const entry: { expiresAt: number; result: Promise<VerifiedToken> } = {
    expiresAt: now + TOKEN_VERIFICATION_CACHE_MS,
    result: undefined as unknown as Promise<VerifiedToken>,
  };
  entry.result = firebaseAuth.verifyIdToken(token, true).then((decoded) => {
    if (tokenVerificationCache.get(key) === entry) {
      entry.expiresAt = Math.min(entry.expiresAt, decoded.exp * 1_000);
    }
    return decoded;
  });
  tokenVerificationCache.set(key, entry);
  void entry.result.catch(() => {
    if (tokenVerificationCache.get(key) === entry) {
      tokenVerificationCache.delete(key);
    }
  });
  return entry.result;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
  }
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const authorization = req.header("authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    next(new AppError(401, "Authentication required.", "UNAUTHORIZED"));
    return;
  }

  try {
    let decoded;
    try {
      decoded = await verifyRecentlyCheckedToken(match[1]);
    } catch {
      throw new AppError(401, "Session is invalid or expired.", "UNAUTHORIZED");
    }

    if (!decoded.email) {
      throw new AppError(401, "The authenticated account has no email.", "UNAUTHORIZED");
    }

    const result = await pool.query<AuthUser & { status: string }>(
      `SELECT id, name, email, role, status
       FROM users
       WHERE firebase_uid = $1`,
      [decoded.uid],
    );

    // Link a pre-existing account only after Firebase confirms ownership of its email.
    let account = result.rows[0];

    if (account && decoded.uid === env.FIREBASE_OWNER_UID && account.role !== "owner") {
      throw new AppError(403, "The configured Owner identity is linked to a non-Owner record.", "OWNER IDENTITY MISMATCH");
    }
    if (account?.role === "owner" && decoded.uid !== env.FIREBASE_OWNER_UID) {
      throw new AppError(403, "This Firebase identity is not the configured Owner account.", "OWNER IDENTITY MISMATCH");
    }

    if (!account && decoded.uid === env.FIREBASE_OWNER_UID) {
      const owner = await withTransaction(async (client) => {
        const existing = await client.query<AuthUser & { status: string; firebase_uid: string | null }>(
          `SELECT id, name, email, role, status, firebase_uid
           FROM users
           WHERE role = 'owner' AND LOWER(email) = LOWER($1)
           FOR UPDATE`,
          [decoded.email],
        );
        const row = existing.rows[0];
        if (!row) return undefined;
        if (row.firebase_uid && row.firebase_uid !== decoded.uid) {
          throw new AppError(403, "The Owner record is linked to another Firebase identity.", "OWNER IDENTITY MISMATCH");
        }
        if (!row.firebase_uid) {
          await client.query(
            `UPDATE users SET firebase_uid = $1, updated_at = NOW() WHERE id = $2`,
            [decoded.uid, row.id],
          );
        }
        return row;
      });
      if (owner) account = owner;
    }

    if (!account && decoded.email_verified) {
      const linked = await withTransaction(async (client) => {
        const existing = await client.query<AuthUser & { status: string; firebase_uid: string | null }>(
          `SELECT id, name, email, role, status, firebase_uid
           FROM users WHERE LOWER(email) = LOWER($1) FOR UPDATE`,
          [decoded.email],
        );
        const account = existing.rows[0];
        if (!account) return undefined;
        if (account.role === "owner" && decoded.uid !== env.FIREBASE_OWNER_UID) {
          throw new AppError(403, "This Firebase identity is not the configured Owner account.", "OWNER IDENTITY MISMATCH");
        }
        if (account.firebase_uid && account.firebase_uid !== decoded.uid) {
          throw new AppError(403, "This account is linked to another sign-in identity.", "ACCOUNT_LINKED");
        }
        if (!account.firebase_uid) {
          await client.query(
            `UPDATE users SET firebase_uid = $1, updated_at = NOW() WHERE id = $2`,
            [decoded.uid, account.id],
          );
        }
        return account;
      });
      if (linked) account = linked;
    }

    if (account && decoded.uid === env.FIREBASE_OWNER_UID && account.role !== "owner") {
      throw new AppError(403, "The configured Owner identity is linked to a non-Owner record.", "OWNER IDENTITY MISMATCH");
    }

    if (!account) {
      throw new AppError(403, "This Firebase account has no AgriLedger access.", "ACCOUNT_NOT_PROVISIONED");
    }
    if (account.status !== "active") {
      throw new AppError(403, "This account is inactive.", "ACCOUNT_INACTIVE");
    }

    req.user = {
      id: account.id,
      name: account.name,
      email: account.email,
      role: account.role,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: Array<"owner" | "staff">) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new AppError(401, "Authentication required.", "UNAUTHORIZED"));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, "Insufficient permissions.", "FORBIDDEN"));
      return;
    }
    next();
  };
}
