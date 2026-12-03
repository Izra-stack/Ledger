import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import DateFilter from "../../components/ui/DateFilter";
import { SalesDialog, Summary } from "../../components/ui/SalesDialog";
import type { Farmer } from "../../data/farmers";
import {
  assistanceDate,
  localRelease,
  type Assistance,
} from "../../data/cashAssistance";
import "../../styles/OwnerTransactions.css";
import "../../styles/StaffCashAssistance.css";

type AssistanceRow = Assistance & { farmerName: string; pending?: boolean };
type LoanAction = "harvest" | "payment";

const money = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const formatAmount = (cents: number) => money.format(cents / 100);
const formatTime = (time: string) =>
  new Intl.DateTimeFormat("en-PH", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(`2000-01-01T${time.slice(0, 5)}:00Z`));

function RecordAssistance({
  farmers,
  close,
  saving,
  saved,
  failed,
}: {
  farmers: Farmer[];
  close: () => void;
  saving: (record: AssistanceRow) => void;
  saved: (record: AssistanceRow, pendingId: string) => void;
  failed: (pendingId: string, message: string) => void;
}) {
  const [farmerId, setFarmerId] = useState("");
  const [amount, setAmount] = useState("");
  const [release, setRelease] = useState(localRelease);
  const [review, setReview] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const farmer = farmers.find((item) => item.id === farmerId);
  const cents = Math.round(Number(amount) * 100);
  const [date, time] = release.split("T");

  async function confirm() {
    if (!farmer || isSaving) return;
    setIsSaving(true);
    const pendingId = `pending-${crypto.randomUUID()}`;
    saving({
      id: pendingId,
      farmerId,
      cents,
      date,
      time: time.slice(0, 5),
      farmerName: farmer.name,
      pending: true,
    });
    try {
      const res = await apiFetch<{ record: AssistanceRow }>(
        "/api/cash-assistance",
        {
          method: "POST",
          body: JSON.stringify({
            farmerId,
            cents,
            date,
            time: time.slice(0, 5),
          }),
        },
      );
      saved(res.record, pendingId);
    } catch (err) {
      failed(
        pendingId,
        err instanceof Error
          ? err.message
          : "Could not save assistance. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SalesDialog
      title={
        review
          ? `Record ${formatAmount(cents)} in cash assistance?`
          : "Record cash assistance"
      }
      subtitle={
        review
          ? "Confirm the loan release. A 5% interest charge applies at each recorded harvest."
          : "Select a registered farmer for repayable cash assistance."
      }
      onClose={close}
    >
      {review ? (
        <>
          <Summary
            rows={[
              ["Farmer", farmer?.name ?? ""],
              ["Release amount", formatAmount(cents)],
              ["Release date", assistanceDate(date)],
              ["Release time", formatTime(time)],
            ]}
          />
          <footer>
            <button type="button" onClick={() => setReview(false)}>
              Back
            </button>
            <button
              type="button"
              className="pos-primary"
              disabled={isSaving}
              aria-busy={isSaving}
              onClick={() => void confirm()}
            >
              {isSaving ? "Saving…" : "Confirm assistance"}
            </button>
          </footer>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (
              farmer &&
              Number.isSafeInteger(cents) &&
              cents > 0 &&
              date &&
              time
            )
              setReview(true);
          }}
        >
          <label>
            Farmer
            <select
              required
              value={farmerId}
              onChange={(event) => setFarmerId(event.target.value)}
            >
              <option value="">Choose a farmer</option>
              {farmers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.contact}
                </option>
              ))}
            </select>
          </label>
          <label>
            Amount
            <input
              type="number"
              min="0.01"
              step="0.01"
              max={Number.MAX_SAFE_INTEGER / 100}
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label>
            Release date and time
            <input
              type="datetime-local"
              required
              value={release}
              onChange={(event) => setRelease(event.target.value)}
            />
          </label>
          <footer>
            <button className="pos-primary" type="submit">
              Review assistance
            </button>
          </footer>
        </form>
      )}
    </SalesDialog>
  );
}

