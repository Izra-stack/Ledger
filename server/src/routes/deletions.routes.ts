import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAudit } from "../services/audit.service.js";
import { outstandingCents } from "../services/financial.service.js";

export const deletionsRouter = Router();
deletionsRouter.use(authenticate, requireRole("owner", "staff"));

const submitSchema = z.object({
  entityType: z.enum(["sale", "payment", "expense"]),
  entityId: z.string().uuid(),
  reason: z.string().trim().min(1, "Reason is required.").max(500),
});

const decisionSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("Approved") }),
  z.object({
    status: z.literal("Rejected"),
    reason: z.string().trim().min(1, "Rejection reason is required.").max(500),
  }),
]);

deletionsRouter.get("/", async (req, res, next) => {
  try {
    const result = await pool.query<{
      id: string;
      entity_type: "sale" | "payment" | "expense";
      entity_id: string;
      entity_label: string;
      requester_name: string;
      reason: string;
      status: "pending" | "approved" | "rejected";
      rejection_reason: string | null;
    }>(
      `SELECT dr.id, dr.entity_type, dr.entity_id, dr.entity_label,
              u.name AS requester_name, dr.reason, dr.status, dr.rejection_reason
       FROM deletion_requests dr
       JOIN users u ON u.id = dr.requested_by
       WHERE ($1::text = 'owner' OR dr.requested_by = $2)
       ORDER BY dr.created_at DESC`,
      [req.user!.role, req.user!.id],
    );

    const statusCap = {
      pending: "Pending",
      approved: "Approved",
      rejected: "Rejected",
    } as const;

    res.json({
      requests: result.rows.map((r) => ({
        id: r.id,
        entityType: r.entity_type,
        entityId: r.entity_id,
        record: r.entity_label,
        requester: r.requester_name,
        status: statusCap[r.status],
        reason: r.reason,
        rejectionReason: r.rejection_reason ?? undefined,
      })),
    });
  } catch (err) {
    next(err);
  }
});

deletionsRouter.post("/", requireRole("staff"), async (req, res, next) => {
  try {
    const data = submitSchema.parse(req.body);

    const created = await withTransaction(async (client) => {
      let label = "";
      if (data.entityType === "sale") {
        const s = await client.query<{ reference_no: string }>(
          `SELECT reference_no::text FROM sales WHERE id = $1 AND deleted_at IS NULL`,
          [data.entityId],
        );
        if (!s.rows[0]) throw new AppError(404, "Sale not found.");
        label = `Sale #${s.rows[0].reference_no}`;
      } else if (data.entityType === "payment") {
        const p = await client.query<{ reference_no: string }>(
          `SELECT reference_no::text FROM payments WHERE id = $1 AND deleted_at IS NULL`,
          [data.entityId],
        );
        if (!p.rows[0]) throw new AppError(404, "Payment not found.");
        label = `Payment #${p.rows[0].reference_no}`;
      } else {
        const e = await client.query<{ reference_no: string }>(
          `SELECT reference_no::text FROM expenses WHERE id = $1 AND deleted_at IS NULL`,
          [data.entityId],
        );
        if (!e.rows[0]) throw new AppError(404, "Expense not found.");
        label = `Expense #${String(e.rows[0].reference_no).padStart(3, "0")}`;
      }

      const existing = await client.query<{ id: string }>(
        `SELECT id FROM deletion_requests
         WHERE entity_type = $1 AND entity_id = $2 AND status IN ('pending', 'approved')`,
        [data.entityType, data.entityId],
      );
      if (existing.rows[0]) {
        throw new AppError(409, "A deletion request already exists for this record.");
      }

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO deletion_requests (entity_type, entity_id, entity_label, requested_by, reason)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [data.entityType, data.entityId, label, req.user!.id, data.reason],
      );

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Requested deletion",
        entityType: data.entityType,
        entityId: data.entityId,
        entityLabel: label,
        metadata: { reason: data.reason },
      });

      return { id: inserted.rows[0].id, record: label };
    });

    res.status(201).json({ request: created });
  } catch (err) {
    next(err);
  }
});

