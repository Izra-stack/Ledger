import crypto from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import argon2 from "argon2";
import { z } from "zod";
import { env } from "../config/env.js";
import { pool, withTransaction } from "../db/pool.js";
import {
  authenticate,
  hashToken,
  SESSION_COOKIE_NAME,
} from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  message: { error: "Too many sign-in attempts. Please try again later." },
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

authRouter.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const userRes = await pool.query<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: "owner" | "staff";
      status: string;
    }>(
      `SELECT id, name, email, password_hash, role, status
       FROM users
       WHERE LOWER(email) = LOWER($1)`,
      [email],
    );

    const user = userRes.rows[0];
    if (!user) {
      throw new AppError(401, "Invalid email or password.");
    }

    const valid = await argon2.verify(user.password_hash, password);
    if (!valid) {
      throw new AppError(401, "Invalid email or password.");
    }

    if (user.status !== "active") {
      throw new AppError(403, "This account is inactive.");
    }

    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(
      Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000,
    );

    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt],
    );

    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.COOKIE_SECURE,
      expires: expiresAt,
      path: "/",
    });

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken === "string" && rawToken) {
      await pool.query(
        `UPDATE sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
        [hashToken(rawToken)],
      );
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", authenticate, (req, res) => {
  res.json({ user: req.user });
});

const acceptInviteSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

authRouter.post("/accept-invite", async (req, res, next) => {
  try {
    const { token, password } = acceptInviteSchema.parse(req.body);
    const tokenHash = hashToken(token);
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    await withTransaction(async (client) => {
      const inviteRes = await client.query<{
        id: string;
        user_id: string;
      }>(
        `SELECT id, user_id
         FROM staff_invites
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
         FOR UPDATE`,
        [tokenHash],
      );

      const invite = inviteRes.rows[0];
      if (!invite) {
        throw new AppError(400, "Invite link is invalid or expired.");
      }

      await client.query(
        `UPDATE users SET password_hash = $1, status = 'active', updated_at = NOW() WHERE id = $2`,
        [passwordHash, invite.user_id],
      );
      await client.query(
        `UPDATE staff_invites SET used_at = NOW() WHERE id = $1`,
        [invite.id],
      );
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
