const entries = [
  ["Delivery fuel", 450],
  ["Packing sacks", 320],
  ["Truck repair", 850],
  ["Loading labor", 600],
  ["Warehouse rent", 2000],
  ["Scale calibration", 350],
  ["Irrigation repair", 780],
  ["Office supplies", 250],
  ["Delivery fee", 800],
] as const;

const expenses = entries.map(([description, amount], index) => ({
  description,
  amount,
  reference: String(32 - index).padStart(3, "0"),
  date: `2026-11-${23 - index}`,
}));

export type Expense = { reference: string; description: string; amount: number; date: string };
const storageKey = "agriledger-expenses";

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

function loadRecordedExpenses(): Expense[] {
  try {
    const records: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(records)
      ? records.filter(record => record && typeof record.reference === "string" && validExpense(record))
      : [];
  } catch {
    return [];
  }
}

export function loadExpenses() {
  return [...loadRecordedExpenses(), ...expenses].sort((a, b) => b.date.localeCompare(a.date));
}

export function recordExpense(fields: Omit<Expense, "reference">): Expense {
  if (!validExpense(fields)) throw new Error("Invalid expense details.");
  const recorded = loadRecordedExpenses();
  const latest = Math.max(32, ...recorded.map(expense => Number(expense.reference)));
  const expense = { ...fields, description: fields.description.trim(), reference: String(latest + 1).padStart(3, "0") };
  sessionStorage.setItem(storageKey, JSON.stringify([expense, ...recorded]));
  return expense;
}

