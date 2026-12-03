import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAudit } from "../services/audit.service.js";

export const productsRouter = Router();
productsRouter.use(authenticate, requireRole("owner", "staff"));

const productSchema = z.object({
  name: z.string().trim().min(1).max(150),
  code: z.string().trim().min(1).max(60),
  unit: z.string().trim().min(1).max(40).default("units"),
  unitPrice: z.number().nonnegative().max(10_000_000),
  expiry: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD expiry date.")
    .nullable()
    .optional(),
});

const movementSchema = z.object({
  action: z.enum(["in", "out", "adjust"]),
  quantity: z.number().int().nonnegative().max(2_147_483_647),
  reason: z.string().trim().min(1, "Reason is required.").max(300),
});

const thresholdSchema = z.object({
  threshold: z.number().int().nonnegative(),
});

function formatExpiry(date: Date | string | null): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

productsRouter.get("/", async (_req, res, next) => {
  try {
    const productsRes = await pool.query<{
      id: string;
      code: string;
      name: string;
      unit: string;
      unit_price_cents: string;
      on_hand: number;
      threshold: number;
      expiry_date: string | null;
    }>(
      `SELECT id, code, name, unit, unit_price_cents::text, on_hand, threshold,
              TO_CHAR(expiry_date, 'YYYY-MM-DD') AS expiry_date
       FROM products
       WHERE deleted_at IS NULL
       ORDER BY created_at DESC, name ASC`,
    );

    const movementsRes = await pool.query<{
      id: string;
      product_id: string;
      kind: "stock_in" | "stock_out" | "adjustment";
      change_qty: number;
      reason: string;
      date: string;
    }>(
      `SELECT id, product_id, kind, change_qty, reason,
              TO_CHAR(created_at AT TIME ZONE 'UTC', 'DD Mon YYYY') AS date
       FROM stock_movements
       ORDER BY created_at DESC`,
    );

    const kindLabel = {
      stock_in: "Stock in",
      stock_out: "Stock out",
      adjustment: "Stock adjustment",
    } as const;

    const movementsByProduct = new Map<
      string,
      Array<{ id: string; date: string; change: number; kind: string; reason: string }>
    >();
    for (const m of movementsRes.rows) {
      const list = movementsByProduct.get(m.product_id) ?? [];
      list.push({
        id: m.id,
        date: m.date,
        change: m.change_qty,
        kind: kindLabel[m.kind],
        reason: m.reason,
      });
      movementsByProduct.set(m.product_id, list);
    }

    const products = productsRes.rows.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      unit: p.unit,
      unitPrice: Number(p.unit_price_cents) / 100,
      onHand: p.on_hand,
      threshold: p.threshold,
      expiry: formatExpiry(p.expiry_date),
      expiryIso: p.expiry_date,
      movements: movementsByProduct.get(p.id) ?? [],
    }));

    res.json({ products });
  } catch (err) {
    next(err);
  }
});

productsRouter.post("/", requireRole("staff"), async (req, res, next) => {
  try {
    const data = productSchema.parse(req.body);
    const unitPriceCents = Math.round(data.unitPrice * 100);

    const product = await withTransaction(async (client) => {
      const dup = await client.query<{ id: string }>(
        `SELECT id FROM products
         WHERE deleted_at IS NULL AND (LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($2))
         LIMIT 1`,
        [data.name, data.code],
      );
      if (dup.rows[0]) {
        throw new AppError(409, "A product with this name or code already exists.");
      }

      const inserted = await client.query<{
        id: string;
        code: string;
        name: string;
        unit: string;
        unit_price_cents: string;
        on_hand: number;
        threshold: number;
        expiry_date: string | null;
      }>(
        `INSERT INTO products (code, name, unit, unit_price_cents, on_hand, threshold, expiry_date)
         VALUES ($1, $2, $3, $4, 0, 0, $5)
         RETURNING id, code, name, unit, unit_price_cents::text, on_hand, threshold, TO_CHAR(expiry_date, 'YYYY-MM-DD') AS expiry_date`,
        [data.code, data.name, data.unit, unitPriceCents, data.expiry ?? null],
      );

      const p = inserted.rows[0];
      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Added product",
        entityType: "product",
        entityId: p.id,
        entityLabel: p.name,
      });

      return {
        id: p.id,
        code: p.code,
        name: p.name,
        unit: p.unit,
        unitPrice: Number(p.unit_price_cents) / 100,
        onHand: p.on_hand,
        threshold: p.threshold,
        expiry: formatExpiry(p.expiry_date),
        expiryIso: p.expiry_date,
        movements: [],
      };
    });

    res.status(201).json({ product });
  } catch (err) {
    next(err);
  }
});