function CashLoanDialog({
  record,
  action,
  close,
  save,
}: {
  record: AssistanceRow;
  action: LoanAction;
  close: () => void;
  save: (action: LoanAction, amountCents?: number) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const principal = record.principalOutstandingCents ?? record.cents;
  const interest = record.interestDueCents ?? 0;
  const due = principal + interest;
  const interestThisHarvest = Math.round(principal * 0.05);
  const paymentCents = Math.round(Number(amount) * 100);
  const paymentValid = Number.isSafeInteger(paymentCents) && paymentCents > 0 && paymentCents <= due;
  const interestPaid = Math.min(paymentCents, interest);
  const principalPaid = paymentCents - interestPaid;

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await save(action, action === "payment" ? paymentCents : undefined);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the loan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SalesDialog
      title={action === "harvest" ? "Record harvest period?" : "Record farmer payment?"}
      subtitle={action === "harvest"
        ? `Apply 5% interest to ${record.farmerName}’s unpaid principal.`
        : `Record a repayment for ${record.farmerName}’s cash assistance.`}
      onClose={() => { if (!busy) close(); }}
    >
      {action === "harvest" ? (
        <>
          <Summary rows={[
            ["Harvest cycle", String((record.harvestCycles ?? 0) + 1)],
            ["Unpaid principal", formatAmount(principal)],
            ["Interest rate", "5% per harvest"],
            ["Interest added", formatAmount(interestThisHarvest)],
            ["New amount due", formatAmount(due + interestThisHarvest)],
          ]} />
          <p>Interest is calculated on unpaid principal, not on previous interest.</p>
          {error && <p role="alert">{error}</p>}
          <footer>
            <button type="button" disabled={busy} onClick={close}>Cancel</button>
            <button className="pos-primary" type="button" disabled={busy} onClick={() => void confirm()}>
              {busy ? "Saving…" : "Apply harvest interest"}
            </button>
          </footer>
        </>
      ) : review ? (
        <>
          <Summary rows={[
            ["Amount due before payment", formatAmount(due)],
            ["Payment", formatAmount(paymentCents)],
            ["Applied to interest", formatAmount(interestPaid)],
            ["Applied to principal", formatAmount(principalPaid)],
            ["Remaining balance", formatAmount(due - paymentCents)],
          ]} />
          {error && <p role="alert">{error}</p>}
          <footer>
            <button type="button" disabled={busy} onClick={() => setReview(false)}>Back</button>
            <button className="pos-primary" type="button" disabled={busy} onClick={() => void confirm()}>
              {busy ? "Saving…" : "Confirm payment"}
            </button>
          </footer>
        </>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); if (paymentValid) setReview(true); }}>
          <Summary rows={[["Current balance", formatAmount(due)]]} />
          <label>
            Amount paid
            <input type="number" min="0.01" max={due / 100} step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} />
          </label>
          {error && <p role="alert">{error}</p>}
          <footer>
            <button type="button" onClick={close}>Cancel</button>
            <button className="pos-primary" type="submit" disabled={!paymentValid}>Review payment</button>
          </footer>
        </form>
      )}
    </SalesDialog>
  );
}

