import { Fragment, useEffect, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import OwnerNotifications from "../../components/layout/OwnerNotifications";
import { pesos } from "../../data/ownerDashboard";

type DashboardData = {
  summary: { name: string; amount: number }[];
  totalCollected: number;
  weeklyCollections: number[];
  reviewItems: { id: string; title: string; status: string; entries: string[] }[];
};

function NeedsReview({
  reviewItems,
}: {
  reviewItems: DashboardData["reviewItems"];
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <section
      className="owner-panel owner-review"
      aria-labelledby="review-heading"
    >
      <h2 id="review-heading">Needs review</h2>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Status</th>
            <th aria-label="Details" />
          </tr>
        </thead>
        <tbody>
          {reviewItems.map((item) => (
            <Fragment key={item.id}>
              <tr>
                <th scope="row">{item.title}</th>
                <td className={item.id}>{item.status}</td>
                <td>
                  <button
                    type="button"
                    className="owner-disclosure"
                    aria-expanded={expanded === item.id}
                    aria-controls={item.id}
                    aria-label={`Details for ${item.title}`}
                    onClick={() =>
                      setExpanded(expanded === item.id ? null : item.id)
                    }
                  >
                    <span />
                  </button>
                </td>
              </tr>
              <tr id={item.id} hidden={expanded !== item.id}>
                <td colSpan={3}>
                  {item.entries.length ? (
                    <ul>
                      {item.entries.map((entry) => (
                        <li key={entry}>{entry}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>No items requiring review.</p>
                  )}
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function CollectionsChart({
  totalCollected,
  weeklyCollections,
}: {
  totalCollected: number;
  weeklyCollections: number[];
}) {
  const step = Math.max(
    2000,
    Math.ceil(Math.max(0, ...weeklyCollections) / 5 / 1000) * 1000,
  );
  const maximum = step * 5;
  return (
    <section
      className="owner-panel owner-chart"
      aria-labelledby="chart-heading"
    >
      <header>
        <h2 id="chart-heading">Cash collected by week</h2>
        <div className="owner-total">
          Total collected<strong>{pesos(totalCollected)}</strong>
        </div>
      </header>
      <div className="owner-plot">
        <div aria-hidden="true" className="owner-gridlines">
          {[5, 4, 3, 2, 1, 0].map((tick) => (
            <div key={tick}>
              <span>{tick ? `₱${(tick * step) / 1000}k` : "₱0"}</span>
            </div>
          ))}
        </div>
        <ol className="owner-bars">
          {weeklyCollections.map((amount, i) => (
            <li key={i}>
              <span className="owner-week">Week {i + 1}</span>
              <div
                className="owner-bar"
                style={{ height: `${(amount / maximum) * 100}%` }}
              >
                <span>{pesos(amount)}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export default function OwnerDashboardPage() {
  const [data, setData] = useState<DashboardData>({
    summary: [
      { name: "Collections", amount: 0 },
      { name: "Outstanding balances", amount: 0 },
      { name: "Expenses", amount: 0 },
    ],
    totalCollected: 0,
    weeklyCollections: [0, 0, 0, 0],
    reviewItems: [
      { id: "deletion-requests", title: "Deletion requests", status: "0 pending", entries: [] },
      { id: "stock-alerts", title: "Stock alerts", status: "0 products", entries: [] },
    ],
  });

  useEffect(() => {
    let active = true;
    apiFetch<DashboardData>("/api/owner/dashboard")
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
      <OwnerSidebar />
      <main className="owner-main">
        <header className="owner-heading">
          <h1>Dashboard</h1>
          <OwnerNotifications />
        </header>
        <div className="owner-stats">
          {data.summary.map((item) => (
            <div className="owner-stat" key={item.name}>
              <span>{item.name}</span>
              <strong>{pesos(item.amount)}</strong>
            </div>
          ))}
        </div>
        <NeedsReview reviewItems={data.reviewItems} />
        <CollectionsChart
          totalCollected={data.totalCollected}
          weeklyCollections={data.weeklyCollections}
        />
      </main>
    </div>
  );
}
