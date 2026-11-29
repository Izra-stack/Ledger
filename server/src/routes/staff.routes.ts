import crypto from "node:crypto";
import argon2 from "argon2";
import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, hashToken, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAudit } from "../services/audit.service.js";

export const staffRouter = Router();
staffRouter.use(authenticate, requireRole("owner"));

const staffSchema = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().email().toLowerCase(),
});

const statusSchema = z.object({
  status: z.enum(["Active", "Inactive"]),
});

staffRouter.get("/", async (_req, res, next) => {
  try {
    const result = await pool.query<{
      id: string;
      name: string;
      email: string;
      status: "active" | "inactive";
    }>(
      `SELECT id, name, email, status
       FROM users
       WHERE role = 'staff'
       ORDER BY created_at DESC, name ASC`,
    );

    res.json({
      accounts: result.rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        status: u.status === "active" ? "Active" : "Inactive",
      })),
    });
  } catch (err) {
    next(err);
  }
});

staffRouter.post("/", async (req, res, next) => {
  try {
    const data = staffSchema.parse(req.body);
    const placeholderHash = await argon2.hash(
      crypto.randomBytes(32).toString("hex"),
      { type: argon2.argon2id },
    );
    const rawInviteToken = crypto.randomBytes(24).toString("base64url");
    const inviteHash = hashToken(rawInviteToken);

    const created = await withTransaction(async (client) => {
      const dup = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE LOWER(email) = LOWER($1)`,
        [data.email],
      );
      if (dup.rows[0]) {
        throw new AppError(409, "A Staff account already uses this email.");
      }

      const inserted = await client.query<{
        id: string;
        name: string;
        email: string;
      }>(
        `INSERT INTO users (name, email, password_hash, role, status)
         VALUES ($1, $2, $3, 'staff', 'active')
         RETURNING id, name, email`,
        [data.name, data.email, placeholderHash],
      );
      const user = inserted.rows[0];

      await client.query(
        `INSERT INTO staff_invites (user_id, token_hash, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '7 days')`,
        [user.id, inviteHash],
      );

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Created staff account",
        entityType: "user",
        entityId: user.id,
        entityLabel: user.name,
      });

      return {
        account: {
          id: user.id,
          name: user.name,
          email: user.email,
          status: "Active" as const,
        },
        inviteToken: rawInviteToken,
      };
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

staffRouter.patch("/:id", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const data = staffSchema.parse(req.body);

    const account = await withTransaction(async (client) => {
      const dup = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2`,
        [data.email, id],
      );
      if (dup.rows[0]) {
        throw new AppError(409, "A Staff account already uses this email.");
      }

      const updated = await client.query<{
        id: string;
        name: string;
        email: string;
        status: "active" | "inactive";
      }>(
        `UPDATE users SET name = $1, email = $2, updated_at = NOW()
         WHERE id = $3 AND role = 'staff'
         RETURNING id, name, email, status`,
        [data.name, data.email, id],
      );
      if (!updated.rows[0]) throw new AppError(404, "Staff account not found.");

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Updated staff account",
        entityType: "user",
        entityId: id,
        entityLabel: updated.rows[0].name,
      });

      return {
        id: updated.rows[0].id,
        name: updated.rows[0].name,
        email: updated.rows[0].email,
        status: updated.rows[0].status === "active" ? "Active" : "Inactive",
      };
    });

    res.json({ account });
  } catch (err) {
    next(err);
  }
});

staffRouter.patch("/:id/status", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { status } = statusSchema.parse(req.body);
    const dbStatus = status === "Active" ? "active" : "inactive";

    const account = await withTransaction(async (client) => {
      const updated = await client.query<{
        id: string;
        name: string;
        email: string;
      }>(
        `UPDATE users SET status = $1, updated_at = NOW()
         WHERE id = $2 AND role = 'staff'
         RETURNING id, name, email`,
        [dbStatus, id],
      );
      if (!updated.rows[0]) throw new AppError(404, "Staff account not found.");

      if (dbStatus === "inactive") {
        await client.query(
          `UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
          [id],
        );
      }

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: dbStatus === "inactive" ? "Deactivated staff account" : "Reactivated staff account",
        entityType: "user",
        entityId: id,
        entityLabel: updated.rows[0].name,
      });

      return {
        id: updated.rows[0].id,
        name: updated.rows[0].name,
        email: updated.rows[0].email,
        status,
      };
    });

    res.json({ account });
  } catch (err) {
    next(err);
  }
});
