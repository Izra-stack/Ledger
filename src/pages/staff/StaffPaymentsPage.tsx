import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import { SalesDialog, Summary } from "../../components/ui/SalesDialog";
import "../../styles/OwnerTransactions.css";
import "../../styles/StaffPayments.css";

type Sale = {
  reference: number;
  label: string;
  farmer: string;
  balance: number;
};

type PaymentItem = {
  id: number;
  reference: number;
  farmer: string;
  date: string;
  cents: number;
};

const pesos = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
});
const money = (cents: number) => pesos.format(cents / 100);
const formatDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function PaymentFlow({
  sale,
  onClose,
  onSaved,
}: {
  sale: Sale;
  onClose: () => void;
  onSaved: (payment: PaymentItem) => void;
}) {
  const [amount, setAmount] = useState("");
  const [stage, setStage] = useState<"entry" | "review" | "success">("entry");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const due = Math.round(sale.balance * 100);
  const paid = Math.round(Number(amount) * 100);
  const remaining = due - paid;
  const valid = Number.isSafeInteger(paid) && paid > 0 && paid <= due;
  const before: [string, string] = ["Amount due before payment", money(due)];
  const after: [string, string] = ["Remaining balance", money(remaining)];

  async function confirm() {
    if (saving) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ payment: Omit<PaymentItem, "farmer"> }>("/api/payments", {
        method: "POST",
        body: JSON.stringify({
          saleReference: sale.reference,
          amountCents: paid,
          expectedDueCents: due,
        }),
      });
      setStage("success");
      onSaved({ ...res.payment, farmer: sale.farmer });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not record the payment.",
      );
    } finally {
      setSaving(false);
    }
  }

  const title =
    stage === "entry"
      ? "Record payment"
      : stage === "review"
        ? `Record this ${money(paid)} payment?`
        : "Payment recorded";
  const subtitle =
    stage === "success"
      ? remaining
        ? `${sale.label} has ${money(remaining)} remaining.`
        : `${sale.label} is fully paid.`
      : `${sale.farmer} · ${sale.label}`;

  return (
    <SalesDialog title={title} subtitle={subtitle} onClose={() => { if (!saving) onClose(); }}>
      {stage === "entry" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) setStage("review");
          }}
        >
          <Summary rows={[before]} />
          <label>
            Amount paid today
            <input
              type="number"
              min="0.01"
              max={sale.balance}
              step="0.01"
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <Summary rows={[valid ? after : ["Remaining balance", money(due)]]} />
          <footer>
            <button type="submit" className="pos-primary">
              Review payment
            </button>
          </footer>
        </form>
      )}
      {stage === "review" && (
        <>
          <Summary rows={[before, ["Amount paid today", money(paid)], after]} />
          {error && <p role="alert">{error}</p>}
          <footer>
            <button
              type="button"
              disabled={saving}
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
              disabled={saving}
              onClick={() => void confirm()}
            >
              {saving ? "Saving payment…" : "Confirm payment"}
            </button>
          </footer>
        </>
      )}
      {stage === "success" && (
        <>
          <Summary rows={[["Payment", `${money(paid)} · ${sale.farmer}`]]} />
          <footer>
            <button type="button" className="pos-primary" onClick={onClose}>
              Done
            </button>
          </footer>
        </>
      )}
    </SalesDialog>
  );
}

export default function StaffPaymentsPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [history, setHistory] = useState<PaymentItem[]>([]);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<number>();
  const [dialog, setDialog] = useState<"history" | Sale | null>(null);
  const details = useRef<HTMLElement>(null);

  async function reload() {
    try {
      const [txRes, payRes] = await Promise.all([
        apiFetch<{ transactions: Sale[] }>("/api/transactions"),
        apiFetch<{ payments: PaymentItem[] }>("/api/payments"),
      ]);
      setSales(txRes.transactions);
      setHistory(payRes.payments);
    } catch {
      /* Keep current list on transient error. */
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  const term = query.trim().toLowerCase();
  const outstanding = sales.filter(
    (sale) =>
      sale.balance > 0 &&
      [sale.label, sale.farmer].some((value) =>
        value.toLowerCase().includes(term),
      ),
  );
  const selected =
    outstanding.find((sale) => sale.reference === selection) ?? outstanding[0];

  function select(sale: Sale) {
    setSelection(sale.reference);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  function closeDialog() {
    setDialog(null);
    if (
      typeof dialog === "object" &&
      dialog &&
      !outstanding.some((sale) => sale.reference === dialog.reference)
    ) {
      requestAnimationFrame(() => details.current?.focus());
    }
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar role="staff" activePage="payments" />
      <main className="owner-main staff-payments">
        <header className="owner-heading">
          <h1>Payments</h1>
          <button
            type="button"
            className="owner-action-button"
            aria-haspopup="dialog"
            onClick={() => setDialog("history")}
          >
            Payment history
          </button>
        </header>
        <div className="transaction-columns">
          <section
            className="transaction-ledger"
            aria-labelledby="outstanding-records"
          >
            <h2 id="outstanding-records">Outstanding records</h2>
            <SearchField
              className="transaction-search"
              placeholder="Search by farmer or reference"
              value={query}
              onChange={setQuery}
            />
            <table className="transaction-table">
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">Farmer</th>
                  <th scope="col">Amount due</th>
                </tr>
              </thead>
              <tbody>
                {outstanding.map((sale) => (
                  <tr key={sale.reference} onClick={() => select(sale)}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-pressed={sale === selected}
                        aria-controls="payment-details"
                        onClick={(event) => {
                          event.stopPropagation();
                          select(sale);
                        }}
                      >
                        {sale.label}
                      </button>
                    </th>
                    <td>{sale.farmer}</td>
                    <td>{pesos.format(sale.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!outstanding.length && (
              <p className="transaction-empty" role="status">
                {term
                  ? "No outstanding records match your search."
                  : "No outstanding records."}
              </p>
            )}
          </section>
          <aside
            className="transaction-details"
            id="payment-details"
            ref={details}
            tabIndex={-1}
            aria-labelledby="selected-payment"
          >
            <h2 id="selected-payment">Selected record</h2>
            {selected ? (
              <>
                <div className="payment-selection">
                  <p className="transaction-meta">{selected.label}</p>
                  <strong>{selected.farmer}</strong>
                </div>
                <dl className="transaction-breakdown">
                  <div>
                    <dt>Amount due</dt>
                    <dd>{pesos.format(selected.balance)}</dd>
                  </div>
                </dl>
                <button
                  className="payment-record-button"
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setDialog(selected)}
                >
                  Record payment
                </button>
              </>
            ) : (
              <p className="transaction-empty">No record selected.</p>
            )}
          </aside>
        </div>
        {dialog === "history" && (
          <SalesDialog
            title="Payment history"
            subtitle="Recorded payments"
            onClose={closeDialog}
          >
            <Summary
              rows={history.map((payment) => [
                `${formatDate.format(new Date(payment.date))} · Payment #${payment.id}`,
                `${payment.farmer} · Sale #${payment.reference} · ${money(payment.cents)}`,
              ])}
            />
          </SalesDialog>
        )}
        {dialog && dialog !== "history" && (
          <PaymentFlow
            sale={dialog}
            onClose={closeDialog}
            onSaved={(payment) => {
              setSales((current) => current.map((sale) =>
                sale.reference === payment.reference
                  ? { ...sale, balance: Math.max(0, sale.balance - payment.cents / 100) }
                  : sale,
              ));
              setHistory((current) => [payment, ...current]);
            }}
          />
        )}
      </main>
    </div>
  );
}
