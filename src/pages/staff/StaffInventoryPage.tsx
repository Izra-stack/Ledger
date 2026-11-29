import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import StaffInventoryDialog, {
  type InventoryAction,
} from "../../components/inventory/StaffInventoryDialog";
import StockMovementHistory from "../../components/inventory/StockMovementHistory";
import {
  productId,
  searchInventory,
  type InventoryProduct,
} from "../../data/inventory";
import addIcon from "../../assets/icons/add.svg";
import "../../styles/OwnerInventory.css";
import "../../styles/StaffInventory.css";

export default function StaffInventoryPage() {
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState("");
  const [action, setAction] = useState<InventoryAction>();
  const details = useRef<HTMLElement>(null);

  async function reload(focusId?: string) {
    try {
      const res = await apiFetch<{ products: InventoryProduct[] }>("/api/products");
      setProducts(res.products);
      if (focusId) {
        setQuery("");
        setSelection(focusId);
      } else if (res.products[0] && !selection) {
        setSelection(productId(res.products[0]));
      }
    } catch {
      /* Keep current list on transient error. */
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const results = searchInventory(products, query);
  const selected =
    results.find((product) => productId(product) === selection) ?? results[0];

  function showProduct(product: InventoryProduct) {
    setQuery("");
    setSelection(productId(product));
    setAction(undefined);
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar role="staff" activePage="inventory" />
      <main className="owner-main staff-inventory">
        <header className="owner-heading inventory-heading">
          <h1>Inventory Management</h1>
          <button
            type="button"
            className="owner-action-button staff-add-product"
            aria-haspopup="dialog"
            onClick={() => setAction("add")}
          >
            <img src={addIcon} alt="" />
            Add product
          </button>
        </header>
        <div className="inventory-columns">
          <section
            className="inventory-overview"
            aria-labelledby="staff-inventory-title"
          >
            <h2 id="staff-inventory-title">Product directory</h2>
            <SearchField
              className="inventory-search"
              placeholder="Search by name or product code"
              value={query}
              onChange={setQuery}
            />
            <div
              className="inventory-table-wrap"
              role="region"
              aria-label="Product directory table"
              tabIndex={0}
            >
              <table className="inventory-table staff-product-table">
                <thead>
                  <tr>
                    {["Product", "Code", "On hand", "Expiry"].map((label) => (
                      <th scope="col" key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {results.map((product) => (
                    <tr
                      key={productId(product)}
                      onClick={() => {
                        setSelection(productId(product));
                        if (window.matchMedia("(max-width: 1050px)").matches)
                          details.current?.focus();
                      }}
                    >
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={product === selected}
                          aria-controls="staff-product-details"
                        >
                          {product.name}
                        </button>
                      </th>
                      <td>{product.code}</td>
                      <td>
                        <strong>
                          {product.onHand} {product.unit}
                        </strong>
                      </td>
                      <td>{product.expiry}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!results.length && (
              <p className="inventory-empty">No products match your search.</p>
            )}
            <p className="inventory-count" role="status">
              {results.length} {results.length === 1 ? "product" : "products"}
            </p>
          </section>
          <aside
            className="inventory-details"
            id="staff-product-details"
            ref={details}
            tabIndex={-1}
            aria-labelledby="staff-details-title"
          >
            <h2 id="staff-details-title">Product details</h2>
            {selected ? (
              <>
                <div className="inventory-product-name">
                  <div>
                    <h3>{selected.name}</h3>
                    <p className="inventory-code">{selected.code}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAction("edit")}
                    aria-haspopup="dialog"
                  >
                    Edit product
                  </button>
                </div>
                <dl className="inventory-quantities">
                  <div>
                    <dt>On hand</dt>
                    <dd>
                      {selected.onHand} {selected.unit}
                    </dd>
                  </div>
                  <div>
                    <dt>Expiry</dt>
                    <dd className="staff-product-expiry">{selected.expiry}</dd>
                  </div>
                </dl>
                <section className="inventory-history staff-stock-actions">
                  <h3>Stock movement</h3>
                  <div>
                    <button
                      type="button"
                      className="staff-stock-primary"
                      onClick={() => setAction("in")}
                      aria-haspopup="dialog"
                    >
                      Record stock in
                    </button>
                    <button
                      type="button"
                      onClick={() => setAction("out")}
                      aria-haspopup="dialog"
                    >
                      Record stock out
                    </button>
                    <button
                      type="button"
                      onClick={() => setAction("adjust")}
                      aria-haspopup="dialog"
                    >
                      Adjust stock
                    </button>
                  </div>
                </section>
                <StockMovementHistory
                  product={selected}
                  title="Recent stock movements"
                />
              </>
            ) : (
              <p className="inventory-empty">No product selected.</p>
            )}
          </aside>
        </div>
        {action && (
          <StaffInventoryDialog
            action={action}
            product={action === "add" ? undefined : selected}
            products={products}
            close={() => setAction(undefined)}
            saved={(focusId) => {
              setAction(undefined);
              void reload(focusId);
            }}
            select={showProduct}
          />
        )}
      </main>
    </div>
  );
}
