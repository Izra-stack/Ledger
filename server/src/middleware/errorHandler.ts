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

function codeForStatus(status: number): string {
  switch (status) {
    case 400: return "BAD_REQUEST";
    case 401: return "UNAUTHORIZED";
    case 403: return "FORBIDDEN";
    case 404: return "NOT_FOUND";
    case 409: return "CONFLICT";
    case 413: return "PAYLOAD_TOO_LARGE";
    case 422: return "VALIDATION_ERROR";
    default: return status >= 500 ? "INTERNAL_SERVER_ERROR" : `HTTP_${status}`;
  }
}

function validationErrors(err: ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of err.issues) {
    const field = issue.path.length ? issue.path.join(".") : "_form";
    errors[field] = errors[field]
      ? `${errors[field]} ${issue.message}`
      : issue.message;
  }
  return errors;
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  void _next;
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code?.replace(/[^A-Za-z0-9]+/g, "_").toUpperCase() ?? codeForStatus(err.statusCode),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(422).json({
      success: false,
      message: "Validation failed.",
      code: "VALIDATION_ERROR",
      errors: validationErrors(err),
    });
    return;
  }

  const knownErr = err as { code?: string; message?: string; status?: number; type?: string; name?: string };
  if (knownErr?.code === "23505") {
    res.status(409).json({ success: false, message: "A record with this unique value already exists.", code: "CONFLICT" });
    return;
  }
  if (knownErr?.code === "23503") {
    res.status(400).json({ success: false, message: "A referenced record does not exist.", code: "INVALID_REFERENCE" });
    return;
  }
  if (knownErr?.code === "23514") {
    res.status(422).json({ success: false, message: "Input violates a data constraint.", code: "CONSTRAINT_VIOLATION" });
    return;
  }
  if (knownErr?.name === "MulterError") {
    const tooLarge = knownErr.code === "LIMIT_FILE_SIZE";
    res.status(tooLarge ? 413 : 400).json({
      success: false,
      message: tooLarge ? "The uploaded file is too large." : "The uploaded file could not be processed.",
      code: tooLarge ? "PAYLOAD_TOO_LARGE" : "INVALID_UPLOAD",
    });
    return;
  }
  if (knownErr?.type === "entity.parse.failed") {
    res.status(400).json({ success: false, message: "Request body contains invalid JSON.", code: "INVALID_JSON" });
    return;
  }

  logger.error({ err }, "Unhandled server error");
  res.status(500).json({
    success: false,
    message:
      env.NODE_ENV === "production"
        ? "Internal server error."
        : err instanceof Error
          ? err.message
          : "Internal server error.",
      code: "INTERNAL_SERVER_ERROR",
  });
}
