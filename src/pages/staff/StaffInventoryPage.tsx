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
  displayInventoryDate,
  type InventoryProduct,
} from "../../data/inventory";
import addIcon from "../../assets/icons/add.svg";
import "../../styles/OwnerInventory.css";
import "../../styles/StaffInventory.css";

export default function StaffInventoryPage() {
  const [products, setProducts] = useState<(InventoryProduct & { saving?: boolean })[]>([]);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState("");
  const [action, setAction] = useState<InventoryAction>();
  const [savingProduct, setSavingProduct] = useState(false);
  const [saveError, setSaveError] = useState("");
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

  async function addProduct(fields: {
    name: string;
    code: string;
    unit: string;
    unitPrice: number;
    expiry: string | null;
  }) {
    const temporaryId = `pending-${Date.now()}`;
    const pending: InventoryProduct & { saving?: boolean } = {
      ...fields,
      id: temporaryId,
      expiry: fields.expiry ? displayInventoryDate(fields.expiry) : "—",
      onHand: 0,
      threshold: 0,
      saving: true,
    };
    setSaveError("");
    setSavingProduct(true);
    setAction(undefined);
    setQuery("");
    setProducts((current) => [pending, ...current]);
    setSelection(temporaryId);

    try {
      const res = await apiFetch<{ product: InventoryProduct }>("/api/products", {
        method: "POST",
        body: JSON.stringify(fields),
      });
      setProducts((current) =>
        current.map((item) => item.id === temporaryId ? res.product : item),
      );
      setSelection(productId(res.product));
    } catch (err) {
      setProducts((current) => current.filter((item) => item.id !== temporaryId));
      setSelection("");
      setSaveError(err instanceof Error ? err.message : "Could not save the product.");
    } finally {
      setSavingProduct(false);
    }
  }

  async function recordMovement(
    product: InventoryProduct,
    movementAction: "in" | "out" | "adjust",
    quantity: number,
    reason: string,
  ) {
    if (!product.id) return;
    const id = product.id;
    const before = product.onHand;
    const after = movementAction === "in"
      ? before + quantity
      : movementAction === "out"
        ? before - quantity
        : quantity;
    const movementId = `pending-${Date.now()}`;
    const kind = movementAction === "in"
      ? "Stock in"
      : movementAction === "out"
        ? "Stock out"
        : "Stock adjustment";
    const optimisticMovement = {
      id: movementId,
      date: displayInventoryDate(new Date().toISOString().slice(0, 10)),
      change: after - before,
      kind,
      reason,
    };

    setSaveError("");
    setAction(undefined);
    setProducts((current) => current.map((item) =>
      productId(item) === id
        ? { ...item, onHand: after, saving: true, movements: [optimisticMovement, ...(item.movements ?? [])] }
        : item,
    ));

    try {
      const res = await apiFetch<{ onHand: number }>(`/api/products/${id}/movements`, {
        method: "POST",
        body: JSON.stringify({ action: movementAction, quantity, reason }),
      });
      setProducts((current) => current.map((item) => {
        if (productId(item) !== id) return item;
        const savedProduct = { ...item } as InventoryProduct & { saving?: boolean };
        delete savedProduct.saving;
        return { ...savedProduct, onHand: res.onHand };
      }));
    } catch (err) {
      setProducts((current) => current.map((item) => {
        if (productId(item) !== id) return item;
        const savedProduct = { ...item } as InventoryProduct & { saving?: boolean };
        delete savedProduct.saving;
        return {
          ...savedProduct,
          onHand: before,
          movements: savedProduct.movements?.filter((movement) => movement.id !== movementId),
        };
      }));
      setSaveError(err instanceof Error ? err.message : "Could not update stock.");
    }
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
            disabled={savingProduct}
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
            {saveError && <p className="inventory-save-error" role="alert">{saveError}</p>}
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
                          {Boolean("saving" in product && product.saving) && (
                            <span className="inventory-saving" role="status">
                              <span className="inventory-saving-spinner" aria-hidden="true" />
                              Saving…
                            </span>
                          )}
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
                      {Boolean("saving" in selected && selected.saving) && (
                        <span className="inventory-saving" role="status">
                          <span className="inventory-saving-spinner" aria-hidden="true" />
                          Saving…
                        </span>
                      )}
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
                      disabled={Boolean("saving" in selected && selected.saving)}
                      onClick={() => setAction("in")}
                      aria-haspopup="dialog"
                    >
                      Record stock in
                    </button>
                    <button
                      type="button"
                      disabled={Boolean("saving" in selected && selected.saving)}
                      onClick={() => setAction("out")}
                      aria-haspopup="dialog"
                    >
                      Record stock out
                    </button>
                    <button
                      type="button"
                      disabled={Boolean("saving" in selected && selected.saving)}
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
            addProduct={(fields) => void addProduct(fields)}
            recordMovement={(product, movementAction, quantity, reason) =>
              void recordMovement(product, movementAction, quantity, reason)
            }
          />
        )}
      </main>
    </div>
  );
}