deletionsRouter.delete("/:id", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const result = await pool.query<{ id: string }>(
      `DELETE FROM deletion_requests
       WHERE id = $1 AND status = 'approved'
         AND ($2::text = 'owner' OR requested_by = $3)
       RETURNING id`,
      [id, req.user!.role, req.user!.id],
    );
    if (!result.rows[0]) {
      throw new AppError(404, "Approved deletion request not found.");
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

deletionsRouter.post(
  "/:id/decision",
  requireRole("owner"),
  async (req, res, next) => {
    try {
      const id = z.string().uuid().parse(req.params.id);
      const decision = decisionSchema.parse(req.body);

      await withTransaction(async (client) => {
        const reqRes = await client.query<{
          id: string;
          entity_type: "sale" | "payment" | "expense";
          entity_id: string;
          entity_label: string;
          status: string;
        }>(
          `SELECT id, entity_type, entity_id, entity_label, status
           FROM deletion_requests
           WHERE id = $1
           FOR UPDATE`,
          [id],
        );

        const item = reqRes.rows[0];
        if (!item) throw new AppError(404, "Deletion request not found.");
        if (item.status !== "pending") {
          throw new AppError(409, "This request has already been decided.");
        }

        if (decision.status === "Rejected") {
          await client.query(
            `UPDATE deletion_requests
             SET status = 'rejected', rejection_reason = $1, reviewed_by = $2, reviewed_at = NOW()
             WHERE id = $3`,
            [decision.reason, req.user!.id, id],
          );

          await logAudit(client, {
            actorId: req.user!.id,
            actorName: req.user!.name,
            action: "Rejected deletion",
            entityType: item.entity_type,
            entityId: item.entity_id,
            entityLabel: item.entity_label,
            metadata: { rejectionReason: decision.reason },
          });
          return;
        }

        // Approved: soft-delete target entity and reverse side effects atomically
        if (item.entity_type === "expense") {
          await client.query(
            `UPDATE expenses SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL`,
            [item.entity_id],
          );
        } else if (item.entity_type === "payment") {
          const payRes = await client.query<{
            sale_id: string;
            amount_cents: string;
          }>(
            `UPDATE payments SET deleted_at = NOW()
             WHERE id = $1 AND deleted_at IS NULL
             RETURNING sale_id, amount_cents::text`,
            [item.entity_id],
          );
          if (payRes.rows[0]) {
            const saleRes = await client.query<{
              total_cents: string;
              paid_cents: string;
            }>(
              `SELECT total_cents::text, paid_cents::text FROM sales WHERE id = $1 FOR UPDATE`,
              [payRes.rows[0].sale_id],
            );
            if (saleRes.rows[0]) {
              const newPaid =
                Number(saleRes.rows[0].paid_cents) - Number(payRes.rows[0].amount_cents);
              const total = Number(saleRes.rows[0].total_cents);
              if (outstandingCents(total, newPaid) === null) {
                throw new AppError(409, "The sale balance needs review before this payment can be removed.");
              }
              const nextStatus =
                newPaid === 0 && total > 0
                  ? "credit"
                  : newPaid >= total
                    ? "paid"
                    : "partial";
              await client.query(
                `UPDATE sales SET paid_cents = $1, status = $2 WHERE id = $3`,
                [newPaid, nextStatus, payRes.rows[0].sale_id],
              );
            }
          }
        } else if (item.entity_type === "sale") {
          const saleItems = await client.query<{
            product_id: string;
            quantity: number;
          }>(`SELECT product_id, quantity FROM sale_items WHERE sale_id = $1`, [
            item.entity_id,
          ]);

          for (const si of saleItems.rows) {
            const p = await client.query<{ on_hand: number }>(
              `SELECT on_hand FROM products WHERE id = $1 FOR UPDATE`,
              [si.product_id],
            );
            if (p.rows[0]) {
              const after = p.rows[0].on_hand + si.quantity;
              if (after > 2_147_483_647) {
                throw new AppError(409, "Inventory needs review before this sale can be reversed.");
              }
              await client.query(
                `UPDATE products SET on_hand = $1, updated_at = NOW() WHERE id = $2`,
                [after, si.product_id],
              );
              await client.query(
                `INSERT INTO stock_movements (product_id, kind, change_qty, balance_after, reason, reference_type, reference_id, created_by)
                 VALUES ($1, 'adjustment', $2, $3, $4, 'sale_deletion', $5, $6)`,
                [
                  si.product_id,
                  si.quantity,
                  after,
                  `Reversed ${item.entity_label}`,
                  item.entity_id,
                  req.user!.id,
                ],
              );
            }
          }

          await client.query(
            `UPDATE payments SET deleted_at = NOW() WHERE sale_id = $1 AND deleted_at IS NULL`,
            [item.entity_id],
          );
          await client.query(
            `UPDATE sales SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL`,
            [item.entity_id],
          );
        }

        await client.query(
          `UPDATE deletion_requests
           SET status = 'approved', reviewed_by = $1, reviewed_at = NOW()
           WHERE id = $2`,
          [req.user!.id, id],
        );

        await logAudit(client, {
          actorId: req.user!.id,
          actorName: req.user!.name,
          action: "Approved deletion",
          entityType: item.entity_type,
          entityId: item.entity_id,
          entityLabel: item.entity_label,
        });
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  },
);
