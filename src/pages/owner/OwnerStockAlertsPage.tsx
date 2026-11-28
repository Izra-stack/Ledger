import { useEffect, useRef, useState } from "react";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import closeIcon from "../../assets/icons/Close.svg";
import { loadInventory, loadThresholds, productId } from "../../data/inventory";
import "../../styles/OwnerTransactions.css";
import "../../styles/OwnerStockAlerts.css";

function getAlerts() {
  const thresholds = loadThresholds();
  return loadInventory().flatMap((product) => {
    const threshold = thresholds[productId(product)] ?? product.threshold;
    // These expiry flags reproduce the sample alerts shown in the design.
    const nearingExpiry = ["FT-002", "TS-006"].includes(productId(product));
    const low = product.onHand <= threshold;
    return [
      ...(low
        ? [
            {
              product,
              threshold,
              type: "Low stock",
              detail: `${product.onHand} of ${threshold} ${product.unit}`,
            },
          ]
        : []),
      ...(nearingExpiry
        ? [
            {
              product,
              threshold,
              type: "Nearing expiry",
              detail: product.expiry,
            },
          ]
        : []),
    ];
  });
}

type StockAlert = ReturnType<typeof getAlerts>[number];
const alertKey = (alert: StockAlert) => `${alert.product.code}:${alert.type}`;

function ProductDetails({
  alert,
  close,
}: {
  alert: StockAlert;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { product, threshold, type } = alert;

  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    heading.current?.focus();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="stock-dialog"
      aria-labelledby="stock-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <button
        className="stock-close"
        type="button"
        aria-label="Close product details"
        onClick={close}
      >
        <img src={closeIcon} alt="" />
      </button>
      <h2 ref={heading} id="stock-dialog-title" tabIndex={-1}>
        Product details
      </h2>
      <p className="stock-dialog-product">
        <strong>{product.name}</strong>
        <span className="stock-alert-type">{type}</span>
      </p>
      <dl>
        <div>
          <dt>On hand</dt>
          <dd>
            {product.onHand} {product.unit}
          </dd>
        </div>
        <div>
          <dt>Low-stock threshold</dt>
          <dd>
            {threshold} {product.unit}
          </dd>
        </div>
        <div>
          <dt>Expiry date</dt>
          <dd>{product.expiry}</dd>
        </div>
      </dl>
      <footer>
        <button type="button" onClick={close}>
          Back
        </button>
      </footer>
    </dialog>
  );
}

export default function OwnerStockAlertsPage() {
  const [alerts] = useState(getAlerts);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState("");
  const [openAlert, setOpenAlert] = useState<StockAlert>();
  const details = useRef<HTMLElement>(null);
  const term = query.trim().toLowerCase();
  const results = alerts.filter((alert) =>
    [alert.product.name, alert.type].some((value) =>
      value.toLowerCase().includes(term),
    ),
  );
  const selected =
    results.find((alert) => alertKey(alert) === selection) ?? results[0];

  function selectAlert(alert: StockAlert) {
    setSelection(alertKey(alert));
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar activePage="stock-alerts" />
      <main className="owner-main">
        <header className="owner-heading">
          <h1>Stock Alerts</h1>
        </header>
        <div className="transaction-columns stock-columns">
          <section
            className="transaction-ledger"
            aria-labelledby="stock-alerts-title"
          >
            <h2 id="stock-alerts-title">Stock alerts</h2>
            <SearchField
              className="transaction-search"
              placeholder="Search by product or alert type"
              value={query}
              onChange={setQuery}
            />
            <table className="transaction-table stock-table">
              <thead>
                <tr>
                  {["Product", "Alert", "Detail"].map((label) => (
                    <th scope="col" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.map((alert) => (
                  <tr key={alertKey(alert)} onClick={() => selectAlert(alert)}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-controls="stock-details"
                        aria-label={`${alert.product.name}: ${alert.type}`}
                        aria-pressed={selected === alert}
                        onClick={(event) => {
                          event.stopPropagation();
                          selectAlert(alert);
                        }}
                      >
                        {alert.product.name}
                      </button>
                    </th>
                    <td>
                      <span className="stock-alert-type">{alert.type}</span>
                    </td>
                    <td>{alert.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {results.length === 0 && (
              <p className="transaction-empty" role="status">
                No matching stock alerts.
              </p>
            )}
          </section>
          <aside
            className="transaction-details stock-details"
            id="stock-details"
            ref={details}
            tabIndex={-1}
            aria-labelledby="stock-details-title"
          >
            <h2 id="stock-details-title">Alert details</h2>
            {selected ? (
              <>
                <h3>{selected.product.name}</h3>
                <p className="transaction-meta">{selected.type}</p>
                <dl className="transaction-breakdown">
                  <div>
                    <dt>On hand</dt>
                    <dd>
                      {selected.product.onHand} {selected.product.unit}
                    </dd>
                  </div>
                  {selected.type === "Low stock" ? (
                    <div>
                      <dt>Warning level</dt>
                      <dd>
                        {selected.threshold} {selected.product.unit}
                      </dd>
                    </div>
                  ) : (
                    <div>
                      <dt>Expiry date</dt>
                      <dd>{selected.product.expiry}</dd>
                    </div>
                  )}
                </dl>
                <button
                  className="stock-open"
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setOpenAlert(selected)}
                >
                  Open product
                </button>
              </>
            ) : (
              <p className="transaction-empty">No alert selected.</p>
            )}
          </aside>
        </div>
        {openAlert && (
          <ProductDetails
            alert={openAlert}
            close={() => setOpenAlert(undefined)}
          />
        )}
      </main>
    </div>
  );
}
