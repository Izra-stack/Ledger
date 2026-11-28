import type { SaleReceipt } from "./transactions";

export type InventoryProduct = {
  id?: string;
  unitPrice?: number;
  code: string;
  name: string;
  unit: string;
  onHand: number;
  threshold: number;
  expiry: string;
  movements?: { id?: string; date: string; change: number; kind?: string; reason?: string }[];
};

export const inventory: InventoryProduct[] = [
  {
    code: "PS-001",
    unitPrice: 1000,
    name: "Palay seed",
    unit: "bags",
    onHand: 8,
    threshold: 10,
    expiry: "12 Jan 2027",
    movements: [
      { date: "23 Nov 2026", change: -4 },
      { date: "22 Nov 2026", change: 12 },
    ],
  },
  {
    code: "FT-002",
    unitPrice: 650,
    name: "Fertilizer",
    unit: "bags",
    onHand: 14,
    threshold: 5,
    expiry: "18 Feb 2027",
  },
  {
    code: "PE-003",
    unitPrice: 450,
    name: "Pesticide",
    unit: "bottles",
    onHand: 3,
    threshold: 4,
    expiry: "20 Mar 2027",
  },
  {
    code: "CS-004",
    unitPrice: 900,
    name: "Corn seed",
    unit: "bags",
    onHand: 6,
    threshold: 8,
    expiry: "15 Apr 2027",
  },
  {
    code: "UF-005",
    unitPrice: 1250,
    name: "Urea fertilizer",
    unit: "bags",
    onHand: 9,
    threshold: 12,
    expiry: "10 May 2027",
  },
  {
    code: "TS-006",
    unitPrice: 180,
    name: "Tomato seed",
    unit: "packs",
    onHand: 11,
    threshold: 6,
    expiry: "08 Dec 2026",
  },
  {
    code: "CO-007",
    unitPrice: 450,
    name: "Compost",
    unit: "bags",
    onHand: 4,
    threshold: 6,
    expiry: "15 Jun 2027",
  },
  {
    code: "MB-008",
    unitPrice: 850,
    name: "Mung bean seed",
    unit: "bags",
    onHand: 5,
    threshold: 8,
    expiry: "12 Jul 2027",
  },
  {
    code: "LM-009",
    unitPrice: 250,
    name: "Lime",
    unit: "bags",
    onHand: 7,
    threshold: 10,
    expiry: "28 Aug 2027",
  },
];

export const thresholdKey = "agriledger.owner.preview.inventory-thresholds.v1";

export function loadThresholds(): Record<string, number> {
  try {
    const saved = JSON.parse(sessionStorage.getItem(thresholdKey) ?? "{}");
    return Object.fromEntries(
      loadInventory()
        .filter(
          (product) => Number.isSafeInteger(saved?.[productId(product)]) && saved[productId(product)] >= 0,
        )
        .map((product) => [productId(product), saved[productId(product)]]),
    );
  } catch {
    return {};
  }
}

const inventoryKey = "agriledger.preview.inventory.v1";

export const productId = (product: InventoryProduct) => product.id ?? product.code;

export function loadInventory(): InventoryProduct[] {
  try {
    const state = readInventoryState();
    const saved = Array.isArray(state) ? state : state?.products;
    if (Array.isArray(saved) && saved.length && saved.every(product =>
      product && typeof product.code === "string" && typeof product.name === "string" &&
      typeof product.unit === "string" && typeof product.expiry === "string" &&
      Number.isSafeInteger(product.onHand) && product.onHand >= 0 &&
      Number.isSafeInteger(product.threshold) && product.threshold >= 0
    )) return saved.map(product => ({
      ...product,
      unitPrice: product.unitPrice ?? inventory.find(sample => productId(sample) === productId(product))?.unitPrice,
    }));
  } catch { /* Use sample records if preview storage is unavailable. */ }
  return inventory;
}

export function saveInventory(products: InventoryProduct[]) {
  try { writeInventoryState(products, loadSaleReceipts()); }
  catch { /* The current view still receives the updated inventory. */ }
}

export function searchInventory(products: InventoryProduct[], query: string) {
  const term = query.trim().toLowerCase();
  return products.filter(product =>
    [product.name, product.code].some(value => value.toLowerCase().includes(term))
  );
}

export function displayInventoryDate(date: string) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(date));
}

function readInventoryState() {
  return JSON.parse(sessionStorage.getItem(inventoryKey) ?? "null");
}

export function loadSaleReceipts(): SaleReceipt[] {
  try {
    const state = readInventoryState();
    return Array.isArray(state?.receipts) ? state.receipts : [];
  } catch {
    return [];
  }
}

export function writeInventoryState(products: InventoryProduct[], receipts: SaleReceipt[]) {
  sessionStorage.setItem(inventoryKey, JSON.stringify({ products, receipts }));
}
