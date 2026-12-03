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

export const productId = (product: InventoryProduct) => product.id ?? product.code;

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
