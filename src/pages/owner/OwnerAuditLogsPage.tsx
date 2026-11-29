import { useEffect, useState } from "react";
import { apiFetch } from "../../api/client";
import DateFilter from "../../components/ui/DateFilter";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import "../../styles/OwnerTransactions.css";
import "../../styles/OwnerAuditLogs.css";

type AuditLog = {
  id: string;
  date_iso: string;
  date_display: string;
  user: string;
  action: string;
  record: string;
};

export default function OwnerAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [query, setQuery] = useState("");
  const [date, setDate] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (date) params.set("date", date);
    apiFetch<{ logs: AuditLog[] }>(`/api/audit-logs?${params.toString()}`)
      .then((res) => {
        if (active) setLogs(res.logs);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [query, date]);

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
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <time dateTime={entry.date_iso}>{entry.date_display}</time>
                    </td>
                    <td>{entry.user}</td>
                    <td>{entry.action}</td>
                    <td>{entry.record}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {logs.length === 0 && (
            <p className="transaction-empty" role="status">
              No activity matches the current filters.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
