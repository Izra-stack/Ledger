import type { NextFunction, Request, Response } from "express";

type ApiEnvelope =
  | { success: true; data: unknown }
  | { success: false; message: string; code: string; errors?: Record<string, string> };

function codeForStatus(status: number): string {
  switch (status) {
    case 400: return "BAD_REQUEST";
    case 401: return "UNAUTHORIZED";
    case 403: return "FORBIDDEN";
    case 404: return "NOT_FOUND";
    case 409: return "CONFLICT";
    case 413: return "PAYLOAD_TOO_LARGE";
    case 422: return "VALIDATION_ERROR";
    case 429: return "RATE_LIMITED";
    default: return status >= 500 ? "INTERNAL_SERVER_ERROR" : `HTTP_${status}`;
  }
}

export function apiResponseEnvelope(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  
  const sendJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (
      body &&
      typeof body === "object" &&
      "success" in body &&
      typeof body.success === "boolean"
    ) {
      return sendJson(body);
    }

    if (body && typeof body === "object" && "error" in body) {
      const errorBody = body as { error?: unknown; code?: unknown };
      const failure: ApiEnvelope = {
        success: false,
        message: typeof errorBody.error === "string" ? errorBody.error : "Request failed.",
        code: typeof errorBody.code === "string" ? errorBody.code : codeForStatus(res.statusCode),
      };
      return sendJson(failure);
    }

    return sendJson({ success: true, data: body } satisfies ApiEnvelope);
  }) as Response["json"];
  next();
}
