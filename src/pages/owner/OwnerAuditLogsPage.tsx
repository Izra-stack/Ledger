import { useState } from "react";
import DateFilter from "../../components/ui/DateFilter";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import "../../styles/OwnerTransactions.css";
import "../../styles/OwnerAuditLogs.css";

const dateForDay = (day: number) => `2026-11-${String(day).padStart(2, "0")}`;

const activities = [
  { day: 23, user: "Mojo", action: "Requested deletion", record: "Sale #1042" },
  { day: 22, user: "Owner", action: "Updated threshold", record: "Palay seed" },
  {
    day: 21,
    user: "Rex Orange",
    action: "Requested deletion",
    record: "Sale #1038",
  },
  {
    day: 20,
    user: "Niki Niki",
    action: "Requested deletion",
    record: "Sale #1036",
  },
  {
    day: 19,
    user: "Luke Chiang",
    action: "Requested deletion",
    record: "Payment #218",
  },
  {
    day: 18,
    user: "Rini Rini",
    action: "Requested deletion",
    record: "Expense #029",
  },
  {
    day: 17,
    user: "Jeff Bernat",
    action: "Requested deletion",
    record: "Sale #1032",
  },
  {
    day: 16,
    user: "Bruno Major",
    action: "Requested deletion",
    record: "Payment #213",
  },
  {
    day: 15,
    user: "Anthony Ong",
    action: "Requested deletion",
    record: "Sale #1030",
  },
];

export default function OwnerAuditLogsPage() {
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");
  const term = query.trim().toLowerCase();
  const results = activities.filter(
    ({ day, user, action, record }) =>
      (!date || dateForDay(day) === date) &&
      [user, action, record].some((value) =>
        value.toLowerCase().includes(term),
      ),
  );

  return (
    <div className="owner-dashboard">
      <OwnerSidebar activePage="audit-logs" />
      <main className="owner-main">
        <header className="owner-heading">
          <h1>Audit Logs</h1>
        </header>
        <section
          className="transaction-ledger audit-ledger"
          aria-labelledby="audit-heading"
        >
          <h2 id="audit-heading">Activity log</h2>
          <div className="date-filter-toolbar">
            <SearchField
              className="transaction-search"
              placeholder="Search by user, action, or record"
              value={query}
              onChange={setQuery}
            />
            <DateFilter
              value={date}
              onChange={setDate}
              label="Filter audit logs by date"
            />
          </div>
          <div
            className="transaction-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Activity log table"
          >
            <table className="transaction-table audit-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">User</th>
                  <th scope="col">Action</th>
                  <th scope="col">Record</th>
                </tr>
              </thead>
              <tbody>
                {results.map(({ day, user, action, record }) => (
                  <tr key={day}>
                    <td>
                      <time dateTime={dateForDay(day)}>{day} Nov</time>
                    </td>
                    <td>{user}</td>
                    <td>{action}</td>
                    <td>{record}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {results.length === 0 && (
            <p className="transaction-empty" role="status">
              No activity matches the current filters.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
