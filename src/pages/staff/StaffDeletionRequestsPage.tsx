import { useRef, useState } from "react";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import StatusFilter from "../../components/ui/StatusFilter";
import SearchField from "../../components/ui/SearchField";
import { SalesDialog, Summary } from "../../components/ui/SalesDialog";
import {
  loadDecisions,
  loadRequests,
  submitDeletionRequest,
} from "../../data/deletionRequests";
import { loadExpenses } from "../../data/expenses";
import { pesos } from "../../data/ownerDashboard";
import { loadPaymentHistory, loadTransactions } from "../../data/transactions";
import "../../styles/OwnerTransactions.css";
import "../../styles/OwnerDeletionApprovals.css";
import "../../styles/StaffDeletionRequests.css";

const statusOptions = [
  "All status",
  "Pending",
  "Rejected",
  "Approved",
] as const;

const recordTypes = ["POS sale", "Payment", "Business expense"] as const;
type RecordType = (typeof recordTypes)[number];

function loadChoices() {
  const sales = loadTransactions();
  return {
    "POS sale": sales.map((sale) => ({
      label: sale.label,
      detail: `${sale.farmer} · ${pesos(sale.amount)}`,
    })),
    Payment: loadPaymentHistory().map((payment) => ({
      label: `Payment #${payment.id}`,
      detail: `Sale #${payment.reference} · ${pesos(payment.cents / 100)}`,
    })),
    "Business expense": loadExpenses().map((expense) => ({
      label: `Expense #${expense.reference}`,
      detail: `${expense.description} · ${pesos(expense.amount)}`,
    })),
  };
}

function RequestFlow({
  close,
  saved,
}: {
  close: () => void;
  saved: (record: string) => void;
}) {
  const [choices] = useState(loadChoices);
  const [requests] = useState(
    () => new Map(loadRequests().map(([record, , status]) => [record, status])),
  );
  const [type, setType] = useState<RecordType>("POS sale");
  const [record, setRecord] = useState("");
  const [candidate, setCandidate] = useState("");
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState<"entry" | "pick" | "review">("entry");
  const [error, setError] = useState("");
  const selected = choices[type].find((item) => item.label === record);
  const label = selected
    ? `${selected.label} · ${selected.detail}`
    : "Choose a record";
  const term = query.trim().toLowerCase();
  const matches = choices[type].filter((item) =>
    `${item.label} ${item.detail}`.toLowerCase().includes(term),
  );
  const canSelect = matches.some(
    (item) => item.label === candidate && !requests.has(item.label),
  );
  const pickerTitle =
    type === "POS sale"
      ? "Select a POS sale"
      : type === "Payment"
        ? "Select a payment"
        : "Select a business expense";

  return (
    <SalesDialog
      title={
        stage === "pick"
          ? pickerTitle
          : stage === "review"
            ? "Submit this deletion request?"
            : "Request record deletion"
      }
      subtitle={
        stage === "pick"
          ? type === "POS sale"
            ? "Search by sale number or farmer name."
            : "Search by record or description."
          : stage === "review"
            ? label
            : "The Owner reviews the request before removal."
      }
      onClose={close}
    >
      {stage === "pick" ? (
        <>
          <SearchField
            className="transaction-search"
            placeholder="Search records"
            value={query}
            onChange={setQuery}
          />
          <div
            className="request-choices"
            role="group"
            aria-label="Matching records"
          >
            {matches.map((item) => (
              <button
                type="button"
                key={item.label}
                disabled={requests.has(item.label)}
                aria-pressed={candidate === item.label}
                onClick={() => setCandidate(item.label)}
              >
                <span>{item.label}</span>
                <strong>
                  {item.detail}
                  {requests.has(item.label) && " · Request exists"}
                </strong>
              </button>
            ))}
          </div>
          {!matches.length && (
            <p role="status">No records match your search.</p>
          )}
          <footer>
            <button type="button" onClick={() => setStage("entry")}>
              Back
            </button>
            <button
              type="button"
              className="pos-primary"
              disabled={!canSelect}
              onClick={() => {
                setRecord(candidate);
                setStage("entry");
              }}
            >
              {type === "POS sale" ? "Select sale" : "Select record"}
            </button>
          </footer>
        </>
      ) : stage === "review" ? (
        <>
          <Summary
            rows={[
              ["Reason", reason.trim()],
              ["Record status", "Active until the Owner approves the request"],
            ]}
          />
          {error && <p role="alert">{error}</p>}
          <footer>
            <button
              type="button"
              onClick={() => {
                setError("");
                setStage("entry");
              }}
            >
              Back
            </button>
            <button
              type="button"
              className="pos-primary"
              onClick={() => {
                try {
                  submitDeletionRequest(record, reason);
                } catch (failure) {
                  setError(
                    failure instanceof Error
                      ? failure.message
                      : "Could not submit the request.",
                  );
                  return;
                }
                saved(record);
              }}
            >
              Submit request
            </button>
          </footer>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (selected && reason.trim()) setStage("review");
          }}
        >
          <label>
            Record type
            <select
              value={type}
              onChange={(event) => {
                setType(event.target.value as RecordType);
                setRecord("");
              }}
            >
              {recordTypes.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <Summary rows={[["Record", label]]} />
          <label>
            Reason for deletion
            <input
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <footer>
            <button
              type="button"
              onClick={() => {
                setCandidate(record);
                setQuery("");
                setStage("pick");
              }}
            >
              Select record
            </button>
            <button
              type="submit"
              className="pos-primary"
              disabled={!selected || !reason.trim()}
            >
              Review request
            </button>
          </footer>
        </form>
      )}
    </SalesDialog>
  );
}

