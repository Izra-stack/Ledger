export const importTypes = ["Farmer records", "Product records", "Transaction records"] as const;
export type ImportType = typeof importTypes[number];

export const importFields = {
  "Farmer records": "Name, Contact, Address",
  "Product records": "Name, Code, Unit, On hand, Threshold, Unit price, Expiry (optional, YYYY-MM-DD)",
  "Transaction records": "Farmer, Total, Paid, Date (optional, YYYY-MM-DD)",
} as const;
