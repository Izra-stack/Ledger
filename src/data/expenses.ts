export type Expense = { reference: string; description: string; amount: number; date: string };

export function expenseDate(date: string, short = false) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: short ? undefined : "numeric", timeZone: "UTC",
  }).format(new Date(date));
}

export function validExpense(expense: Omit<Expense, "reference">) {
  const { description, amount, date } = expense;
  const parsed = new Date(date);
  const cents = Math.round(amount * 100);
  return typeof description === "string" && Boolean(description.trim()) &&
    Number.isSafeInteger(cents) && cents > 0 && cents / 100 === amount &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === date;
}
