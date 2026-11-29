import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import { pesos } from "../../data/ownerDashboard";
import "../../styles/OwnerTransactions.css";

type Transaction = {
  id: string;
  reference: number;
  label: string;
  farmerId: string;
  farmer: string;
  date: string;
  amount: number;
  paymentsReceived: number;
  balance: number;
  items?: string;
};

const shortDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const fullDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export default function OwnerTransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [query, setQuery] = useState("");
  const [selectedReference, setSelectedReference] = useState<number>();
  const details = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ transactions: Transaction[] }>("/api/transactions")
      .then((res) => {
        if (active) {
          setTransactions(res.transactions);
          if (res.transactions[0]) setSelectedReference(res.transactions[0].reference);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const term = query.trim().toLowerCase();
  const results = transactions.filter(
    (transaction) =>
      transaction.farmer.toLowerCase().includes(term) ||
      transaction.label.toLowerCase().includes(term),
  );
  const selected =
    results.find(
      (transaction) => transaction.reference === selectedReference,
    ) ?? results[0];

  function selectTransaction(reference: number) {
    setSelectedReference(reference);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar activePage="transactions" />
      <main className="owner-main">
        <header className="owner-heading">
          <h1>Transactions &amp; Payments</h1>
        </header>
        <div className="transaction-columns">
          <section
            className="transaction-ledger"
            aria-labelledby="ledger-heading"
          >
            <h2 id="ledger-heading">Transactions</h2>
            <SearchField
              className="transaction-search"
              placeholder="Search by farmer or reference"
              value={query}
              onChange={setQuery}
            />
            <div
              className="transaction-table-wrap"
              role="region"
              aria-label="Transactions table"
              tabIndex={0}
            >
              <table className="transaction-table">
                <thead>
                  <tr>
                    {["Date", "Farmer", "Type", "Amount", "Balance"].map(
                      (column) => (
                        <th scope="col" key={column}>
                          {column}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {results.map((transaction) => (
                    <tr
                      key={transaction.reference}
                      onClick={() => selectTransaction(transaction.reference)}
                    >
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={
                            selected?.reference === transaction.reference
                          }
                          aria-controls="transaction-details"
                          aria-label={`View ${transaction.label} for ${transaction.farmer}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            selectTransaction(transaction.reference);
                          }}
                        >
                          <time dateTime={transaction.date}>
                            {shortDate.format(new Date(transaction.date))}
                          </time>
                        </button>
                      </th>
                      <td>{transaction.farmer}</td>
                      <td>Sale</td>
                      <td>₱{transaction.amount}</td>
                      <td>₱{transaction.balance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {results.length === 0 && (
              <p className="transaction-empty" role="status">
                No transactions match your search.
              </p>
            )}
          </section>
          <aside
            id="transaction-details"
            className="transaction-details"
            ref={details}
            tabIndex={-1}
            aria-labelledby="transaction-details-heading"
          >
            <h2 id="transaction-details-heading">Transaction details</h2>
            {selected ? (
              <>
                <h3>{selected.label}</h3>
                <p className="transaction-meta">
                  {selected.farmer} ·{" "}
                  <time dateTime={selected.date}>
                    {fullDate.format(new Date(selected.date))}
                  </time>
                </p>
                <dl className="transaction-breakdown">
                  <div>
                    <dt>Items</dt>
                    <dd>{selected.items ?? "No item details available."}</dd>
                  </div>
                  <div>
                    <dt>Sale total</dt>
                    <dd>{pesos(selected.amount)}</dd>
                  </div>
                  <div>
                    <dt>Payments received</dt>
                    <dd>{pesos(selected.paymentsReceived)}</dd>
                  </div>
                  <div>
                    <dt>Remaining balance</dt>
                    <dd>{pesos(selected.balance)}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="transaction-empty">No transaction selected.</p>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
