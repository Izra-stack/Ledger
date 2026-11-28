import { loadFarmers, type Farmer } from "./farmers";
import { loadInventory, loadSaleReceipts, productId, writeInventoryState } from "./inventory";

type SalePreview = {
  reference: number;
  farmerId: string;
  date: string;
  amount: number;
  paymentsReceived: number;
  items?: string;
};

const sales: SalePreview[] = [
  {
    reference: 1042,
    farmerId: "sample-2",
    date: "2026-11-23",
    amount: 2000,
    paymentsReceived: 750,
    items: "2 bags of palay seed",
  },
  {
    reference: 1041,
    farmerId: "sample-1",
    date: "2026-11-22",
    amount: 1600,
    paymentsReceived: 750,
  },
  {
    reference: 1040,
    farmerId: "sample-3",
    date: "2026-11-21",
    amount: 1250,
    paymentsReceived: 750,
  },
  {
    reference: 1039,
    farmerId: "sample-4",
    date: "2026-11-20",
    amount: 3150,
    paymentsReceived: 750,
  },
  {
    reference: 1038,
    farmerId: "sample-5",
    date: "2026-11-19",
    amount: 3950,
    paymentsReceived: 750,
  },
  {
    reference: 1037,
    farmerId: "sample-6",
    date: "2026-11-18",
    amount: 1750,
    paymentsReceived: 750,
  },
  {
    reference: 1036,
    farmerId: "sample-7",
    date: "2026-11-17",
    amount: 5250,
    paymentsReceived: 750,
  },
  {
    reference: 1035,
    farmerId: "sample-8",
    date: "2026-11-16",
    amount: 3250,
    paymentsReceived: 750,
  },
  {
    reference: 1034,
    farmerId: "sample-9",
    date: "2026-11-15",
    amount: 2750,
    paymentsReceived: 750,
  },
];


export type CartItem = { id: string; name: string; unit: string; quantity: number; price: number };
export type SaleReceipt = {
  reference: number; farmerId: string; farmer: string; date: string;
  total: number; paid: number; lines: CartItem[];
};

type Payment = { id: number; reference: number; date: string; cents: number };
const paymentStorageKey = "agriledger-follow-up-payments";
const samplePayment: Payment = { id: 228, reference: 1042, date: "2026-11-23", cents: 50000 };

export function loadRecordedPayments(): Payment[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(paymentStorageKey) ?? "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

export function loadPaymentHistory() {
  // The sample payment is already included in the initial sale balances.
  return [...loadRecordedPayments(), samplePayment];
}

export function recordPayment(reference: number, cents: number, expectedDue: number) {
  const sale = loadTransactions().find(item => item.reference === reference);
  if (!sale || Math.round(sale.balance * 100) !== expectedDue) {
    throw new Error("The balance changed. Close this dialog and review the sale again.");
  }
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > expectedDue) {
    throw new Error("Enter an amount greater than zero and no more than the balance.");
  }
  const payments = loadRecordedPayments();
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, "0")).join("-");
  const payment = { id: (payments[0]?.id ?? samplePayment.id) + 1, reference, date, cents };
  sessionStorage.setItem(paymentStorageKey, JSON.stringify([payment, ...payments]));
}

export function loadTransactions() {
  const payments = loadRecordedPayments();
  const farmers = new Map(loadFarmers().map(farmer => [farmer.id, farmer.name]));
  const receipts = loadSaleReceipts().map(receipt => ({
    reference: receipt.reference, farmerId: receipt.farmerId, date: receipt.date,
    amount: receipt.total / 100, paymentsReceived: receipt.paid / 100,
    items: receipt.lines.map(line => `${line.quantity} ${line.unit} of ${line.name}`).join(", "),
  }));
  return [...receipts, ...sales].map(sale => {
    const followUpCents = payments.reduce((total, payment) => payment.reference === sale.reference ? total + payment.cents : total, 0);
    const paidCents = Math.round(sale.paymentsReceived * 100) + followUpCents;
    return {
      ...sale,
      paymentsReceived: paidCents / 100,
      farmer: farmers.get(sale.farmerId) ?? "Unknown farmer",
      label: `Sale #${sale.reference}`,
      balance: (Math.round(sale.amount * 100) - paidCents) / 100,
    };
  });
}

export function completeSale(farmer: Farmer, lines: CartItem[], paid: number): SaleReceipt {
  const products = loadInventory();
  const receipts = loadSaleReceipts();
  const cart = new Map(lines.map(line => [line.id, line]));
  const total = lines.reduce((sum, line) => sum + line.quantity * line.price, 0);
  if (!lines.length || cart.size !== lines.length || !Number.isSafeInteger(total) || total < 0 ||
      !Number.isSafeInteger(paid) || paid < 0 || paid > total) throw new Error("Check the items and payment amount.");
  for (const line of lines) {
    const product = products.find(item => productId(item) === line.id);
    if (!product || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > product.onHand ||
        product.unitPrice === undefined || Math.round(product.unitPrice * 100) !== line.price || line.price < 0)
      throw new Error("Stock or pricing changed. Reopen POS / Sales and review your cart.");
  }
  const reference = Math.max(...sales.map(sale => sale.reference), ...receipts.map(receipt => receipt.reference)) + 1;
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(value => String(value).padStart(2, "0")).join("-");
  const movementDate = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(now);
  const receipt = { reference, farmerId: farmer.id, farmer: farmer.name, date, total, paid, lines };
  const updated = products.map(product => {
    const item = cart.get(productId(product));
    if (!item) return product;
    return { ...product, onHand: product.onHand - item.quantity, movements: [{
      id: crypto.randomUUID(), date: movementDate, change: -item.quantity,
      kind: "Stock out", reason: `Sale #${reference}`,
    }, ...(product.movements ?? [])] };
  });
  writeInventoryState(updated, [receipt, ...receipts]);
  return receipt;
}