export default function StaffDeletionRequestsPage() {
  const [requests, setRequests] = useState(loadRequests);
  const [decisions] = useState(loadDecisions);
  const [query, setQuery] = useState("");
  const [filter, setFilter] =
    useState<(typeof statusOptions)[number]>("All status");
  const [selection, setSelection] = useState("");
  const [open, setOpen] = useState(false);
  const details = useRef<HTMLElement>(null);
  const term = query.trim().toLowerCase();
  const records = requests
    .map(([record, , initial, reason]) => ({
      record,
      reason,
      status: decisions[record]?.status ?? initial,
      decision: decisions[record],
    }))
    .filter(
      (item) =>
        (filter === "All status" || item.status === filter) &&
        [item.record, item.status].some((value) =>
          value.toLowerCase().includes(term),
        ),
    );
  const selected =
    records.find((item) => item.record === selection) ?? records[0];

  function select(record: string) {
    setSelection(record);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar role="staff" activePage="deletion-requests" />
      <main className="owner-main staff-deletion">
        <header className="owner-heading">
          <h1>Deletion Requests</h1>
          <button
            type="button"
            className="owner-action-button"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            New request
          </button>
        </header>
        <div className="transaction-columns">
          <section
            className="transaction-ledger"
            aria-labelledby="staff-request-records"
          >
            <h2 id="staff-request-records">Requests</h2>
            <div className="status-filter-toolbar">
              <SearchField
                className="transaction-search"
                placeholder="Search by record or status"
                value={query}
                onChange={setQuery}
              />
              <StatusFilter
                value={filter}
                options={statusOptions}
                change={setFilter}
                label="Filter deletion requests by status"
              />
            </div>
            <table className="transaction-table deletion-table">
              <thead>
                <tr>
                  <th scope="col">Record</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((item) => (
                  <tr key={item.record} onClick={() => select(item.record)}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-controls="staff-request-details"
                        aria-pressed={item === selected}
                        onClick={(event) => {
                          event.stopPropagation();
                          select(item.record);
                        }}
                      >
                        {item.record}
                      </button>
                    </th>
                    <td>{item.reason}</td>
                    <td>
                      <span data-request-status={item.status}>
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!records.length && (
              <p className="transaction-empty" role="status">
                No requests match the current filters.
              </p>
            )}
          </section>
          <aside
            className="transaction-details deletion-details"
            id="staff-request-details"
            ref={details}
            tabIndex={-1}
            aria-labelledby="staff-request-title"
          >
            <h2 id="staff-request-title">Request details</h2>
            {selected ? (
              <dl className="transaction-breakdown">
                <div>
                  <dt>Record</dt>
                  <dd>{selected.record}</dd>
                </div>
                <div>
                  <dt>Reason</dt>
                  <dd>{selected.reason}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{selected.status}</dd>
                </div>
                {selected.decision?.status === "Rejected" && (
                  <div>
                    <dt>Rejection reason</dt>
                    <dd>{selected.decision.reason}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="transaction-empty">No request selected.</p>
            )}
          </aside>
        </div>
        {open && (
          <RequestFlow
            close={() => setOpen(false)}
            saved={(record) => {
              setRequests(loadRequests());
              setQuery("");
              setFilter("All status");
              setSelection(record);
              setOpen(false);
            }}
          />
        )}
      </main>
    </div>
  );
}
