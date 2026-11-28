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
const activity = [
  { name: "Sale #1042", amount: 2000 },
  { name: "Payment #228", amount: 750 },
  { name: "Expense #032", amount: 450 },
  { name: "Cash assistance", amount: 1000 },
];

export default function StaffDashboardPage() {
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
              <a
                href={link}
                className="owner-stat staff-quick-action"
                key={label}
              >
                <span>
                  <strong>{label}</strong>
                  <span>{description}</span>
                </span>
                <i aria-hidden="true" />
              </a>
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
                {activity.map((entry) => (
                  <tr key={entry.name}>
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
              <div>
                <dt>Palay seed</dt>
                <dd>Low stock</dd>
              </div>
              <div>
                <dt>Fertilizer</dt>
                <dd>Nearing expiry</dd>
              </div>
            </dl>
          </aside>
        </div>
      </main>
    </div>
  );
}
