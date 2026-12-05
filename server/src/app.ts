import express, { type RequestHandler } from "express";
import cors from "cors";
import * as helmetNs from "helmet";
import type { HelmetOptions } from "helmet";
import { pinoHttp } from "pino-http";
import * as rateLimitNs from "express-rate-limit";
import type { Options as RateLimitOptions } from "express-rate-limit";
import { unwrapDefault } from "./config/interop.js";

const helmet = unwrapDefault<(options?: Readonly<HelmetOptions>) => RequestHandler>(helmetNs);
const rateLimit = unwrapDefault<(options?: Partial<RateLimitOptions>) => RequestHandler>(rateLimitNs);
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { pool } from "./db/pool.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { apiResponseEnvelope } from "./middleware/apiResponse.js";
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

  app.set("trust proxy", env.TRUST_PROXY_HOPS ?? 0);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
    }),
  );

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((s) => s.trim()),
    }),
  );

  app.use("/api", apiResponseEnvelope);
  app.use(express.json({ limit: "1mb" }));
  app.use(pinoHttp({ logger }));
  app.use("/api", rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Too many requests. Try again shortly.", code: "RATE_LIMITED" },
  }));

  app.use("/api/auth", rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Too many authentication checks. Try again shortly.", code: "RATE_LIMITED" },
  }));

  app.use(["/api/sales", "/api/payments", "/api/cash-assistance"], rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Too many financial updates. Try again shortly.", code: "RATE_LIMITED" },
  }));

  app.use("/api/imports", rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Too many import attempts. Try again shortly.", code: "RATE_LIMITED" },
  }));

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

export default createApp();
