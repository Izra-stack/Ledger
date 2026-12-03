export type Assistance = {
  id: string;
  farmerId: string;
  cents: number;
  date: string;
  time?: string;
  principalOutstandingCents?: number;
  interestDueCents?: number;
  harvestCycles?: number;
  harvestHistory?: { cycle: number; principalCents: number; interestCents: number; date: string }[];
  paymentHistory?: { id: string; cents: number; interestPaidCents: number; principalPaidCents: number; date: string }[];
};

export function localRelease() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function assistanceDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(date));
}
