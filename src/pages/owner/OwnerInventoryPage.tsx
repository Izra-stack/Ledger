import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import StockMovementHistory from "../../components/inventory/StockMovementHistory";
import InventoryThresholdDialog from "../../components/inventory/InventoryThresholdDialog";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import StatusFilter from "../../components/ui/StatusFilter";
import SearchField from "../../components/ui/SearchField";
import { searchInventory, type InventoryProduct } from "../../data/inventory";
import "../../styles/OwnerInventory.css";

const statusLabels = {
  low: "Low stock",
  near: "Near threshold",
  healthy: "In stock",
} as const;

const statusOptions = ["All status", ...Object.values(statusLabels)] as const;

function stockStatus(onHand: number, threshold: number) {
  return onHand <= threshold ? "low" : onHand <= threshold * 1.25 ? "near" : "healthy";
}

function StockStatus({
  product,
  threshold,
}: {
  product: InventoryProduct;
  threshold: number;
}) {
  const status = stockStatus(product.onHand, threshold);
  return <span className={`stock-status ${status}`}>{statusLabels[status]}</span>;
}

export default function OwnerInventoryPage() {
  const [inventory, setInventory] = useState<InventoryProduct[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof statusOptions)[number]>("All status");
  const [selection, setSelection] = useState("");
  const [thresholdOpen, setThresholdOpen] = useState(false);
  const thresholdTrigger = useRef<HTMLButtonElement>(null);
  const details = useRef<HTMLElement>(null);

  async function reload(focusCode?: string) {
    try {
      const res = await apiFetch<{ products: InventoryProduct[] }>("/api/products");
      setInventory(res.products);
      if (focusCode) setSelection(focusCode);
      else if (res.products[0] && !selection) setSelection(res.products[0].code);
    } catch {
      /* Keep current view on fetch failure. */
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const thresholdOf = (product: InventoryProduct) => product.threshold;
  const results = searchInventory(inventory, query).filter(
    (product) =>
      filter === "All status" ||
      statusLabels[stockStatus(product.onHand, thresholdOf(product))] === filter,
  );
  const selected = results.find((product) => product.code === selection) ?? results[0];

  function selectProduct(product: InventoryProduct) {
    setSelection(product.code);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  function closeThreshold() {
    setThresholdOpen(false);
    requestAnimationFrame(() => thresholdTrigger.current?.focus());
  }

  async function saveThreshold(product: InventoryProduct, value: number) {
    if (!Number.isSafeInteger(value) || value < 0 || !product.id) return;
    await apiFetch(`/api/products/${product.id}/threshold`, {
      method: "PATCH",
      body: JSON.stringify({ threshold: value }),
    });
    setQuery("");
    setFilter("All status");
    closeThreshold();
    await reload(product.code);
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar activePage="inventory" />
      <main className="owner-main inventory-main">
        <header className="owner-heading inventory-heading">
          <h1>Inventory Monitoring</h1>
          <button
            type="button"
            className="threshold-trigger owner-action-button"
            ref={thresholdTrigger}
            aria-haspopup="dialog"
            onClick={() => setThresholdOpen(true)}
          >
            Set threshold
          </button>
        </header>
        <div className="inventory-columns">
          <section
            className="inventory-overview"
            aria-labelledby="inventory-title"
          >
            <h2 id="inventory-title">Inventory overview</h2>
            <div className="status-filter-toolbar">
              <SearchField
                className="inventory-search"
                placeholder="Search by name or product code"
                value={query}
                onChange={setQuery}
              />
              <StatusFilter
                value={filter}
                options={statusOptions}
                change={setFilter}
                label="Filter inventory by status"
              />
            </div>
            <div className="inventory-table-wrap">
              <table className="inventory-table">
                <thead>
                  <tr>
                    {["Product", "On hand", "Warn at", "Expiry", "Status"].map(
                      (h) => (
                        <th scope="col" key={h}>
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {results.map((p) => (
                    <tr key={p.code} onClick={() => selectProduct(p)}>
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={selected?.code === p.code}
                          aria-controls="inventory-details"
                          onClick={(e) => {
                            e.stopPropagation();
                            selectProduct(p);
                          }}
                        >
                          {p.name}
                        </button>
                      </th>
                      <td>
                        {p.onHand} {p.unit}
                      </td>
                      <td>
                        {thresholdOf(p)} {p.unit}
                      </td>
                      <td>{p.expiry}</td>
                      <td>
                        <StockStatus product={p} threshold={thresholdOf(p)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!results.length && (
              <p className="inventory-empty">
                {inventory.length === 0
                  ? "No products found."
                  : "No products match the current filters."}
              </p>
            )}
            <p className="inventory-count" role="status">
              {results.length} {results.length === 1 ? "product" : "products"}
            </p>
          </section>
          <aside
            id="inventory-details"
            ref={details}
            tabIndex={-1}
            className="inventory-details"
            aria-labelledby="details-heading"
          >
            <h2 id="details-heading">Product details</h2>
            {selected ? (
              <>
                <div className="inventory-product-name">
                  <h3>{selected.name}</h3>
                  <StockStatus
                    product={selected}
                    threshold={thresholdOf(selected)}
                  />
                </div>
                <p className="inventory-code">{selected.code}</p>
                <dl className="inventory-quantities">
                  <div>
                    <dt>On hand</dt>
                    <dd>
                      {selected.onHand} {selected.unit}
                    </dd>
                  </div>
                  <div>
                    <dt>Low-stock threshold</dt>
                    <dd>
                      {thresholdOf(selected)} {selected.unit}
                    </dd>
                  </div>
                </dl>
                <dl className="inventory-expiry">
                  <dt>Expiry date</dt>
                  <dd>{selected.expiry}</dd>
                </dl>
                <StockMovementHistory product={selected} title="Stock movement history" />
              </>
            ) : (
              <p className="inventory-empty">No product selected.</p>
            )}
          </aside>
        </div>
        {thresholdOpen && (
          <InventoryThresholdDialog
            products={inventory}
            thresholdOf={thresholdOf}
            onClose={closeThreshold}
            onSave={(product, value) => void saveThreshold(product, value)}
          />
        )}
      </main>
    </div>
  );
}
