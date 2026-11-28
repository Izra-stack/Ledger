export const initialReportRange = { from: "2026-11-01", to: "2026-11-23" };

const entries = [
  {
    date: "2026-11-07",
    sales: 4000,
    assistance: 0,
    outstanding: 4200,
    expenses: 1600,
  },
  {
    date: "2026-11-14",
    sales: 4500,
    assistance: 2000,
    outstanding: 5000,
    expenses: 1800,
  },
  {
    date: "2026-11-21",
    sales: 4000,
    assistance: 1800,
    outstanding: 4800,
    expenses: 1700,
  },
  {
    date: "2026-11-23",
    sales: 3000,
    assistance: 5200,
    outstanding: 4200,
    expenses: 1300,
  },
];

export function reportForRange({ from, to }: typeof initialReportRange) {
  return entries
    .filter((entry) => entry.date >= from && entry.date <= to)
    .reduce(
      (total, entry) => ({
        sales: total.sales + entry.sales,
        assistance: total.assistance + entry.assistance,
        outstanding: total.outstanding + entry.outstanding,
        expenses: total.expenses + entry.expenses,
      }),
      { sales: 0, assistance: 0, outstanding: 0, expenses: 0 },
    );
}
