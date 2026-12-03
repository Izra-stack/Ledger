import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { firebaseAuth } from "../config/firebase.js";
import { authenticate, requireRole } from "../middleware/auth.js";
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

function mapFirebaseConflict(err: unknown): never {
  const code = (err as { code?: string } | null)?.code;
  if (code === "auth/email-already-exists") {
    throw new AppError(409, "A Firebase account already uses this email.", "EMAIL_IN_USE");
  }
  throw err;
}

staffRouter.get("/", async (_req, res, next) => {
  try {
    const result = await pool.query<{
      id: string;
      name: string;
      email: string;
      status: "active" | "inactive";
      setup_required: boolean;
    }>(
      `SELECT id, name, email, status, (firebase_uid IS NULL) AS setup_required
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
        setupRequired: u.setup_required,
      })),
    });
  } catch (err) {
    next(err);
  }
});

staffRouter.post("/:id/setup-link", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const result = await pool.query<{ id: string; name: string; email: string; firebase_uid: string | null; status: string }>(
      `SELECT id, name, email, firebase_uid, status FROM users WHERE id = $1 AND role = 'staff'`,
      [id],
    );
    const account = result.rows[0];
    if (!account) throw new AppError(404, "Staff account not found.");
    if (account.status !== "active") throw new AppError(409, "Reactivate this Staff account before creating its setup link.");
    if (account.firebase_uid) throw new AppError(409, "This Staff account is already linked to Firebase.");

    let authUser: Awaited<ReturnType<typeof firebaseAuth.createUser>>;
    try {
      authUser = await firebaseAuth.createUser({
        email: account.email,
        displayName: account.name,
        password: crypto.randomBytes(32).toString("base64url"),
      });
    } catch (err) {
      mapFirebaseConflict(err);
    }
    try {
      const setupLink = await firebaseAuth.generatePasswordResetLink(account.email);
      await withTransaction(async (client) => {
        const linked = await client.query(
          `UPDATE users SET firebase_uid = $1, updated_at = NOW()
           WHERE id = $2 AND role = 'staff' AND firebase_uid IS NULL`,
          [authUser.uid, id],
        );
        if (!linked.rowCount) throw new AppError(409, "This Staff account was linked by another request.");
        await logAudit(client, {
          actorId: req.user!.id,
          actorName: req.user!.name,
          action: "Generated staff setup link",
          entityType: "user",
          entityId: id,
          entityLabel: account.name,
        });
      });
      res.json({ setupLink });
    } catch (err) {
      await firebaseAuth.deleteUser(authUser.uid).catch(() => undefined);
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

staffRouter.post("/", async (req, res, next) => {
  try {
    const data = staffSchema.parse(req.body);
    const duplicate = await pool.query(
      `SELECT 1 FROM users WHERE LOWER(email) = LOWER($1)`,
      [data.email],
    );
    if (duplicate.rowCount) throw new AppError(409, "A Staff account already uses this email.");

    let authUser: Awaited<ReturnType<typeof firebaseAuth.createUser>>;
    try {
      authUser = await firebaseAuth.createUser({
        email: data.email,
        displayName: data.name,
        password: crypto.randomBytes(32).toString("base64url"),
      });
    } catch (err) {
      mapFirebaseConflict(err);
    }
    try {
      const setupLink = await firebaseAuth.generatePasswordResetLink(data.email);
      const account = await withTransaction(async (client) => {
        const inserted = await client.query<{ id: string; name: string; email: string }>(
          `INSERT INTO users (name, email, firebase_uid, role, status)
           VALUES ($1, $2, $3, 'staff', 'active')
           RETURNING id, name, email`,
          [data.name, data.email, authUser.uid],
        );
        const user = inserted.rows[0];
        await logAudit(client, {
          actorId: req.user!.id,
          actorName: req.user!.name,
          action: "Created staff account",
          entityType: "user",
          entityId: user.id,
          entityLabel: user.name,
        });
        return { id: user.id, name: user.name, email: user.email, status: "Active" as const };
      });
      res.status(201).json({ account, setupLink });
    } catch (err) {
      await firebaseAuth.deleteUser(authUser.uid).catch(() => undefined);
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

staffRouter.patch("/:id", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const data = staffSchema.parse(req.body);

    const existing = await pool.query<{ id: string; name: string; email: string; firebase_uid: string | null }>(
      `SELECT id, name, email, firebase_uid FROM users WHERE id = $1 AND role = 'staff'`,
      [id],
    );
    const prior = existing.rows[0];
    if (!prior) throw new AppError(404, "Staff account not found.");
    const dup = await pool.query(
      `SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2`,
      [data.email, id],
    );
    if (dup.rowCount) throw new AppError(409, "A Staff account already uses this email.");

    const priorAuthUser = prior.firebase_uid
      ? await firebaseAuth.getUser(prior.firebase_uid)
      : undefined;
    if (prior.firebase_uid) await firebaseAuth.updateUser(prior.firebase_uid, {
      email: data.email,
      displayName: data.name,
    });
    try {
      const account = await withTransaction(async (client) => {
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
          status: updated.rows[0].status === "active" ? "Active" as const : "Inactive" as const,
        };
      });
      res.json({ account });
    } catch (err) {
      if (prior.firebase_uid) {
        await firebaseAuth.updateUser(prior.firebase_uid, {
          email: prior.email,
          displayName: prior.name,
          emailVerified: priorAuthUser?.emailVerified,
        }).catch(() => undefined);
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

staffRouter.patch("/:id/status", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { status } = statusSchema.parse(req.body);
    const dbStatus = status === "Active" ? "active" : "inactive";

    const existing = await pool.query<{ name: string; email: string; firebase_uid: string | null }>(
      `SELECT name, email, firebase_uid FROM users WHERE id = $1 AND role = 'staff'`,
      [id],
    );
    const prior = existing.rows[0];
    if (!prior) throw new AppError(404, "Staff account not found.");
    const disabled = dbStatus === "inactive";
    const priorDisabled = prior.firebase_uid
      ? (await firebaseAuth.getUser(prior.firebase_uid)).disabled
      : undefined;
    if (prior.firebase_uid) await firebaseAuth.updateUser(prior.firebase_uid, { disabled });
    try {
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
      if (prior.firebase_uid) await firebaseAuth.updateUser(prior.firebase_uid, { disabled: priorDisabled }).catch(() => undefined);
      throw err;
    }
  } catch (err) {
    next(err);
  }
});
