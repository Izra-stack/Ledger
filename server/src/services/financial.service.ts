export function addCents(totalCents: number, amountCents: number): number | null {
  if (
    !Number.isSafeInteger(totalCents) ||
    totalCents < 0 ||
    !Number.isSafeInteger(amountCents) ||
    amountCents < 0
  ) {
    return null;
  }

  const next = totalCents + amountCents;
  return Number.isSafeInteger(next) ? next : null;
}

export function outstandingCents(totalCents: number, paidCents: number): number | null {
  if (
    !Number.isSafeInteger(totalCents) ||
    totalCents < 0 ||
    !Number.isSafeInteger(paidCents) ||
    paidCents < 0 ||
    paidCents > totalCents
  ) {
    return null;
  }
  return totalCents - paidCents;
}
