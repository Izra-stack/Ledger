import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import "../../styles/StaffSales.css";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import { pesos } from "../../data/ownerDashboard";
import StaffDashboardNotifications from "../../components/layout/StaffDashboardNotifications";
import "../../styles/StaffDashboard.css";

const actions = [
  ["New sale", "Add products to a farmer’s cart.", "/staff/sales"],
  ["Record payment", "Record a balance payment.", "/staff/payments"],
  [
    "Record cash assistance",
    "Log a cash release to a farmer.",
    "/staff/cash-assistance",
  ],
];

type StaffDashboardData = {
  activity: { name: string; amount: number }[];
  alerts: { name: string; alert: string }[];
};

export default function StaffDashboardPage() {
  const [data, setData] = useState<StaffDashboardData>({
    activity: [],
    alerts: [],
  });

  useEffect(() => {
    let active = true;
    apiFetch<StaffDashboardData>("/api/staff/dashboard")
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="owner-dashboard">
      <OwnerSidebar role="staff" />
      <main className="owner-main staff-dashboard">
        <header className="owner-heading">
          <h1>Dashboard</h1>
          <StaffDashboardNotifications />
        </header>
        <div
          className="owner-stats staff-quick-actions"
          aria-label="Staff quick actions"
        >
          {actions.map(([label, description, link]) =>
            link ? (
              <Link
                to={link}
                className="owner-stat staff-quick-action"
                key={label}
              >
                <span>
                  <strong>{label}</strong>
                  <span>{description}</span>
                </span>
                <i aria-hidden="true" />
              </Link>
            ) : (
              <button
                type="button"
                className="owner-stat staff-quick-action"
                key={label}
                disabled
              >
                <span>
                  <strong>{label}</strong>
                  <span>{description}</span>
                </span>
                <i aria-hidden="true" />
              </button>
            ),
          )}
        </div>
        <div className="staff-dashboard-columns">
          <section
            className="owner-panel staff-activity"
            aria-labelledby="staff-activity-heading"
          >
            <h2 id="staff-activity-heading">Recent activity</h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">Activity</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.activity.map((entry, idx) => (
                  <tr key={`${entry.name}-${idx}`}>
                    <th scope="row">{entry.name}</th>
                    <td>{pesos(entry.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <aside
            className="staff-inventory-alerts"
            aria-labelledby="staff-alerts-heading"
          >
            <h2 id="staff-alerts-heading">Inventory alerts</h2>
            <dl>
              {data.alerts.map((item) => (
                <div key={item.name}>
                  <dt>{item.name}</dt>
                  <dd>{item.alert}</dd>
                </div>
              ))}
              {!data.alerts.length && (
                <div>
                  <dt>Status</dt>
                  <dd>All stock levels healthy</dd>
                </div>
              )}
            </dl>
          </aside>
        </div>
      </main>
    </div>
  );
}
