import { describe, expect, it } from "vitest";
import { addCents, outstandingCents } from "./financial.service.js";

describe("financial amount helpers", () => {
  it("keeps full and partial payment balances exact in cents", () => {
    expect(outstandingCents(1_000_000, 1_000_000)).toBe(0);
    expect(outstandingCents(1_000_000, 300_000)).toBe(700_000);
    expect(outstandingCents(1_000_000, 0)).toBe(1_000_000);
  });

  it("rejects totals that JavaScript cannot represent safely", () => {
    expect(addCents(Number.MAX_SAFE_INTEGER, 1)).toBeNull();
    expect(outstandingCents(Number.MAX_SAFE_INTEGER + 1, 0)).toBeNull();
  });

  it("rejects a payment larger than the transaction total", () => {
    expect(outstandingCents(10_000, 10_001)).toBeNull();
  });
});
