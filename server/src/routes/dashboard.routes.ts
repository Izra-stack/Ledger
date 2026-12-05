import { Router, type RequestHandler } from "express";
import * as rateLimitNs from "express-rate-limit";
import type { Options as RateLimitOptions } from "express-rate-limit";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { unwrapDefault } from "../config/interop.js";

const rateLimit = unwrapDefault<(options?: Partial<RateLimitOptions>) => RequestHandler>(rateLimitNs);

export const dashboardRouter = Router();
dashboardRouter.use(authenticate);
dashboardRouter.use(["/reports/financial", "/audit-logs"], rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many report requests. Try again shortly.", code: "RATE_LIMITED" },
}));

dashboardRouter.get(
  "/owner/dashboard",
  requireRole("owner"),
  async (_req, res, next) => {
    try {
      const [totalsRes, weeklyRes, deletionsRes, alertsRes] = await Promise.all([
        pool.query<{
          collections_cents: string;
          outstanding_cents: string;
          expenses_cents: string;
        }>(`
          SELECT
            (COALESCE((SELECT SUM(amount_cents) FROM payments WHERE deleted_at IS NULL), 0) +
             COALESCE((SELECT SUM(amount_cents) FROM cash_assistance_payments), 0))::text AS collections_cents,
            (COALESCE((SELECT SUM(total_cents - paid_cents) FROM sales WHERE deleted_at IS NULL), 0) +
             COALESCE((SELECT SUM(principal_outstanding_cents + interest_due_cents) FROM cash_assistance WHERE deleted_at IS NULL), 0))::text AS outstanding_cents,
            COALESCE((SELECT SUM(amount_cents) FROM expenses WHERE deleted_at IS NULL), 0)::text AS expenses_cents
        `),
        pool.query<{ week_idx: number; amount_cents: string }>(`
          WITH weeks AS (
            SELECT generate_series(1, 4) AS week_idx
          ), collections AS (
            SELECT payment_date, amount_cents FROM payments WHERE deleted_at IS NULL
            UNION ALL
            SELECT payment_date, amount_cents FROM cash_assistance_payments
          )
          SELECT w.week_idx,
                 COALESCE(SUM(p.amount_cents), 0)::text AS amount_cents
          FROM weeks w
          LEFT JOIN collections p
            ON TRUE
           AND p.payment_date >= CURRENT_DATE - ((4 - w.week_idx) * 7 + 6)
           AND p.payment_date <= CURRENT_DATE - ((4 - w.week_idx) * 7)
          GROUP BY w.week_idx
          ORDER BY w.week_idx
        `),
        pool.query<{ entity_label: string; reason: string }>(
          `SELECT entity_label, reason FROM deletion_requests WHERE status = 'pending' ORDER BY created_at DESC LIMIT 10`,
        ),
        pool.query<{ name: string; on_hand: number; threshold: number }>(
          `SELECT name, on_hand, threshold FROM products WHERE deleted_at IS NULL AND on_hand <= threshold ORDER BY on_hand ASC LIMIT 10`,
        ),
      ]);

      const totals = totalsRes.rows[0];
      const weeklyCollections = weeklyRes.rows.map(
        (r) => Number(r.amount_cents) / 100,
      );
      const totalCollected = Number(totals.collections_cents) / 100;

      const reviewItems = [
        {
          id: "deletion-requests",
          title: "Deletion requests",
          status: `${deletionsRes.rows.length} pending`,
          entries: deletionsRes.rows.map(
            (d) => `${d.entity_label} — ${d.reason}`,
          ),
        },
        {
          id: "stock-alerts",
          title: "Stock alerts",
          status: `${alertsRes.rows.length} products`,
          entries: alertsRes.rows.map(
            (p) => `${p.name} is below its reorder level (${p.on_hand}/${p.threshold})`,
          ),
        },
      ];

      res.json({
        summary: [
          { name: "Collections", amount: totalCollected },
          {
            name: "Outstanding balances",
            amount: Number(totals.outstanding_cents) / 100,
          },
          { name: "Expenses", amount: Number(totals.expenses_cents) / 100 },
        ],
        totalCollected,
        weeklyCollections,
        reviewItems,
      });
    } catch (err) {
      next(err);
    }
  },
);

