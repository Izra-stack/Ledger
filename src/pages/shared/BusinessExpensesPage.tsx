import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import { SalesDialog, Summary } from "../../components/ui/SalesDialog";
import { expenseDate, validExpense, type Expense } from "../../data/expenses";
import { firebaseAuth } from "../../lib/firebase";
import { pesos } from "../../data/ownerDashboard";
import "../../styles/OwnerTransactions.css";
import "../../styles/OwnerBusinessExpenses.css";

function expenseCacheKey() {
  const uid = firebaseAuth?.currentUser?.uid;
  return uid ? `agriledger-expenses:${uid}` : null;
}

function readCachedExpenses(): Expense[] {
  const key = expenseCacheKey();
  if (!key) return [];
  try {
    const cached: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    return Array.isArray(cached)
      ? cached.filter(
          (item): item is Expense =>
            item &&
            typeof item.reference === "string" &&
            validExpense(item),
        )
      : [];
  } catch {
    return [];
  }
}

function cacheExpenses(expenses: Expense[]) {
  const key = expenseCacheKey();
  if (!key) return;
  try {
    sessionStorage.setItem(key, JSON.stringify(expenses));
  } catch {
    // The page can still use the current in-memory records if storage is unavailable.
  }
}

function RecordExpenseDialog({
  close,
  saved,
}: {
  close: () => void;
  saved: (expense: Omit<Expense, "reference">) => void;
}) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((value) => String(value).padStart(2, "0"))
      .join("-");
  });
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const fields = { description, amount: Number(amount), date };

  async function confirm() {
    saved({
      description: description.trim(),
      amount: Number(amount),
      date,
    });
  }

  return (
    <SalesDialog
      title={
        review
          ? `Record this ${pesos(fields.amount)} expense?`
          : "Record expense"
      }
      subtitle={
        review
          ? "Confirm the expense details."
          : "Enter the details of the business expense."
      }
      onClose={close}
    >
      {review ? (
        <>
          <Summary
            rows={[
              ["Description", description.trim()],
              ["Amount", pesos(fields.amount)],
              ["Expense date", expenseDate(date)],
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
              className="pos-primary"
              type="button"
              onClick={() => void confirm()}
            >
              Confirm expense
            </button>
          </footer>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (validExpense(fields)) setReview(true);
            else
              setError(
                "Enter a description, a positive amount, and a valid date.",
              );
          }}
        >
          <label>
            Description
            <input
              required
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label>
            Amount
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              max={Number.MAX_SAFE_INTEGER / 100}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label>
            Expense date
            <input
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <footer>
            <button className="pos-primary" type="submit">
              Review expense
            </button>
          </footer>
        </form>
      )}
    </SalesDialog>
  );
}