export default function StaffCashAssistancePage() {
  const [records, setRecords] = useState<AssistanceRow[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");
  const [selection, setSelection] = useState("");
  const [open, setOpen] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [loanAction, setLoanAction] = useState<LoanAction | null>(null);
  const [savingLoanId, setSavingLoanId] = useState("");
  const details = useRef<HTMLElement>(null);

  async function reload(focusId?: string) {
    try {
      const [assistRes, farmerRes] = await Promise.all([
        apiFetch<{ records: AssistanceRow[] }>("/api/cash-assistance"),
        apiFetch<{ farmers: Farmer[] }>("/api/farmers"),
      ]);
      setRecords(assistRes.records);
      setFarmers(farmerRes.farmers);
      setLoadError(false);
      if (focusId) setSelection(focusId);
    } catch {
      /* Keep current list on transient error. */
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  const term = query.trim().toLowerCase();
  const results = records.filter(
    (record) =>
      (!date || record.date === date) &&
      [record.farmerName, record.date, assistanceDate(record.date)].some(
        (value) => value.toLowerCase().includes(term),
      ),
  );
  const selected =
    results.find((record) => record.id === selection) ?? results[0];

  function select(record: AssistanceRow) {
    setSelection(record.id);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  async function updateLoan(record: AssistanceRow, action: LoanAction, amountCents?: number) {
    setSavingLoanId(record.id);
    setSaveError("");
    try {
      if (action === "harvest") {
        const res = await apiFetch<{ loan: { principalOutstandingCents: number; interestDueCents: number; harvestCycles: number; interestAddedCents: number } }>(
          `/api/cash-assistance/${record.id}/harvest`, { method: "POST" },
        );
        const cycle = res.loan.harvestCycles;
        const principalCents = record.principalOutstandingCents ?? record.cents;
        setRecords((current) => current.map((item) => item.id === record.id ? {
          ...item,
          ...res.loan,
          harvestHistory: [{ cycle, principalCents, interestCents: res.loan.interestAddedCents, date: new Date().toISOString().slice(0, 10) }, ...(item.harvestHistory ?? [])],
        } : item));
      } else {
        const dueCents = (record.principalOutstandingCents ?? record.cents) + (record.interestDueCents ?? 0);
        const res = await apiFetch<{ payment: { id: string; date: string; cents: number; interestPaidCents: number; principalPaidCents: number; principalOutstandingCents: number; interestDueCents: number } }>(
          `/api/cash-assistance/${record.id}/payments`, {
            method: "POST",
            body: JSON.stringify({ amountCents, expectedDueCents: dueCents }),
          },
        );
        setRecords((current) => current.map((item) => item.id === record.id ? {
          ...item,
          principalOutstandingCents: res.payment.principalOutstandingCents,
          interestDueCents: res.payment.interestDueCents,
          paymentHistory: [{ id: res.payment.id, cents: res.payment.cents, interestPaidCents: res.payment.interestPaidCents, principalPaidCents: res.payment.principalPaidCents, date: res.payment.date }, ...(item.paymentHistory ?? [])],
        } : item));
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not update the assistance loan.");
      throw err;
    } finally {
      setSavingLoanId("");
    }
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar role="staff" activePage="cash-assistance" />
      <main className="owner-main cash-assistance">
        <header className="owner-heading">
          <h1>Cash Assistance</h1>
          <button
            type="button"
            className="owner-action-button"
            aria-haspopup="dialog"
            disabled={records.some((record) => record.pending)}
            title={
              records.some((record) => record.pending)
                ? "Wait for the current assistance record to finish saving"
                : undefined
            }
            onClick={() => {
              setSaveError("");
              setOpen(true);
            }}
          >
            Record assistance
          </button>
        </header>
        {saveError && <p role="alert">{saveError}</p>}
        <div className="transaction-columns">
          <section
            className="transaction-ledger"
            aria-labelledby="assistance-records"
          >
            <h2 id="assistance-records">Assistance records</h2>
            <div className="date-filter-toolbar">
              <SearchField
                className="transaction-search"
                placeholder="Search by farmer or date"
                value={query}
                onChange={setQuery}
              />
              <DateFilter
                value={date}
                onChange={setDate}
                label="Filter by release date"
              />
            </div>
            <table className="transaction-table assistance-table">
              <thead>
                <tr>
                  {["Date", "Farmer", "Amount", "Balance"].map((label) => (
                    <th scope="col" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!isLoading && results.map((record) => (
                  <tr key={record.id} onClick={() => select(record)}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-pressed={record === selected}
                        aria-controls="assistance-details"
                        aria-label={`View assistance for ${record.farmerName} on ${assistanceDate(record.date)}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          select(record);
                        }}
                      >
                        {assistanceDate(record.date)}
                        {record.time && (
                          <small>{formatTime(record.time)}</small>
                        )}
                      </button>
                    </th>
                    <td>{record.farmerName}</td>
                    <td>
                      {formatAmount(record.cents)}
                      {record.pending && (
                        <small className="assistance-saving" role="status">
                          <span
                            className="assistance-saving-spinner"
                            aria-hidden="true"
                          />
                          Saving…
                        </small>
                      )}
                    </td>
                    <td>{formatAmount((record.principalOutstandingCents ?? record.cents) + (record.interestDueCents ?? 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!isLoading && !loadError && !results.length && (
              <p className="transaction-empty" role="status">
                No assistance records match the current filters.
              </p>
            )}
            {!isLoading && loadError && !results.length && (
              <p className="transaction-empty" role="alert">
                Couldn’t load assistance records. Refresh the page to try again.
              </p>
            )}
          </section>
          <aside
            className="transaction-details assistance-details"
            id="assistance-details"
            tabIndex={-1}
            ref={details}
            aria-labelledby="assistance-details-heading"
          >
            <h2 id="assistance-details-heading">Assistance details</h2>
            {selected ? (
              <>
              <dl className="transaction-breakdown">
                <div>
                  <dt>Farmer</dt>
                  <dd>{selected.farmerName}</dd>
                </div>
                <div>
                  <dt>Release amount</dt>
                  <dd>{formatAmount(selected.cents)}</dd>
                </div>
                <div>
                  <dt>Release date</dt>
                  <dd>{assistanceDate(selected.date)}</dd>
                </div>
                {selected.time && (
                  <div>
                    <dt>Release time</dt>
                    <dd>{formatTime(selected.time)}</dd>
                  </div>
                )}
                <div>
                  <dt>Unpaid principal</dt>
                  <dd>{formatAmount(selected.principalOutstandingCents ?? selected.cents)}</dd>
                </div>
                <div>
                  <dt>Interest due</dt>
                  <dd>{formatAmount(selected.interestDueCents ?? 0)}</dd>
                </div>
                <div>
                  <dt>Total balance</dt>
                  <dd>
                    {formatAmount((selected.principalOutstandingCents ?? selected.cents) + (selected.interestDueCents ?? 0))}
                    {(selected.principalOutstandingCents ?? selected.cents) + (selected.interestDueCents ?? 0) === 0 && " · Paid"}
                  </dd>
                </div>
                <div>
                  <dt>Harvest cycles</dt>
                  <dd>{selected.harvestCycles ?? 0}</dd>
                </div>
              </dl>
              {(selected.principalOutstandingCents ?? selected.cents) + (selected.interestDueCents ?? 0) > 0 && (
                <div className="assistance-loan-actions">
                  <button type="button" disabled={savingLoanId === selected.id} onClick={() => setLoanAction("harvest")}>Record harvest</button>
                  <button type="button" className="pos-primary" disabled={savingLoanId === selected.id} onClick={() => setLoanAction("payment")}>Record payment</button>
                </div>
              )}
              {!!selected.harvestHistory?.length && (
                <section className="assistance-loan-history">
                  <h3>Harvest interest history</h3>
                  {selected.harvestHistory.map((item) => <p key={item.cycle}>Cycle {item.cycle} · {assistanceDate(item.date)} · {formatAmount(item.interestCents)}</p>)}
                </section>
              )}
              {!!selected.paymentHistory?.length && (
                <section className="assistance-loan-history">
                  <h3>Repayment history</h3>
                  {selected.paymentHistory.map((item) => <p key={item.id}>{assistanceDate(item.date)} · {formatAmount(item.cents)} (interest {formatAmount(item.interestPaidCents)}, principal {formatAmount(item.principalPaidCents)})</p>)}
                </section>
              )}
              </>
            ) : (
              <p className="transaction-empty">No assistance selected.</p>
            )}
          </aside>
        </div>
        {open && (
          <RecordAssistance
            farmers={farmers}
            close={() => setOpen(false)}
            saving={(record) => {
              setQuery("");
              setDate("");
              setRecords((current) => [record, ...current]);
              setSelection(record.id);
              setOpen(false);
            }}
            saved={(record, pendingId) => {
              setRecords((current) => [
                record,
                ...current.filter(
                  (item) => item.id !== pendingId && item.id !== record.id,
                ),
              ]);
              setSelection(record.id);
              setOpen(false);
              // Show the saved response immediately, then sync the list quietly.
              void reload(record.id);
            }}
            failed={(pendingId, message) => {
              setRecords((current) =>
                current.filter((item) => item.id !== pendingId),
              );
              setSaveError(message);
            }}
          />
        )}
        {loanAction && selected && (
          <CashLoanDialog
            record={selected}
            action={loanAction}
            close={() => setLoanAction(null)}
            save={(action, amount) => updateLoan(selected, action, amount)}
          />
        )}
      </main>
    </div>
  );
}
