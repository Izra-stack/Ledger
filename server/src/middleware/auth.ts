import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { pool } from "../db/pool.js";
import { AppError } from "./errorHandler.js";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "staff";
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionId?: string;
    }
  }
}

export const SESSION_COOKIE_NAME = "agriledger_session";

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== "string" || !rawToken) {
      throw new AppError(401, "Authentication required.", "UNAUTHORIZED");
    }

    const tokenHash = hashToken(rawToken);
    const result = await pool.query<{
      session_id: string;
      id: string;
      name: string;
      email: string;
      role: "owner" | "staff";
      status: string;
    }>(
      `SELECT s.id AS session_id, u.id, u.name, u.email, u.role, u.status
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()`,
      [tokenHash],
    );

    const row = result.rows[0];
    if (!row || row.status !== "active") {
      throw new AppError(401, "Session is invalid or expired.", "UNAUTHORIZED");
    }

    req.sessionId = row.session_id;
    req.user = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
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
