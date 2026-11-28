export const weeklyCollections = [4000, 6500, 5800, 8200];
export const totalCollected = weeklyCollections.reduce(
  (total, amount) => total + amount,
  0,
);

export const summary = [
  { name: "Collections", amount: totalCollected },
  { name: "Outstanding balances", amount: 18200 },
  { name: "Expenses", amount: 6400 },
];

export const reviewItems = [
  {
    id: "deletion-requests",
    title: "Deletion requests",
    status: "2 pending",
    entries: [
      "Farmer record deletion awaiting approval",
      "Transaction deletion awaiting approval",
    ],
  },
  {
    id: "stock-alerts",
    title: "Stock alerts",
    status: "3 products",
    entries: [
      "Rice seed is below its reorder level",
      "Urea fertilizer is below its reorder level",
      "Corn seed is below its reorder level",
    ],
  },
];

export const notifications = [
  {
    id: "sample-deletions-1",
    title: "Deletion requests",
    detail: "2 requests are waiting for your approval.",
  },
  {
    id: "sample-stock-1",
    title: "Stock alerts",
    detail: "3 products need a stock review.",
  },
];

const pesoFormat = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

export function pesos(amount: number) {
  return pesoFormat.format(amount);
}
