import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAudit } from "../services/audit.service.js";
import { addCents } from "../services/financial.service.js";

export const salesRouter = Router();
salesRouter.use(authenticate, requireRole("owner", "staff"));

const createSaleSchema = z.object({
  farmerId: z.string().uuid(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive().max(2_147_483_647),
      }),
    )
    .min(1),
  paidCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});

salesRouter.get("/", async (_req, res, next) => {
  try {
    const result = await pool.query<{
      id: string;
      reference_no: string;
      farmer_id: string;
      farmer_name: string;
      sale_date: string;
      total_cents: string;
      paid_cents: string;
      items_summary: string | null;
    }>(
      `SELECT s.id, s.reference_no::text, s.farmer_id, f.name AS farmer_name,
              TO_CHAR(s.sale_date, 'YYYY-MM-DD') AS sale_date,
              s.total_cents::text, s.paid_cents::text,
              (
                SELECT STRING_AGG(si.quantity || ' ' || si.unit_snapshot || ' of ' || si.product_name_snapshot, ', ')
                FROM sale_items si WHERE si.sale_id = s.id
              ) AS items_summary
       FROM sales s
       JOIN farmers f ON f.id = s.farmer_id
       WHERE s.deleted_at IS NULL
       ORDER BY s.sale_date DESC, s.reference_no DESC`,
    );

    const transactions = result.rows.map((r) => {
      const totalCents = Number(r.total_cents);
      const paidCents = Number(r.paid_cents);
      return {
        id: r.id,
        reference: Number(r.reference_no),
        label: `Sale #${r.reference_no}`,
        farmerId: r.farmer_id,
        farmer: r.farmer_name,
        date: r.sale_date,
        amount: totalCents / 100,
        paymentsReceived: paidCents / 100,
        balance: (totalCents - paidCents) / 100,
        items: r.items_summary ?? undefined,
      };
    });

    res.json({ transactions });
  } catch (err) {
    next(err);
  }
});

salesRouter.post("/", requireRole("staff"), async (req, res, next) => {
  try {
    const data = createSaleSchema.parse(req.body);
    const uniqueProducts = new Set(data.items.map((i) => i.productId));
    if (uniqueProducts.size !== data.items.length) {
      throw new AppError(400, "Duplicate products in cart are not allowed.");
    }

    const receipt = await withTransaction(async (client) => {
      const farmerRes = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM farmers WHERE id = $1 AND deleted_at IS NULL`,
        [data.farmerId],
      );
      const farmer = farmerRes.rows[0];
      if (!farmer) throw new AppError(404, "Selected farmer not found.");

      const prodIds = data.items.map((i) => i.productId).sort();
      const prodRes = await client.query<{
        id: string;
        name: string;
        unit: string;
        unit_price_cents: string;
        on_hand: number;
      }>(
        `SELECT id, name, unit, unit_price_cents::text, on_hand
         FROM products
         WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL
         ORDER BY id
         FOR UPDATE`,
        [prodIds],
      );

      const prodMap = new Map(prodRes.rows.map((p) => [p.id, p]));
      let totalCents = 0;
      const lines: Array<{
        id: string;
        name: string;
        unit: string;
        quantity: number;
        price: number;
      }> = [];

      for (const item of data.items) {
        const product = prodMap.get(item.productId);
        if (!product) {
          throw new AppError(400, "One or more products are no longer available.");
        }
        if (item.quantity > product.on_hand) {
          throw new AppError(
            409,
            `Insufficient stock for ${product.name}. Available: ${product.on_hand}.`,
          );
        }
        const priceCents = Number(product.unit_price_cents);
        const lineTotalCents = priceCents * item.quantity;
        const nextTotalCents = addCents(totalCents, lineTotalCents);
        if (!Number.isSafeInteger(priceCents) || nextTotalCents === null) {
          throw new AppError(400, "Sale total exceeds the supported amount.");
        }
        totalCents = nextTotalCents;
        lines.push({
          id: product.id,
          name: product.name,
          unit: product.unit,
          quantity: item.quantity,
          price: priceCents,
        });
      }

      if (data.paidCents > totalCents) {
        throw new AppError(400, "Payment amount cannot exceed sale total.");
      }

      const status =
        data.paidCents === 0 && totalCents > 0
          ? "credit"
          : data.paidCents === totalCents
            ? "paid"
            : "partial";

      const saleRes = await client.query<{
        id: string;
        reference_no: string;
        sale_date: string;
      }>(
        `INSERT INTO sales (farmer_id, total_cents, paid_cents, status, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, reference_no::text, TO_CHAR(sale_date, 'YYYY-MM-DD') AS sale_date`,
        [farmer.id, totalCents, data.paidCents, status, req.user!.id],
      );
      const sale = saleRes.rows[0];

      for (const line of lines) {
        await client.query(
          `INSERT INTO sale_items (sale_id, product_id, product_name_snapshot, unit_snapshot, unit_price_cents, quantity, line_total_cents)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            sale.id,
            line.id,
            line.name,
            line.unit,
            line.price,
            line.quantity,
            line.price * line.quantity,
          ],
        );

        const product = prodMap.get(line.id)!;
        const balanceAfter = product.on_hand - line.quantity;

        await client.query(
          `UPDATE products SET on_hand = $1, updated_at = NOW() WHERE id = $2`,
          [balanceAfter, line.id],
        );

        await client.query(
          `INSERT INTO stock_movements (product_id, kind, change_qty, balance_after, reason, reference_type, reference_id, created_by)
           VALUES ($1, 'stock_out', $2, $3, $4, 'sale', $5, $6)`,
          [
            line.id,
            -line.quantity,
            balanceAfter,
            `Sale #${sale.reference_no}`,
            sale.id,
            req.user!.id,
          ],
        );
      }

      if (data.paidCents > 0) {
        await client.query(
          `INSERT INTO payments (sale_id, farmer_id, amount_cents, is_initial_pos_payment, created_by)
           VALUES ($1, $2, $3, TRUE, $4)`,
          [sale.id, farmer.id, data.paidCents, req.user!.id],
        );
      }

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Recorded sale",
        entityType: "sale",
        entityId: sale.id,
        entityLabel: `Sale #${sale.reference_no}`,
        metadata: { totalCents, paidCents: data.paidCents, farmerId: farmer.id },
      });

      return {
        id: sale.id,
        reference: Number(sale.reference_no),
        farmerId: farmer.id,
        farmer: farmer.name,
        date: sale.sale_date,
        total: totalCents,
        paid: data.paidCents,
        lines,
      };
    });

    res.status(201).json({ receipt });
  } catch (err) {
    next(err);
  }
});