dashboardRouter.get(
  "/staff/dashboard",
  requireRole("staff"),
  async (_req, res, next) => {
    try {
      const [activityRes, alertsRes] = await Promise.all([
        pool.query<{ name: string; amount_cents: string }>(`
          SELECT name, amount_cents::text FROM (
            SELECT 'Sale #' || reference_no AS name, total_cents AS amount_cents, created_at FROM sales WHERE deleted_at IS NULL
            UNION ALL
            SELECT 'Payment #' || reference_no AS name, amount_cents, created_at FROM payments WHERE deleted_at IS NULL AND NOT is_initial_pos_payment
            UNION ALL
            SELECT 'Expense #' || LPAD(reference_no::text, 3, '0') AS name, amount_cents, created_at FROM expenses WHERE deleted_at IS NULL
            UNION ALL
            SELECT 'Cash assistance' AS name, amount_cents, created_at FROM cash_assistance WHERE deleted_at IS NULL
            UNION ALL
            SELECT 'Cash assistance repayment' AS name, amount_cents, created_at FROM cash_assistance_payments
          ) recent
          ORDER BY created_at DESC
          LIMIT 6
        `),
        pool.query<{ name: string; alert: string }>(`
          SELECT name,
                 CASE WHEN on_hand <= threshold THEN 'Low stock' ELSE 'Nearing expiry' END AS alert
          FROM products
          WHERE deleted_at IS NULL
            AND (on_hand <= threshold OR (expiry_date IS NOT NULL AND expiry_date <= CURRENT_DATE + INTERVAL '30 days'))
          ORDER BY on_hand ASC
          LIMIT 5
        `),
      ]);

      res.json({
        activity: activityRes.rows.map((r) => ({
          name: r.name,
          amount: Number(r.amount_cents) / 100,
        })),
        alerts: alertsRes.rows,
      });
    } catch (err) {
      next(err);
    }
  },
);

dashboardRouter.get(
  "/stock-alerts",
  requireRole("owner"),
  async (_req, res, next) => {
    try {
      const result = await pool.query<{
        id: string;
        code: string;
        name: string;
        unit: string;
        on_hand: number;
        threshold: number;
        expiry_date: string | null;
        expiry_display: string | null;
        is_low: boolean;
        is_expiring: boolean;
      }>(`
        SELECT id, code, name, unit, on_hand, threshold,
               TO_CHAR(expiry_date, 'YYYY-MM-DD') AS expiry_date,
               TO_CHAR(expiry_date, 'DD Mon YYYY') AS expiry_display,
               (on_hand <= threshold) AS is_low,
               (expiry_date IS NOT NULL AND expiry_date <= CURRENT_DATE + INTERVAL '30 days') AS is_expiring
        FROM products
        WHERE deleted_at IS NULL
          AND (on_hand <= threshold OR (expiry_date IS NOT NULL AND expiry_date <= CURRENT_DATE + INTERVAL '30 days'))
        ORDER BY on_hand ASC, expiry_date ASC NULLS LAST
      `);

      const alerts = result.rows.flatMap((p) => {
        const product = {
          id: p.id,
          code: p.code,
          name: p.name,
          unit: p.unit,
          onHand: p.on_hand,
          threshold: p.threshold,
          expiry: p.expiry_display ?? "—",
        };
        const out: Array<{
          product: typeof product;
          threshold: number;
          type: "Low stock" | "Nearing expiry";
          detail: string;
        }> = [];
        if (p.is_low) {
          out.push({
            product,
            threshold: p.threshold,
            type: "Low stock",
            detail: `${p.on_hand} of ${p.threshold} ${p.unit}`,
          });
        }
        if (p.is_expiring) {
          out.push({
            product,
            threshold: p.threshold,
            type: "Nearing expiry",
            detail: product.expiry,
          });
        }
        return out;
      });

      res.json({ alerts });
    } catch (err) {
      next(err);
    }
  },
);

const reportQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

dashboardRouter.get(
  "/reports/financial",
  requireRole("owner"),
  async (req, res, next) => {
    try {
      const { from, to } = reportQuerySchema.parse(req.query);
      const result = await pool.query<{
        sales_cents: string;
        assistance_cents: string;
        assistance_repayments_cents: string;
        outstanding_cents: string;
        expenses_cents: string;
      }>(
        `SELECT
           COALESCE((SELECT SUM(amount_cents) FROM payments WHERE deleted_at IS NULL AND payment_date BETWEEN $1 AND $2), 0)::text AS sales_cents,
           COALESCE((SELECT SUM(amount_cents) FROM cash_assistance WHERE deleted_at IS NULL AND (released_at AT TIME ZONE 'UTC')::date BETWEEN $1 AND $2), 0)::text AS assistance_cents,
           COALESCE((SELECT SUM(amount_cents) FROM cash_assistance_payments WHERE payment_date BETWEEN $1 AND $2), 0)::text AS assistance_repayments_cents,
           (COALESCE((SELECT SUM(total_cents - paid_cents) FROM sales WHERE deleted_at IS NULL AND sale_date BETWEEN $1 AND $2), 0) +
            COALESCE((SELECT SUM(principal_outstanding_cents + interest_due_cents) FROM cash_assistance WHERE deleted_at IS NULL AND (released_at AT TIME ZONE 'UTC')::date BETWEEN $1 AND $2), 0))::text AS outstanding_cents,
           COALESCE((SELECT SUM(amount_cents) FROM expenses WHERE deleted_at IS NULL AND expense_date BETWEEN $1 AND $2), 0)::text AS expenses_cents`,
        [from, to],
      );

      const row = result.rows[0];
      res.json({
        sales: Number(row.sales_cents) / 100,
        assistance: Number(row.assistance_cents) / 100,
        assistanceRepayments: Number(row.assistance_repayments_cents) / 100,
        outstanding: Number(row.outstanding_cents) / 100,
        expenses: Number(row.expenses_cents) / 100,
      });
    } catch (err) {
      next(err);
    }
  },
);

