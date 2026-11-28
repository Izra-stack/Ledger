export type Farmer = {
  id: string;
  name: string;
  contact: string;
  address: string;
  outstanding: number;
  history: { label: string; date: string; amount: number }[];
};

const directory: [string, string, number][] = [
  ["Sidray Ochavillo", "09633436301", 850],
  ["Anthony Ong", "09111111111", 1250],
  ["Mojo", "09112220789", 500],
  ["Rex Orange", "09XX XXX 0004", 2400],
  ["Niki Niki", "09XX XXX 0005", 3200],
  ["Luke Chiang", "09XX XXX 0006", 1000],
  ["Rini Rini", "09XX XXX 0007", 4500],
  ["Jeff Bernat", "09XX XXX 0008", 2500],
  ["Bruno Major", "09XX XXX 0009", 2000],
];

export const sampleFarmers: Farmer[] = directory.map(
  ([name, contact, outstanding], index) => ({
    id: `sample-${index + 1}`,
    name,
    contact,
    outstanding,
    address: index === 0 ? "Maco, Davao de Oro" : "",
    history:
      index === 0
        ? [
            { label: "Sale #1041", date: "22 Nov", amount: 1600 },
            { label: "Payment #227", date: "23 Nov", amount: -750 },
          ]
        : [],
  }),
);

export type Registration = Pick<Farmer, "name" | "contact" | "address">;
export type RegisteredFarmer = Registration & { id: string };
export const registrationKey = "agriledger.owner.preview.registered-farmers.v1";

export function loadRegistrations(): RegisteredFarmer[] {
  try {
    const records: unknown = JSON.parse(
      sessionStorage.getItem(registrationKey) ?? "[]",
    );
    if (!Array.isArray(records)) return [];
    return records.filter(
      (row) =>
        row &&
        ["id", "name", "contact", "address"].every(
          (key) => typeof row[key] === "string",
        ),
    );
  } catch {
    return [];
  }
}

export function loadFarmers(): Farmer[] {
  const registered = loadRegistrations();
  const samples = new Set(sampleFarmers.map(farmer => farmer.id));
  const saved = new Map(registered.map(farmer => [farmer.id, farmer]));
  return [
    ...registered.filter(farmer => !samples.has(farmer.id)).map(farmer => ({ ...farmer, outstanding: 0, history: [] })),
    ...sampleFarmers.map(farmer => ({ ...farmer, ...saved.get(farmer.id) })),
  ];
}

export function saveRegistration(fields: Registration) {
  const record = { id: crypto.randomUUID(), ...fields };
  sessionStorage.setItem(registrationKey, JSON.stringify([record, ...loadRegistrations()]));
  return record;
}
