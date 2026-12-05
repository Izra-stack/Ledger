/** Unwraps nested `.default` CJS/ESM interop wrappers until the callable export is reached. */
export function unwrapDefault<T>(mod: unknown): T {
  let cur = mod;
  while (cur && typeof cur !== "function" && typeof cur === "object" && "default" in cur) {
    cur = (cur as { default: unknown }).default;
  }
  return cur as T;
}
