type Request = [record: string, requester: string, status: "Pending" | "Approved" | "Rejected", reason: string];
const requests: Request[] = [
  ["Sale #1042", "Mojo", "Pending", "Duplicate entry"],
  ["Expense #032", "Sidray Ochavillo", "Pending", "Incorrect amount"],
  ["Sale #1038", "Rex Orange", "Approved", "Wrong farmer"],
  ["Sale #1036", "Niki Niki", "Rejected", "Incorrect quantity"],
  ["Payment #218", "Luke Chiang", "Approved", "Duplicate entry"],
  ["Expense #029", "Rini Rini", "Rejected", "Wrong date"],
  ["Sale #1032", "Jeff Bernat", "Approved", "Wrong product"],
  ["Payment #213", "Bruno Major", "Approved", "Duplicate entry"],
  ["Sale #1030", "Anthony Ong", "Rejected", "Incorrect amount"],
];


export type Decision = { status: "Approved" } | { status: "Rejected"; reason: string };
export const storageKey = "agriledger.owner.preview.deletion-decisions.v1";

export function loadDecisions(): Partial<Record<string, Decision>> {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "{}");
    return Object.fromEntries(
      loadRequests().flatMap(([record, , status]) => {
        const decision = saved?.[record];
        if (status !== "Pending") return [];
        if (decision?.status === "Approved") return [[record, decision]];
        if (
          decision?.status === "Rejected" &&
          typeof decision.reason === "string" &&
          decision.reason.trim()
        )
          return [[record, decision]];
        return [];
      }),
    );
  } catch {
    return {};
  }
}

const requestKey = "agriledger.staff.preview.deletion-requests.v1";

function loadSubmitted(): Request[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(requestKey) ?? "[]");
    return Array.isArray(stored) ? stored.filter(row =>
      Array.isArray(row) && row.length === 4 && row[2] === "Pending" &&
      row.every(value => typeof value === "string" && Boolean(value.trim()))
    ) : [];
  } catch {
    return [];
  }
}

export function loadRequests(): Request[] {
  return [...loadSubmitted(), ...requests];
}

export function submitDeletionRequest(record: string, reason: string) {
  if (!record.trim() || !reason.trim()) throw new Error("Select a record and enter a reason.");
  if (loadRequests().some(([existing]) => existing === record)) {
    throw new Error("A deletion request already exists for this record.");
  }
  const next: Request = [record, "Staff", "Pending", reason.trim()];
  sessionStorage.setItem(requestKey, JSON.stringify([next, ...loadSubmitted()]));
}