dashboardRouter.get(
  "/audit-logs",
  requireRole("owner"),
  async (req, res, next) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
      const date =
        typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : "";

      const result = await pool.query<{
        id: string;
        date_iso: string;
        date_display: string;
        user: string;
        action: string;
        record: string;
      }>(
        `SELECT id,
                TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date_iso,
                TO_CHAR(created_at AT TIME ZONE 'UTC', 'DD Mon') AS date_display,
                actor_name AS user,
                action,
                entity_label AS record
         FROM audit_logs
         WHERE ($1 = '' OR TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') = $1)
           AND ($2 = '' OR LOWER(actor_name || ' ' || action || ' ' || entity_label) LIKE '%' || $2 || '%')
         ORDER BY created_at DESC
         LIMIT 200`,
        [date, q],
      );

      res.json({ logs: result.rows });
    } catch (err) {
      next(err);
    }
  },
);

dashboardRouter.get("/notifications", async (req, res, next) => {
  try {
    const user = req.user!;
    const [readRes, dismissedRes] = await Promise.all([
      pool.query<{ notification_key: string }>(
        `SELECT notification_key FROM notification_reads WHERE user_id = $1`,
        [user.id],
      ),
      pool.query<{ notification_key: string }>(
        `SELECT notification_key FROM notification_dismissals WHERE user_id = $1`,
        [user.id],
      ),
    ]);
    const readKeys = readRes.rows.map((r) => r.notification_key);
    const dismissedKeys = new Set(dismissedRes.rows.map((r) => r.notification_key));

    if (user.role === "owner") {
      const [delCount, stockCount] = await Promise.all([
        pool.query<{ c: string }>(
          `SELECT COUNT(*)::text AS c FROM deletion_requests WHERE status = 'pending'`,
        ),
        pool.query<{ c: string }>(
          `SELECT COUNT(*)::text AS c FROM products WHERE deleted_at IS NULL AND on_hand <= threshold`,
        ),
      ]);
      const items = [];
      if (Number(delCount.rows[0].c) > 0) {
        items.push({
          id: `owner-deletions-${delCount.rows[0].c}`,
          title: "Deletion requests",
          detail: `${delCount.rows[0].c} requests are waiting for your approval.`,
        });
      }
      if (Number(stockCount.rows[0].c) > 0) {
        items.push({
          id: `owner-stock-${stockCount.rows[0].c}`,
          title: "Stock alerts",
          detail: `${stockCount.rows[0].c} products need a stock review.`,
        });
      }
      res.json({ notifications: items.filter((item) => !dismissedKeys.has(item.id)), readKeys });
      return;
    }

    const updatesRes = await pool.query<{
      id: string;
      status: string;
      entity_label: string;
    }>(
      `SELECT id, status, entity_label
       FROM deletion_requests
       WHERE requested_by = $1 AND status IN ('approved', 'rejected')
       ORDER BY reviewed_at DESC NULLS LAST
       LIMIT 10`,
      [user.id],
    );

    const updates = updatesRes.rows.map((u) => ({
      id: `staff-del-${u.id}-${u.status}`,
      status: u.status === "approved" ? "Approved" : "Rejected",
      record: u.entity_label,
      detail:
        u.status === "approved"
          ? "The record was removed from active use."
          : "The record stays active.",
    }));

    res.json({ updates: updates.filter((item) => !dismissedKeys.has(item.id)), readKeys });
  } catch (err) {
    next(err);
  }
});

dashboardRouter.post("/notifications/dismiss", async (req, res, next) => {
  try {
    const { keys } = z.object({ keys: z.array(z.string().min(1).max(150)).min(1).max(50) }).parse(req.body);
    await Promise.all(keys.map((key) => pool.query(
      `INSERT INTO notification_dismissals (user_id, notification_key)
       VALUES ($1, $2) ON CONFLICT (user_id, notification_key) DO NOTHING`,
      [req.user!.id, key],
    )));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

dashboardRouter.post("/notifications/read", async (req, res, next) => {
  try {
    const { keys } = z.object({ keys: z.array(z.string().min(1)).max(50) }).parse(req.body);
    for (const key of keys) {
      await pool.query(
        `INSERT INTO notification_reads (user_id, notification_key)
         VALUES ($1, $2)
         ON CONFLICT (user_id, notification_key) DO NOTHING`,
        [req.user!.id, key],
      );
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
