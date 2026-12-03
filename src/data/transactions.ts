export type CartItem = { id: string; name: string; unit: string; quantity: number; price: number };

export type SaleReceipt = {
  reference: number;
  farmerId: string;
  farmer: string;
  date: string;
  total: number;
  paid: number;
  lines: CartItem[];
};
