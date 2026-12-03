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
  cents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const assistancePaymentSchema = z.object({
  amountCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  expectedDueCents: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

cashAssistanceRouter.get("/", async (_req, res, next) => {
  try {
    const [result, harvestsRes, paymentsRes] = await Promise.all([pool.query<{
      id: string;
      farmer_id: string;
      farmer_name: string;
      amount_cents: string;
      principal_outstanding_cents: string;
      interest_due_cents: string;
      harvest_cycles: number;
      date: string;
      time: string;
    }>(
      `SELECT ca.id, ca.farmer_id, f.name AS farmer_name,
              ca.amount_cents::text, ca.principal_outstanding_cents::text,
              ca.interest_due_cents::text, ca.harvest_cycles,
              TO_CHAR(ca.released_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
              TO_CHAR(ca.released_at AT TIME ZONE 'UTC', 'HH24:MI') AS time
       FROM cash_assistance ca
       JOIN farmers f ON f.id = ca.farmer_id
       WHERE ca.deleted_at IS NULL
       ORDER BY ca.released_at DESC`,
    ), pool.query<{
      cash_assistance_id: string;
      cycle_no: number;
      principal_cents: string;
      interest_cents: string;
      recorded_at: string;
    }>(
      `SELECT cash_assistance_id, cycle_no, principal_cents::text, interest_cents::text,
              TO_CHAR(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS recorded_at
       FROM cash_assistance_harvests ORDER BY recorded_at DESC`,
    ), pool.query<{
      id: string;
      cash_assistance_id: string;
      amount_cents: string;
      interest_paid_cents: string;
      principal_paid_cents: string;
      payment_date: string;
    }>(
      `SELECT id, cash_assistance_id, amount_cents::text, interest_paid_cents::text,
              principal_paid_cents::text, TO_CHAR(payment_date, 'YYYY-MM-DD') AS payment_date
       FROM cash_assistance_payments ORDER BY payment_date DESC, created_at DESC`,
    )]);

    const harvestsByLoan = new Map<string, Array<Record<string, number | string>>>();
    for (const row of harvestsRes.rows) {
      const rows = harvestsByLoan.get(row.cash_assistance_id) ?? [];
      rows.push({
        cycle: row.cycle_no,
        principalCents: Number(row.principal_cents),
        interestCents: Number(row.interest_cents),
        date: row.recorded_at,
      });
      harvestsByLoan.set(row.cash_assistance_id, rows);
    }
    const paymentsByLoan = new Map<string, Array<Record<string, number | string>>>();
    for (const row of paymentsRes.rows) {
      const rows = paymentsByLoan.get(row.cash_assistance_id) ?? [];
      rows.push({
        id: row.id,
        cents: Number(row.amount_cents),
        interestPaidCents: Number(row.interest_paid_cents),
        principalPaidCents: Number(row.principal_paid_cents),
        date: row.payment_date,
      });
      paymentsByLoan.set(row.cash_assistance_id, rows);
    }

    res.json({
      records: result.rows.map((r) => ({
        id: r.id,
        farmerId: r.farmer_id,
        farmerName: r.farmer_name,
        cents: Number(r.amount_cents),
        principalOutstandingCents: Number(r.principal_outstanding_cents),
        interestDueCents: Number(r.interest_due_cents),
        harvestCycles: r.harvest_cycles,
        harvestHistory: harvestsByLoan.get(r.id) ?? [],
        paymentHistory: paymentsByLoan.get(r.id) ?? [],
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
        `INSERT INTO cash_assistance
           (farmer_id, amount_cents, principal_outstanding_cents, released_at, created_by)
         VALUES ($1, $2, $2, $3::timestamptz, $4)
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
        principalOutstandingCents: data.cents,
        interestDueCents: 0,
        harvestCycles: 0,
        date: data.date,
        time: data.time,
      };
    });

    res.status(201).json({ record });
  } catch (err) {
    next(err);
  }
});

cashAssistanceRouter.post("/:id/harvest", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const result = await withTransaction(async (client) => {
      const found = await client.query<{
        farmer_id: string;
        farmer_name: string;
        principal_outstanding_cents: string;
        interest_due_cents: string;
        harvest_cycles: number;
      }>(
        `SELECT ca.farmer_id, f.name AS farmer_name,
                ca.principal_outstanding_cents::text, ca.interest_due_cents::text,
                ca.harvest_cycles
         FROM cash_assistance ca
         JOIN farmers f ON f.id = ca.farmer_id
         WHERE ca.id = $1 AND ca.deleted_at IS NULL
         FOR UPDATE OF ca`,
        [id],
      );
      const loan = found.rows[0];
      if (!loan) throw new AppError(404, "Cash assistance record not found.");
      const principal = Number(loan.principal_outstanding_cents);
      if (principal <= 0) throw new AppError(409, "No unpaid principal remains for another harvest interest charge.");
      const interestDue = Number(loan.interest_due_cents);
      const interestCents = Number((BigInt(principal) * 500n + 5_000n) / 10_000n);
      if (!Number.isSafeInteger(interestCents) || !Number.isSafeInteger(principal + interestDue + interestCents)) {
        throw new AppError(400, "The balance exceeds the supported amount.");
      }
      const cycle = loan.harvest_cycles + 1;
      const updated = await client.query<{
        principal_outstanding_cents: string;
        interest_due_cents: string;
        harvest_cycles: number;
      }>(
        `UPDATE cash_assistance
         SET interest_due_cents = interest_due_cents + $1, harvest_cycles = $2
         WHERE id = $3
         RETURNING principal_outstanding_cents::text, interest_due_cents::text, harvest_cycles`,
        [interestCents, cycle, id],
      );
      await client.query(
        `INSERT INTO cash_assistance_harvests
           (cash_assistance_id, cycle_no, principal_cents, interest_cents, recorded_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, cycle, principal, interestCents, req.user!.id],
      );
      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Applied cash assistance harvest interest",
        entityType: "cash_assistance",
        entityId: id,
        entityLabel: loan.farmer_name,
        metadata: { cycle, principalCents: principal, interestCents, rateBps: 500 },
      });
      const row = updated.rows[0];
      return {
        principalOutstandingCents: Number(row.principal_outstanding_cents),
        interestDueCents: Number(row.interest_due_cents),
        harvestCycles: row.harvest_cycles,
        interestAddedCents: interestCents,
      };
    });
    res.json({ loan: result });
  } catch (err) {
    next(err);
  }
});

cashAssistanceRouter.post("/:id/payments", async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const data = assistancePaymentSchema.parse(req.body);
    const payment = await withTransaction(async (client) => {
      const found = await client.query<{
        farmer_id: string;
        farmer_name: string;
        principal_outstanding_cents: string;
        interest_due_cents: string;
      }>(
        `SELECT ca.farmer_id, f.name AS farmer_name,
                ca.principal_outstanding_cents::text, ca.interest_due_cents::text
         FROM cash_assistance ca
         JOIN farmers f ON f.id = ca.farmer_id
         WHERE ca.id = $1 AND ca.deleted_at IS NULL
         FOR UPDATE OF ca`,
        [id],
      );
      const loan = found.rows[0];
      if (!loan) throw new AppError(404, "Cash assistance record not found.");
      const principal = Number(loan.principal_outstanding_cents);
      const interestDue = Number(loan.interest_due_cents);
      const due = principal + interestDue;
      if (due <= 0) throw new AppError(409, "This cash assistance loan is already paid.");
      if (!Number.isSafeInteger(due)) throw new AppError(400, "The balance exceeds the supported amount.");
      if (due !== data.expectedDueCents) throw new AppError(409, "The balance changed. Review the loan again.");
      if (data.amountCents > due) throw new AppError(400, "Payment cannot exceed the outstanding balance.");
      const interestPaidCents = Math.min(data.amountCents, interestDue);
      const principalPaidCents = data.amountCents - interestPaidCents;
      const updated = await client.query<{
        principal_outstanding_cents: string;
        interest_due_cents: string;
      }>(
        `UPDATE cash_assistance
         SET principal_outstanding_cents = principal_outstanding_cents - $1,
             interest_due_cents = interest_due_cents - $2
         WHERE id = $3
         RETURNING principal_outstanding_cents::text, interest_due_cents::text`,
        [principalPaidCents, interestPaidCents, id],
      );
      const inserted = await client.query<{ id: string; payment_date: string; created_at: string }>(
        `INSERT INTO cash_assistance_payments
           (cash_assistance_id, amount_cents, interest_paid_cents, principal_paid_cents, recorded_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, TO_CHAR(payment_date, 'YYYY-MM-DD') AS payment_date, created_at`,
        [id, data.amountCents, interestPaidCents, principalPaidCents, req.user!.id],
      );
      const p = inserted.rows[0];
      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: "Recorded cash assistance repayment",
        entityType: "cash_assistance",
        entityId: id,
        entityLabel: loan.farmer_name,
        metadata: { amountCents: data.amountCents, interestPaidCents, principalPaidCents },
      });
      return {
        id: p.id,
        date: p.payment_date,
        cents: data.amountCents,
        interestPaidCents,
        principalPaidCents,
        principalOutstandingCents: Number(updated.rows[0].principal_outstanding_cents),
        interestDueCents: Number(updated.rows[0].interest_due_cents),
      };
    });
    res.status(201).json({ payment });
  } catch (err) {
    next(err);
  }
});
