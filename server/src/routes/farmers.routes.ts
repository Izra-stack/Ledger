import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAudit } from "../services/audit.service.js";

export const farmersRouter = Router();
farmersRouter.use(authenticate, requireRole("owner", "staff"));

const normalizeName = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");
const normalizeContact = (v: string) =>
  v.replace(/[\s()+-]/g, "").replace(/^63(?=9\d{9}$)/, "0");

const farmerSchema = z.object({
  name: z.string().trim().min(1, "Full name is required.").max(150),
  contact: z
    .string()
    .trim()
    .regex(/^\+?[0-9](?:[\s-]?[0-9]){6,14}$/, "Valid contact number is required."),
  address: z.string().trim().min(1, "Address is required.").max(500),
});

farmersRouter.get("/", async (req, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const phoneQ = normalizeContact(q);

    const [farmersRes, historyRes] = await Promise.all([
      pool.query<{
      id: string;
      name: string;
      contact: string;
      address: string;
      outstanding_cents: string;
      }>(
        `SELECT f.id, f.name, f.contact, f.address,
              (COALESCE((
                SELECT SUM(s.total_cents - s.paid_cents)
                FROM sales s
                WHERE s.farmer_id = f.id AND s.deleted_at IS NULL
              ), 0) + COALESCE((
                SELECT SUM(ca.principal_outstanding_cents + ca.interest_due_cents)
                FROM cash_assistance ca
                WHERE ca.farmer_id = f.id AND ca.deleted_at IS NULL
              ), 0))::text AS outstanding_cents
       FROM farmers f
       WHERE f.deleted_at IS NULL
       ORDER BY f.created_at DESC, f.name ASC`,
      ),
      pool.query<{
      farmer_id: string;
      label: string;
      date: string;
      amount_cents: string;
      }>(
        `SELECT farmer_id, label, TO_CHAR(event_date, 'DD Mon') AS date, amount_cents::text
       FROM (
         SELECT s.farmer_id,
                'Sale #' || s.reference_no AS label,
                s.sale_date AS event_date,
                s.total_cents AS amount_cents,
                s.created_at
         FROM sales s
         WHERE s.deleted_at IS NULL
         UNION ALL
         SELECT p.farmer_id,
                CASE WHEN p.is_initial_pos_payment
                  THEN 'Payment for sale #' || s.reference_no
                  ELSE 'Payment #' || p.reference_no
                END AS label,
                p.payment_date AS event_date,
                -p.amount_cents AS amount_cents,
                p.created_at
         FROM payments p
         JOIN sales s ON s.id = p.sale_id
         WHERE p.deleted_at IS NULL AND s.deleted_at IS NULL
         UNION ALL
         SELECT ca.farmer_id,
                'Cash assistance' AS label,
                (ca.released_at AT TIME ZONE 'UTC')::date AS event_date,
                ca.amount_cents AS amount_cents,
                ca.created_at
         FROM cash_assistance ca
         WHERE ca.deleted_at IS NULL
         UNION ALL
         SELECT ca.farmer_id,
                'Harvest interest · assistance' AS label,
                (h.recorded_at AT TIME ZONE 'UTC')::date AS event_date,
                h.interest_cents AS amount_cents,
                h.recorded_at AS created_at
         FROM cash_assistance_harvests h
         JOIN cash_assistance ca ON ca.id = h.cash_assistance_id
         WHERE ca.deleted_at IS NULL
         UNION ALL
         SELECT ca.farmer_id,
                'Cash assistance repayment' AS label,
                p.payment_date AS event_date,
                -p.amount_cents AS amount_cents,
                p.created_at
         FROM cash_assistance_payments p
         JOIN cash_assistance ca ON ca.id = p.cash_assistance_id
         WHERE ca.deleted_at IS NULL
       ) events
       ORDER BY event_date DESC, created_at DESC`,
      ),
    ]);

    const historyByFarmer = new Map<
      string,
      Array<{ label: string; date: string; amount: number }>
    >();
    for (const row of historyRes.rows) {
      const list = historyByFarmer.get(row.farmer_id) ?? [];
      list.push({
        label: row.label,
        date: row.date,
        amount: Number(row.amount_cents) / 100,
      });
      historyByFarmer.set(row.farmer_id, list);
    }

    let items = farmersRes.rows.map((f) => ({
      id: f.id,
      name: f.name,
      contact: f.contact,
      address: f.address,
      outstanding: Number(f.outstanding_cents) / 100,
      history: historyByFarmer.get(f.id) ?? [],
    }));

    if (q) {
      items = items.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          (phoneQ.length > 0 && normalizeContact(f.contact).includes(phoneQ)),
      );
    }

    res.json({ farmers: items });
  } catch (err) {
    next(err);
  }
});

farmersRouter.post("/", async (req, res, next) => {
  try {
    const data = farmerSchema.parse(req.body);
    const normName = normalizeName(data.name);
    const normContact = normalizeContact(data.contact);

    const farmer = await withTransaction(async (client) => {
      const dup = await client.query<{ id: string }>(
        `SELECT id FROM farmers
         WHERE deleted_at IS NULL
           AND (normalized_name = $1 OR normalized_contact = $2)
         LIMIT 1`,
        [normName, normContact],
      );
      if (dup.rows[0]) {
        throw new AppError(
          409,
          "A farmer with the same name or contact number already exists.",
          "DUPLICATE_FARMER",
        );
      }

      const inserted = await client.query<{
        id: string;
        name: string;
        contact: string;
        address: string;
      }>(
        `INSERT INTO farmers (name, normalized_name, contact, normalized_contact, address, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, name, contact, address`,
        [data.name, normName, data.contact, normContact, data.address, req.user!.id],
      );

      const created = inserted.rows[0];
      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Registered farmer",
        entityType: "farmer",
        entityId: created.id,
        entityLabel: created.name,
      });
      return { ...created, outstanding: 0, history: [] };
    });

    res.status(201).json({ farmer });
  } catch (err) {
    next(err);
  }
});

farmersRouter.patch("/:id", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const data = farmerSchema.parse(req.body);
    const normName = normalizeName(data.name);
    const normContact = normalizeContact(data.contact);

    const farmer = await withTransaction(async (client) => {
      const dup = await client.query<{ id: string }>(
        `SELECT id FROM farmers
         WHERE deleted_at IS NULL
           AND id <> $3
           AND (normalized_name = $1 OR normalized_contact = $2)
         LIMIT 1`,
        [normName, normContact, id],
      );
      if (dup.rows[0]) {
        throw new AppError(
          409,
          "Another farmer already uses this name or contact number.",
          "DUPLICATE_FARMER",
        );
      }

      const updated = await client.query<{
        id: string;
        name: string;
        contact: string;
        address: string;
      }>(
        `UPDATE farmers
         SET name = $1, normalized_name = $2, contact = $3, normalized_contact = $4,
             address = $5, updated_at = NOW()
         WHERE id = $6 AND deleted_at IS NULL
         RETURNING id, name, contact, address`,
        [data.name, normName, data.contact, normContact, data.address, id],
      );

      if (!updated.rows[0]) {
        throw new AppError(404, "Farmer not found.");
      }

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Updated farmer",
        entityType: "farmer",
        entityId: id,
        entityLabel: updated.rows[0].name,
      });

      return updated.rows[0];
    });

    res.json({ farmer });
  } catch (err) {
    next(err);
  }
});
