import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import closeIcon from "../../assets/icons/Close.svg";
import { initialReportRange } from "../../data/financialReports";
import { pesos } from "../../data/ownerDashboard";
import "../../styles/OwnerFinancialReports.css";

type Range = typeof initialReportRange;
type ReportSummary = {
  sales: number;
  assistance: number;
  assistanceRepayments: number;
  outstanding: number;
  expenses: number;
};

function ReportRangeDialog({
  range,
  close,
  apply,
}: {
  range: Range;
  close: () => void;
  apply: (range: Range) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(range);

  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from <= draft.to) apply(draft);
  }

  return (
    <dialog
      ref={dialog}
      className="report-range"
      aria-labelledby="report-range-title"
      aria-describedby="report-range-description"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <button
        type="button"
        className="report-close"
        aria-label="Close date range"
        onClick={close}
      >
        <img src={closeIcon} alt="" />
      </button>
      <h2 id="report-range-title">Choose report date range</h2>
      <p id="report-range-description">
        Apply the range to financial summaries.
      </p>
      <form onSubmit={submit}>
        <label>
          From
          <input
            type="date"
            required
            max={draft.to || undefined}
            value={draft.from}
            onChange={(event) =>
              setDraft({ ...draft, from: event.target.value })
            }
          />
        </label>
        <label>
          To
          <input
            type="date"
            required
            min={draft.from || undefined}
            value={draft.to}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
          />
        </label>
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit">Apply range</button>
        </footer>
      </form>
    </dialog>
  );
}

export default function OwnerFinancialReportsPage() {
  const [range, setRange] = useState(() => {
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    const from = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-01`;
    return { from, to };
  });
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<ReportSummary>({
    sales: 0,
    assistance: 0,
    assistanceRepayments: 0,
    outstanding: 0,
    expenses: 0,
  });

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(range);
    apiFetch<ReportSummary>(`/api/reports/financial?${params.toString()}`)
      .then((res) => {
        if (active) setReport(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [range]);

  const cards = [
    { label: "Collections", amount: report.sales + report.assistanceRepayments },
    { label: "Outstanding balances", amount: report.outstanding },
    { label: "Expenses", amount: report.expenses },
  ];

  return (
    <div className="owner-dashboard">
      <OwnerSidebar activePage="reports" />
      <main className="owner-main financial-reports">
        <header className="owner-heading report-heading">
          <h1>Financial Reports</h1>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            Select date range
          </button>
        </header>
        <div className="owner-stats" aria-live="polite">
          {cards.map((card) => (
            <div className="owner-stat" key={card.label}>
              <span>{card.label}</span>
              <strong>{pesos(card.amount)}</strong>
            </div>
          ))}
        </div>
        <section
          className="owner-panel report-breakdown"
          aria-labelledby="report-breakdown-title"
        >
          <h2 id="report-breakdown-title">Report breakdown</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Farm-input sales</th>
                <td>{pesos(report.sales)}</td>
              </tr>
              <tr>
                <th scope="row">Cash assistance</th>
                <td>{pesos(report.assistance)}</td>
              </tr>
              <tr>
                <th scope="row">Cash assistance repayments</th>
                <td>{pesos(report.assistanceRepayments)}</td>
              </tr>
            </tbody>
          </table>
        </section>
        {open && (
          <ReportRangeDialog
            range={range}
            close={() => setOpen(false)}
            apply={(next) => {
              setRange(next);
              setOpen(false);
            }}
          />
        )}
      </main>
    </div>
  );
}
