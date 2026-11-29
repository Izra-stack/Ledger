import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { logger } from "../config/logger.js";
import { env } from "../config/env.js";

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed.",
      details: err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  const pgErr = err as { code?: string; message?: string };
  if (pgErr?.code === "23505") {
    res.status(409).json({ error: "A record with this unique value already exists." });
    return;
  }
  if (pgErr?.code === "23503") {
    res.status(400).json({ error: "Referenced record does not exist." });
    return;
  }
  if (pgErr?.code === "23514") {
    res.status(400).json({ error: "Input violates data constraints." });
    return;
  }

  logger.error({ err }, "Unhandled server error");
  res.status(500).json({
    error:
      env.NODE_ENV === "production"
        ? "Internal server error."
        : err instanceof Error
          ? err.message
          : "Internal server error.",
  });
}
