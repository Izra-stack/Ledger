import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { pool } from "./db/pool.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.routes.js";
import { farmersRouter } from "./routes/farmers.routes.js";
import { productsRouter } from "./routes/products.routes.js";
import { salesRouter } from "./routes/sales.routes.js";
import { paymentsRouter } from "./routes/payments.routes.js";
import { expensesRouter } from "./routes/expenses.routes.js";
import { cashAssistanceRouter } from "./routes/cashAssistance.routes.js";
import { deletionsRouter } from "./routes/deletions.routes.js";
import { staffRouter } from "./routes/staff.routes.js";
import { dashboardRouter } from "./routes/dashboard.routes.js";
import { importsRouter } from "./routes/imports.routes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((s) => s.trim()),
      credentials: true,
    }),
  );

  app.use(cookieParser(env.SESSION_SECRET));
  app.use(express.json({ limit: "1mb" }));
  app.use(pinoHttp({ logger }));

  app.get("/api/health", async (_req, res, next) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok", db: "connected" });
    } catch (err) {
      next(err);
    }
  });

  app.use("/api/auth", authRouter);
  app.use("/api/farmers", farmersRouter);
  app.use("/api/products", productsRouter);
  app.use("/api/transactions", salesRouter);
  app.use("/api/sales", salesRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/expenses", expensesRouter);
  app.use("/api/cash-assistance", cashAssistanceRouter);
  app.use("/api/deletion-requests", deletionsRouter);
  app.use("/api/staff", staffRouter);
  app.use("/api/imports", importsRouter);
  app.use("/api", dashboardRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  app.use(errorHandler);
  return app;
}
