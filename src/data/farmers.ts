export type Farmer = {
  id: string;
  name: string;
  contact: string;
  address: string;
  outstanding: number;
  history: { label: string; date: string; amount: number }[];
};

export type Registration = Pick<Farmer, "name" | "contact" | "address">;
