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

type AssistanceRow = Assistance & { farmerName: string };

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
  saved,
}: {
  farmers: Farmer[];
  close: () => void;
  saved: (record: AssistanceRow) => void;
}) {
  const [farmerId, setFarmerId] = useState("");
  const [amount, setAmount] = useState("");
  const [release, setRelease] = useState(localRelease);
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const farmer = farmers.find((item) => item.id === farmerId);
  const cents = Math.round(Number(amount) * 100);
  const [date, time] = release.split("T");

  async function confirm() {
    if (!farmer) return;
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
      saved(res.record);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save assistance. Please try again.",
      );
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
        review ? "Confirm the release details." : "Select a registered farmer."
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
          {error && <p role="alert">{error}</p>}
          <footer>
            <button
              type="button"
              onClick={() => {
                setError("");
                setReview(false);
              }}
            >
              Back
            </button>
            <button
              type="button"
              className="pos-primary"
              onClick={() => void confirm()}
            >
              Confirm assistance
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

export default function StaffCashAssistancePage() {
  const [records, setRecords] = useState<AssistanceRow[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");
  const [selection, setSelection] = useState("");
  const [open, setOpen] = useState(false);
  const details = useRef<HTMLElement>(null);

  async function reload(focusId?: string) {
    try {
      const [assistRes, farmerRes] = await Promise.all([
        apiFetch<{ records: AssistanceRow[] }>("/api/cash-assistance"),
        apiFetch<{ farmers: Farmer[] }>("/api/farmers"),
      ]);
      setRecords(assistRes.records);
      setFarmers(farmerRes.farmers);
      if (focusId) setSelection(focusId);
    } catch {
      /* Keep current list on transient error. */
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
            onClick={() => setOpen(true)}
          >
            Record assistance
          </button>
        </header>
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
                  {["Date", "Farmer", "Amount"].map((label) => (
                    <th scope="col" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.map((record) => (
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
                    <td>{formatAmount(record.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!results.length && (
              <p className="transaction-empty" role="status">
                No assistance records match the current filters.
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
              </dl>
            ) : (
              <p className="transaction-empty">No assistance selected.</p>
            )}
          </aside>
        </div>
        {open && (
          <RecordAssistance
            farmers={farmers}
            close={() => setOpen(false)}
            saved={(record) => {
              setQuery("");
              setDate("");
              setOpen(false);
              void reload(record.id);
            }}
          />
        )}
      </main>
    </div>
  );
}
