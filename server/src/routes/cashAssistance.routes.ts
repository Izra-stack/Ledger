import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAudit } from "../services/audit.service.js";

export const cashAssistanceRouter = Router();
cashAssistanceRouter.use(authenticate, requireRole("staff"));

const createAssistanceSchema = z.object({
  farmerId: z.string().uuid(),
  cents: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

cashAssistanceRouter.get("/", async (_req, res, next) => {
  try {
    const result = await pool.query<{
      id: string;
      farmer_id: string;
      farmer_name: string;
      amount_cents: string;
      date: string;
      time: string;
    }>(
      `SELECT ca.id, ca.farmer_id, f.name AS farmer_name,
              ca.amount_cents::text,
              TO_CHAR(ca.released_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
              TO_CHAR(ca.released_at AT TIME ZONE 'UTC', 'HH24:MI') AS time
       FROM cash_assistance ca
       JOIN farmers f ON f.id = ca.farmer_id
       WHERE ca.deleted_at IS NULL
       ORDER BY ca.released_at DESC`,
    );

    res.json({
      records: result.rows.map((r) => ({
        id: r.id,
        farmerId: r.farmer_id,
        farmerName: r.farmer_name,
        cents: Number(r.amount_cents),
        date: r.date,
        time: r.time,
      })),
    });
  } catch (err) {
    next(err);
  }
});

cashAssistanceRouter.post("/", async (req, res, next) => {
  try {
    const data = createAssistanceSchema.parse(req.body);
    const releasedAt = `${data.date}T${data.time}:00Z`;

    const record = await withTransaction(async (client) => {
      const farmerRes = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM farmers WHERE id = $1 AND deleted_at IS NULL`,
        [data.farmerId],
      );
      const farmer = farmerRes.rows[0];
      if (!farmer) throw new AppError(404, "Selected farmer not found.");

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO cash_assistance (farmer_id, amount_cents, released_at, created_by)
         VALUES ($1, $2, $3::timestamptz, $4)
         RETURNING id`,
        [data.farmerId, data.cents, releasedAt, req.user!.id],
      );

      const id = inserted.rows[0].id;
      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Released cash assistance",
        entityType: "cash_assistance",
        entityId: id,
        entityLabel: farmer.name,
        metadata: { cents: data.cents, releasedAt },
      });

      return {
        id,
        farmerId: data.farmerId,
        farmerName: farmer.name,
        cents: data.cents,
        date: data.date,
        time: data.time,
      };
    });

    res.status(201).json({ record });
  } catch (err) {
    next(err);
  }
});
