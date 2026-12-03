import { firebaseAuth } from "../lib/firebase";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "staff";
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string,
    public readonly errors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const trackPageLoad = method === "GET" ||
    (method === "POST" && (
      path === "/api/sales" ||
      path === "/api/payments" ||
      /^\/api\/cash-assistance\/[^/]+\/(harvest|payments)$/.test(path)
    ));
  if (trackPageLoad) {
    window.dispatchEvent(new CustomEvent("agriledger:data-loading", { detail: 1 }));
  }
  try {
  const isFormData = options.body instanceof FormData;
  const headers = new Headers(options.headers);
  if (!isFormData && !headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }

  let token: string | undefined;
  try {
    token = await firebaseAuth?.currentUser?.getIdToken();
  } catch {
    throw new ApiError(401, "Your sign-in session could not be refreshed. Sign in again.", "AUTHENTICATION_ERROR");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const apiOrigin = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
  let response: Response;
  try {
    response = await fetch(`${apiOrigin}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, "Unable to reach the server. Check your connection and try again.", "NETWORK_ERROR");
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success === false) {
    const fieldErrors = data && typeof data.errors === "object" && data.errors
      ? Object.fromEntries(
          Object.entries(data.errors).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
        )
      : undefined;
    const message = (data && typeof data.message === "string" && data.message) ||
      `Request failed (${response.status}). Please try again.`;
    const detail = fieldErrors
      ? Object.entries(fieldErrors).map(([field, error]) => `${field}: ${error}`).join(" ")
      : "";
    throw new ApiError(
      response.status,
      detail ? `${message} ${detail}` : message,
      (data && typeof data.code === "string" && data.code) || "HTTP_ERROR",
      fieldErrors,
    );
  }
  if (!data || data.success !== true || !("data" in data)) {
    throw new ApiError(response.status, "The server returned an unexpected response.", "INVALID_RESPONSE");
  }
  return data.data as T;
  } finally {
    if (trackPageLoad) {
      window.dispatchEvent(new CustomEvent("agriledger:data-loading", { detail: -1 }));
    }
  }
}