export default function BusinessExpensesPage({
  role = "owner",
}: {
  role?: "owner" | "staff";
}) {
  const staff = role === "staff";
  const [expenses, setExpenses] = useState<(Expense & { saving?: boolean })[]>(
    () => readCachedExpenses(),
  );
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState("");
  const details = useRef<HTMLElement>(null);

  async function loadAll(focusRef?: string) {
    try {
      const res = await apiFetch<{ expenses: Expense[] }>("/api/expenses");
      setExpenses(res.expenses);
      cacheExpenses(res.expenses);
      if (focusRef) setSelection(focusRef);
      else if (res.expenses[0] && !selection)
        setSelection(res.expenses[0].reference);
    } catch {
      /* Keep current list if fetch fails. */
    }
  }

  async function saveExpense(fields: Omit<Expense, "reference">) {
    const temporaryReference = `pending-${Date.now()}`;
    const optimisticExpense = { ...fields, reference: temporaryReference, saving: true };
    setQuery("");
    setRecording(false);
    setSaveError("");
    setSaving(true);
    setExpenses((current) => [optimisticExpense, ...current]);
    cacheExpenses([
      { ...fields, reference: temporaryReference },
      ...expenses.filter((expense) => !expense.saving),
    ]);
    setSelection(temporaryReference);

    try {
      const res = await apiFetch<{ expense: Expense }>("/api/expenses", {
        method: "POST",
        body: JSON.stringify(fields),
      });
      setExpenses((current) => {
        const next = current.map((expense) =>
          expense.reference === temporaryReference ? res.expense : expense,
        );
        cacheExpenses(next);
        return next;
      });
      setSelection(res.expense.reference);
    } catch (err) {
      setExpenses((current) =>
        current.filter((expense) => expense.reference !== temporaryReference),
      );
      cacheExpenses(expenses);
      setSaveError(
        err instanceof Error ? err.message : "Could not save the expense. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const term = query.trim().toLowerCase();
  const results = expenses.filter((expense) =>
    [expense.description, expense.date, expenseDate(expense.date)].some(
      (value) => value.toLowerCase().includes(term),
    ),
  );
  const selected =
    results.find((expense) => expense.reference === selection) ?? results[0];

  function select(reference: string) {
    setSelection(reference);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar role={role} activePage="expenses" />
      <main className={staff ? "owner-main staff-expenses" : "owner-main"}>
        <header className="owner-heading">
          <h1>Business Expenses</h1>
          {staff && (
            <button
              type="button"
              className="owner-action-button"
              aria-haspopup="dialog"
              disabled={saving}
              onClick={() => setRecording(true)}
            >
              Record expense
            </button>
          )}
        </header>
        <div className="transaction-columns">
          <section
            className="transaction-ledger"
            aria-labelledby="expense-records"
          >
            <h2 id="expense-records">Expense records</h2>
            <SearchField
              className="transaction-search"
              placeholder="Search by description or filter by date"
              value={query}
              onChange={setQuery}
            />
            {saveError && <p className="expense-save-error" role="alert">{saveError}</p>}
            <table className="transaction-table expense-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Description</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {results.map((expense) => (
                  <tr
                    key={expense.reference}
                    onClick={() => select(expense.reference)}
                  >
                    <th scope="row">
                      <button
                        type="button"
                        aria-label={`View ${expense.description}`}
                        aria-controls="expense-details"
                        aria-pressed={selected === expense}
                        onClick={(event) => {
                          event.stopPropagation();
                          select(expense.reference);
                        }}
                      >
                        <time dateTime={expense.date}>
                          {expenseDate(expense.date, true)}
                        </time>
                      </button>
                    </th>
                    <td>{expense.description}</td>
                    <td>
                      {pesos(expense.amount)}
                      {expense.saving && (
                        <span className="expense-saving" role="status">
                          <span className="expense-saving-spinner" aria-hidden="true" />
                          Saving…
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {results.length === 0 && (
              <p className="transaction-empty" role="status">
                No expenses match your search.
              </p>
            )}
          </section>
          <aside
            id="expense-details"
            className="transaction-details expense-details"
            tabIndex={-1}
            ref={details}
            aria-labelledby="expense-details-heading"
          >
            <h2 id="expense-details-heading">Expense details</h2>
            {selected ? (
              <>
                {!staff && (
                  <>
                    <h3>{selected.description}</h3>
                    <p className="transaction-meta">
                      Expense #{selected.reference}
                    </p>
                  </>
                )}
                <dl className="transaction-breakdown">
                  {staff && (
                    <>
                      <div>
                        <dt>Description</dt>
                        <dd>{selected.description}</dd>
                      </div>
                      <div>
                        <dt>Amount</dt>
                        <dd>{pesos(selected.amount)}</dd>
                      </div>
                    </>
                  )}
                  <div>
                    <dt>Expense date</dt>
                    <dd>
                      <time dateTime={selected.date}>
                        {expenseDate(selected.date)}
                      </time>
                    </dd>
                  </div>
                  {!staff && (
                    <div>
                      <dt>Amount</dt>
                      <dd>{pesos(selected.amount)}</dd>
                    </div>
                  )}
                </dl>
              </>
            ) : (
              <p className="transaction-empty">No expense selected.</p>
            )}
          </aside>
        </div>
        {recording && (
          <RecordExpenseDialog
            close={() => setRecording(false)}
            saved={(expense) => void saveExpense(expense)}
          />
        )}
      </main>
    </div>
  );
}
