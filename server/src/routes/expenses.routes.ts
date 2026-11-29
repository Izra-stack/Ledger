import { Router } from "express";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { logAudit } from "../services/audit.service.js";

export const expensesRouter = Router();
expensesRouter.use(authenticate, requireRole("owner", "staff"));

const createExpenseSchema = z.object({
  description: z.string().trim().min(1).max(400),
  amount: z.number().positive().max(10_000_000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid YYYY-MM-DD date required."),
});

expensesRouter.get("/", async (_req, res, next) => {
  try {
    const result = await pool.query<{
      id: string;
      reference_no: string;
      description: string;
      amount_cents: string;
      expense_date: string;
    }>(
      `SELECT id, reference_no::text, description, amount_cents::text,
              TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date
       FROM expenses
       WHERE deleted_at IS NULL
       ORDER BY expense_date DESC, reference_no DESC`,
    );

    res.json({
      expenses: result.rows.map((r) => ({
        id: r.id,
        reference: String(r.reference_no).padStart(3, "0"),
        description: r.description,
        amount: Number(r.amount_cents) / 100,
        date: r.expense_date,
      })),
    });
  } catch (err) {
    next(err);
  }
});

expensesRouter.post("/", requireRole("staff"), async (req, res, next) => {
  try {
    const data = createExpenseSchema.parse(req.body);
    const amountCents = Math.round(data.amount * 100);

    const expense = await withTransaction(async (client) => {
      const inserted = await client.query<{
        id: string;
        reference_no: string;
        description: string;
        amount_cents: string;
        expense_date: string;
      }>(
        `INSERT INTO expenses (description, amount_cents, expense_date, created_by)
         VALUES ($1, $2, $3, $4)
         RETURNING id, reference_no::text, description, amount_cents::text,
                   TO_CHAR(expense_date, 'YYYY-MM-DD') AS expense_date`,
        [data.description, amountCents, data.date, req.user!.id],
      );

      const e = inserted.rows[0];
      const ref = String(e.reference_no).padStart(3, "0");

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Recorded expense",
        entityType: "expense",
        entityId: e.id,
        entityLabel: `Expense #${ref}`,
        metadata: { amountCents },
      });

      return {
        id: e.id,
        reference: ref,
        description: e.description,
        amount: Number(e.amount_cents) / 100,
        date: e.expense_date,
      };
    });

    res.status(201).json({ expense });
  } catch (err) {
    next(err);
  }
});