productsRouter.patch("/:id", requireRole("staff"), async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const data = productSchema.parse(req.body);
    const unitPriceCents = Math.round(data.unitPrice * 100);

    const product = await withTransaction(async (client) => {
      const dup = await client.query<{ id: string }>(
        `SELECT id FROM products
         WHERE deleted_at IS NULL AND id <> $3
           AND (LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($2))
         LIMIT 1`,
        [data.name, data.code, id],
      );
      if (dup.rows[0]) {
        throw new AppError(409, "Another product already uses this name or code.");
      }

      const updated = await client.query<{
        id: string;
        code: string;
        name: string;
        unit: string;
        unit_price_cents: string;
        on_hand: number;
        threshold: number;
        expiry_date: string | null;
      }>(
        `UPDATE products
         SET code = $1, name = $2, unit = $3, unit_price_cents = $4, expiry_date = $5, updated_at = NOW()
         WHERE id = $6 AND deleted_at IS NULL
         RETURNING id, code, name, unit, unit_price_cents::text, on_hand, threshold, TO_CHAR(expiry_date, 'YYYY-MM-DD') AS expiry_date`,
        [data.code, data.name, data.unit, unitPriceCents, data.expiry ?? null, id],
      );

      if (!updated.rows[0]) throw new AppError(404, "Product not found.");
      const p = updated.rows[0];

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Updated product",
        entityType: "product",
        entityId: p.id,
        entityLabel: p.name,
      });

      return {
        id: p.id,
        code: p.code,
        name: p.name,
        unit: p.unit,
        unitPrice: Number(p.unit_price_cents) / 100,
        onHand: p.on_hand,
        threshold: p.threshold,
        expiry: formatExpiry(p.expiry_date),
        expiryIso: p.expiry_date,
      };
    });

    res.json({ product });
  } catch (err) {
    next(err);
  }
});

productsRouter.post("/:id/movements", requireRole("staff"), async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const data = movementSchema.parse(req.body);

    const result = await withTransaction(async (client) => {
      const prodRes = await client.query<{ id: string; name: string; on_hand: number }>(
        `SELECT id, name, on_hand FROM products WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [id],
      );
      const product = prodRes.rows[0];
      if (!product) throw new AppError(404, "Product not found.");

      if (data.action !== "adjust" && data.quantity < 1) {
        throw new AppError(400, "Quantity must be at least 1.");
      }

      const after =
        data.action === "in"
          ? product.on_hand + data.quantity
          : data.action === "out"
            ? product.on_hand - data.quantity
            : data.quantity;

      if (after > 2_147_483_647) {
        throw new AppError(400, "Stock quantity exceeds the supported inventory limit.");
      }

      if (after < 0) {
        throw new AppError(400, "Insufficient stock for stock out.");
      }

      const changeQty = after - product.on_hand;
      const kind =
        data.action === "in"
          ? "stock_in"
          : data.action === "out"
            ? "stock_out"
            : "adjustment";

      await client.query(
        `UPDATE products SET on_hand = $1, updated_at = NOW() WHERE id = $2`,
        [after, id],
      );

      await client.query(
        `INSERT INTO stock_movements (product_id, kind, change_qty, balance_after, reason, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, kind, changeQty, after, data.reason, req.user!.id],
      );

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: `Recorded ${kind.replace("_", " ")}`,
        entityType: "product",
        entityId: id,
        entityLabel: product.name,
        metadata: { changeQty, balanceAfter: after, reason: data.reason },
      });

      return { onHand: after };
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

productsRouter.patch("/:id/threshold", requireRole("owner"), async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { threshold } = thresholdSchema.parse(req.body);

    const updated = await withTransaction(async (client) => {
      const resUpdate = await client.query<{ id: string; name: string; threshold: number }>(
        `UPDATE products SET threshold = $1, updated_at = NOW()
         WHERE id = $2 AND deleted_at IS NULL
         RETURNING id, name, threshold`,
        [threshold, id],
      );
      if (!resUpdate.rows[0]) throw new AppError(404, "Product not found.");

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Updated threshold",
        entityType: "product",
        entityId: id,
        entityLabel: resUpdate.rows[0].name,
        metadata: { threshold },
      });

      return resUpdate.rows[0];
    });

    res.json({ product: updated });
  } catch (err) {
    next(err);
  }
});
