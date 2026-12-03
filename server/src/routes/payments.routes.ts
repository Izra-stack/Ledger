import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAudit } from "../services/audit.service.js";
import { outstandingCents } from "../services/financial.service.js";

export const paymentsRouter = Router();
paymentsRouter.use(authenticate, requireRole("owner", "staff"));

const createPaymentSchema = z.object({
  saleReference: z.number().int().positive(),
  amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  expectedDueCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

paymentsRouter.get("/", async (_req, res, next) => {
  try {
    const result = await pool.query<{
      id: string;
      reference_no: string;
      sale_reference: string;
      farmer_name: string;
      payment_date: string;
      amount_cents: string;
    }>(
      `SELECT p.id, p.reference_no::text, s.reference_no::text AS sale_reference,
              f.name AS farmer_name,
              TO_CHAR(p.payment_date, 'YYYY-MM-DD') AS payment_date,
              p.amount_cents::text
       FROM payments p
       JOIN sales s ON s.id = p.sale_id
       JOIN farmers f ON f.id = p.farmer_id
       WHERE p.deleted_at IS NULL AND s.deleted_at IS NULL
       ORDER BY p.payment_date DESC, p.reference_no DESC`,
    );

    res.json({
      payments: result.rows.map((r) => ({
        uuid: r.id,
        id: Number(r.reference_no),
        reference: Number(r.sale_reference),
        farmer: r.farmer_name,
        date: r.payment_date,
        cents: Number(r.amount_cents),
      })),
    });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.post("/", requireRole("staff"), async (req, res, next) => {
  try {
    const data = createPaymentSchema.parse(req.body);

    const payment = await withTransaction(async (client) => {
      const saleRes = await client.query<{
        id: string;
        reference_no: string;
        farmer_id: string;
        total_cents: string;
        paid_cents: string;
      }>(
        `SELECT id, reference_no::text, farmer_id, total_cents::text, paid_cents::text
         FROM sales
         WHERE reference_no = $1 AND deleted_at IS NULL
         FOR UPDATE`,
        [data.saleReference],
      );

      const sale = saleRes.rows[0];
      if (!sale) {
        throw new AppError(404, "Sale not found.");
      }

      const totalCents = Number(sale.total_cents);
      const paidCents = Number(sale.paid_cents);
      const dueCents = outstandingCents(totalCents, paidCents);
      if (dueCents === null) {
        throw new AppError(409, "This sale balance needs review before another payment can be recorded.");
      }
      if (dueCents !== data.expectedDueCents) {
        throw new AppError(
          409,
          "The balance changed. Close this dialog and review the sale again.",
        );
      }

      if (data.amountCents > dueCents) {
        throw new AppError(
          400,
          "Enter an amount greater than zero and no more than the balance.",
        );
      }

      const nextPaidCents = totalCents - (dueCents - data.amountCents);
      const nextStatus =
        nextPaidCents >= totalCents ? "paid" : "partial";

      await client.query(
        `UPDATE sales SET paid_cents = $1, status = $2 WHERE id = $3`,
        [nextPaidCents, nextStatus, sale.id],
      );

      const inserted = await client.query<{
        id: string;
        reference_no: string;
        payment_date: string;
      }>(
        `INSERT INTO payments (sale_id, farmer_id, amount_cents, is_initial_pos_payment, created_by)
         VALUES ($1, $2, $3, FALSE, $4)
         RETURNING id, reference_no::text, TO_CHAR(payment_date, 'YYYY-MM-DD') AS payment_date`,
        [sale.id, sale.farmer_id, data.amountCents, req.user!.id],
      );

      const p = inserted.rows[0];
      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Recorded payment",
        entityType: "payment",
        entityId: p.id,
        entityLabel: `Payment #${p.reference_no}`,
        metadata: { saleReference: data.saleReference, amountCents: data.amountCents },
      });

      return {
        uuid: p.id,
        id: Number(p.reference_no),
        reference: data.saleReference,
        date: p.payment_date,
        cents: data.amountCents,
      };
    });

    res.status(201).json({ payment });
  } catch (err) {
    next(err);
  }
});
