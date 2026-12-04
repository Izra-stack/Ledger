import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("../config/env.js", () => ({
  env: { NODE_ENV: "test" },
}));

vi.mock("../config/logger.js", () => ({
  logger: { error: vi.fn() },
}));

import { AppError, errorHandler } from "./errorHandler.js";

function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe("errorHandler", () => {
  it("maps Multer LIMIT_FILE_SIZE to 413 Payload Too Large", () => {
    const err = Object.assign(new Error("File too large"), {
      name: "MulterError",
      code: "LIMIT_FILE_SIZE",
    });
    const res = createMockRes();
    errorHandler(err, {} as never, res as never, vi.fn());
    expect(res.statusCode).toBe(413);
    expect(res.body).toMatchObject({
      success: false,
      message: "The uploaded file is too large.",
    });
  });

  it("maps AppError and normalizes error codes", () => {
    const err = new AppError(403, "Forbidden action.", "OWNER IDENTITY MISMATCH");
    const res = createMockRes();
    errorHandler(err, {} as never, res as never, vi.fn());
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({
      success: false,
      message: "Forbidden action.",
      code: "OWNER_IDENTITY_MISMATCH",
    });
  });

  it("maps ZodError to 422 with field errors", () => {
    const parsed = z.object({ name: z.string().min(1) }).safeParse({ name: "" });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const res = createMockRes();
    errorHandler(parsed.error, {} as never, res as never, vi.fn());
    expect(res.statusCode).toBe(422);
    expect(res.body).toMatchObject({
      success: false,
      code: "VALIDATION_ERROR",
      errors: { name: expect.any(String) },
    });
  });

  it("maps PostgreSQL unique, FK, and check constraint errors", () => {
    for (const [pgCode, status] of [
      ["23505", 409],
      ["23503", 400],
      ["23514", 422],
    ] as const) {
      const res = createMockRes();
      errorHandler({ code: pgCode }, {} as never, res as never, vi.fn());
      expect(res.statusCode).toBe(status);
      expect(res.body).toMatchObject({ success: false });
    }
  });
});
