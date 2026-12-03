import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import RegisterFarmerDialog from "../../components/farmers/RegisterFarmerDialog";
import { SalesDialog, Summary } from "../../components/ui/SalesDialog";
import type { Farmer } from "../../data/farmers";
import { productId, searchInventory, type InventoryProduct } from "../../data/inventory";
import type { CartItem, SaleReceipt } from "../../data/transactions";
import "../../styles/OwnerFarmerRecords.css";
import "../../styles/OwnerTransactions.css";
import "../../styles/StaffSales.css";

type Step =
  | "quantity"
  | "farmer"
  | "register"
  | "payment"
  | "review"
  | "receipt";
const money = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const peso = (cents: number) => money.format(cents / 100);
const priceOf = (product: InventoryProduct) =>
  product.unitPrice === undefined
    ? undefined
    : Math.round(product.unitPrice * 100);
const statusOf = (paid: number, total: number) =>
  paid === 0 && total > 0
    ? "On credit"
    : paid === total
      ? "Paid in full"
      : "Partially paid";

export default function StaffSalesPage() {
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [farmerId, setFarmerId] = useState("");
  const [candidate, setCandidate] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [farmerQuery, setFarmerQuery] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [item, setItem] = useState<InventoryProduct>();
  const [quantity, setQuantity] = useState("1");
  const [payment, setPayment] = useState("");
  const [step, setStep] = useState<Step>();
  const [receipt, setReceipt] = useState<SaleReceipt>();
  const [error, setError] = useState("");
  const [savingSale, setSavingSale] = useState(false);
  const checkout = useRef<HTMLButtonElement>(null);

  async function reloadData() {
    try {
      const [prodRes, farmerRes] = await Promise.all([
        apiFetch<{ products: InventoryProduct[] }>("/api/products"),
        apiFetch<{ farmers: Farmer[] }>("/api/farmers"),
      ]);
      setProducts(prodRes.products);
      setFarmers(farmerRes.farmers);
    } catch {
      /* Keep current view on transient fetch error. */
    }
  }

  useEffect(() => {
    void reloadData();
  }, []);

  const farmer = farmers.find((record) => record.id === farmerId);
  const lines: CartItem[] = products.flatMap((product) => {
    const id = productId(product);
    const price = priceOf(product);
    return cart[id] && price !== undefined
      ? [
          {
            id,
            name: product.name,
            unit: product.unit,
            quantity: cart[id],
            price,
          },
        ]
      : [];
  });
  const total = lines.reduce(
    (sum, line) => sum + line.quantity * line.price,
    0,
  );
  const paid = Math.round(Number(payment || 0) * 100);
  const status = statusOf(paid, total);
  const subtitle = `${farmer?.name ?? ""} · ${lines.map((line) => `${line.quantity} ${line.unit} of ${line.name}`).join(", ")}`;
  const results = searchInventory(products, productQuery);
  const farmerTerm = farmerQuery.trim().toLowerCase();
  const matchingFarmers = farmers.filter((record) =>
    [record.name, record.contact].some((value) =>
      value.toLowerCase().includes(farmerTerm),
    ),
  );
  const candidateFarmer = matchingFarmers.find(
    (record) => record.id === candidate,
  );
  const paymentRows: [string, string][] = [
    ["Sale total", peso(total)],
    ["Amount paid today", peso(paid)],
    ["Remaining balance", peso(total - paid)],
    ["Payment status", status],
  ];

  function changeQuantity(id: string, count: number) {
    const product = products.find((record) => productId(record) === id);
    if (
      !product ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      count > product.onHand
    )
      return;
    setCart((current) => ({ ...current, [id]: count }));
  }

  function chooseFarmer(id: string) {
    setFarmerId(id);
    setStep(undefined);
  }

  function beginFarmerSelection() {
    setCandidate(farmerId);
    setFarmerQuery("");
    setStep("farmer");
  }

  async function finishSale() {
    if (!farmer || !lines.length || savingSale) return;
    setSavingSale(true);
    try {
      const res = await apiFetch<{ receipt: SaleReceipt }>("/api/sales", {
        method: "POST",
        body: JSON.stringify({
          farmerId: farmer.id,
          items: lines.map((line) => ({
            productId: line.id,
            quantity: line.quantity,
          })),
          paidCents: paid,
        }),
      });
      setReceipt(res.receipt);
      setProducts((current) => current.map((product) => {
        const sold = res.receipt.lines.find((line) => line.id === product.id);
        return sold ? { ...product, onHand: Math.max(0, product.onHand - sold.quantity) } : product;
      }));
      setStep("receipt");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The sale could not be saved.",
      );
    } finally {
      setSavingSale(false);
    }
  }

  function resetSale() {
    setReceipt(undefined);
    setCart({});
    setFarmerId("");
    setPayment("");
    setError("");
    setStep(undefined);
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>(".pos-products input")?.focus(),
    );
  }

  function closeDialog() {
    if (savingSale) return;
    if (step === "receipt") resetSale();
    else setStep(undefined);
  }

  const receiptStatus = receipt && statusOf(receipt.paid, receipt.total);
  return (
    <div className="owner-dashboard">
      <OwnerSidebar role="staff" activePage="sales" />
      <main className="owner-main pos-page">
        <header className="owner-heading">
          <h1>POS / Sales</h1>
        </header>
        <div className="transaction-columns">
          <section
            className="transaction-ledger pos-products"
            aria-labelledby="pos-products-title"
          >
            <h2 id="pos-products-title">Products</h2>
            <SearchField
              className="transaction-search"
              placeholder="Search products"
              value={productQuery}
              onChange={setProductQuery}
            />
            <div className="transaction-table-wrap">
              <table className="transaction-table pos-table">
                <thead>
                  <tr>
                    {["Product", "Price", "Available"].map((label) => (
                      <th scope="col" key={label}>
                        {label}
                      </th>
                    ))}
                    <th scope="col" aria-label="Cart action" />
                  </tr>
                </thead>
                <tbody>
                  {results.map((product) => {
                    const price = priceOf(product);
                    const available =
                      product.onHand - (cart[productId(product)] ?? 0);
                    return (
                      <tr key={productId(product)}>
                        <th scope="row">{product.name}</th>
                        <td>
                          {price === undefined ? "No price" : peso(price)}
                        </td>
                        <td>
                          {product.onHand} {product.unit}
                        </td>
                        <td>
                          <button
                            type="button"
                            aria-label={`Add ${product.name}`}
                            disabled={available <= 0 || price === undefined}
                            onClick={() => {
                              setItem(product);
                              setQuantity("1");
                              setStep("quantity");
                            }}
                          >
                            Add
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!results.length && (
              <p className="pos-empty" role="status">
                No products match your search.
              </p>
            )}
          </section>
          <aside
            className="transaction-details pos-cart"
            aria-labelledby="pos-cart-title"
          >
            <h2 id="pos-cart-title">Current sale</h2>
            <div className="pos-customer">
              <div>
                <strong>Farmer</strong>
                <p>{farmer?.name ?? "No farmer selected"}</p>
              </div>
              <button type="button" onClick={beginFarmerSelection}>
                {farmer ? "Change farmer" : "Select farmer"}
              </button>
            </div>
            <ul>
              {lines.map((line) => {
                const product = products.find(
                  (record) => productId(record) === line.id,
                )!;
                return (
                  <li key={line.id}>
                    <div>
                      <strong>{line.name}</strong>
                      <p>{peso(line.price)} per unit</p>
                    </div>
                    <div className="pos-line-actions">
                      <button
                        type="button"
                        aria-label={`Decrease ${line.name} quantity`}
                        onClick={() =>
                          changeQuantity(line.id, line.quantity - 1)
                        }
                      >
                        −
                      </button>
                      <span>{line.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Increase ${line.name} quantity`}
                        disabled={line.quantity >= product.onHand}
                        onClick={() =>
                          changeQuantity(line.id, line.quantity + 1)
                        }
                      >
                        +
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${line.name}`}
                        onClick={() => changeQuantity(line.id, 0)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {!lines.length && (
              <p className="pos-empty">Add products to start the sale.</p>
            )}
            <div className="pos-total">
              <strong>Sale total</strong>
              <strong aria-live="polite">{peso(total)}</strong>
            </div>
            <button
              type="button"
              ref={checkout}
              className="pos-primary"
              disabled={!farmer || !lines.length}
              onClick={() => {
                setError("");
                setStep("payment");
              }}
            >
              Continue to payment
            </button>
          </aside>
        </div>

        {step === "quantity" && item && (
          <SalesDialog
            title="Add product to cart"
            subtitle={`${item.name} · ${peso(priceOf(item) ?? 0)} per unit`}
            onClose={closeDialog}
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const id = productId(item);
                changeQuantity(id, (cart[id] ?? 0) + Number(quantity));
                closeDialog();
              }}
            >
              <label>
                Quantity
                <input
                  type="number"
                  min="1"
                  step="1"
                  max={item.onHand - (cart[productId(item)] ?? 0)}
                  required
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </label>
              <Summary
                rows={[
                  [
                    "Subtotal",
                    peso((priceOf(item) ?? 0) * Number(quantity || 0)),
                  ],
                ]}
              />
              <footer>
                <button className="pos-primary" type="submit">
                  Add to cart
                </button>
              </footer>
            </form>
          </SalesDialog>
        )}

        {step === "farmer" && (
          <SalesDialog
            title="Select farmer"
            subtitle="Search for a registered farmer."
            onClose={closeDialog}
          >
            <SearchField
              className="transaction-search"
              placeholder="Search by farmer name or contact number"
              value={farmerQuery}
              onChange={(value) => {
                setFarmerQuery(value);
                setCandidate("");
              }}
            />
            <ul className="pos-farmer-list">
              {matchingFarmers.map((record) => (
                <li key={record.id}>
                  <button
                    type="button"
                    aria-pressed={candidate === record.id}
                    onClick={() => setCandidate(record.id)}
                  >
                    <span>{record.name}</span>
                    <span>{record.contact}</span>
                  </button>
                </li>
              ))}
            </ul>
            {!matchingFarmers.length && (
              <p role="status">No matching farmers.</p>
            )}
            <footer>
              <button type="button" onClick={() => setStep("register")}>
                Register farmer
              </button>
              <button
                type="button"
                className="pos-primary"
                disabled={!candidateFarmer}
                onClick={() => chooseFarmer(candidate)}
              >
                Select farmer
              </button>
            </footer>
          </SalesDialog>
        )}

        {step === "register" && (
          <RegisterFarmerDialog
            farmers={farmers}
            onClose={() => setStep("farmer")}
            onUseExisting={chooseFarmer}
            onSave={async (fields) => {
              const res = await apiFetch<{ farmer: Farmer }>("/api/farmers", {
                method: "POST",
                body: JSON.stringify(fields),
              });
              await reloadData();
              chooseFarmer(res.farmer.id);
              requestAnimationFrame(() => checkout.current?.focus());
            }}
          />
        )}

        {(step === "payment" || step === "review") && (
          <SalesDialog
            title={
              step === "payment"
                ? "Enter payment"
                : status === "On credit"
                  ? "Complete this sale on credit?"
                  : status === "Paid in full"
                    ? "Confirm full payment?"
                    : "Confirm this partial payment?"
            }
            subtitle={subtitle}
            onClose={closeDialog}
          >
            {step === "payment" ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  setStep("review");
                }}
              >
                <Summary rows={[paymentRows[0]]} />
                <label>
                  Amount paid today
                  <input
                    type="number"
                    min="0"
                    max={total / 100}
                    step="0.01"
                    value={payment}
                    onChange={(event) => setPayment(event.target.value)}
                  />
                </label>
                <Summary rows={paymentRows.slice(2)} />
                <p className="pos-help">
                  Leave blank or enter ₱0 if no payment is made today.
                </p>
                <footer>
                  <button type="submit" className="pos-primary">
                    Review sale
                  </button>
                </footer>
              </form>
            ) : (
              <>
                <Summary rows={paymentRows} />
                {status === "On credit" && (
                  <p className="pos-help">
                    The full amount will be added to the farmer’s balance.
                  </p>
                )}
                {error && <p role="alert">{error}</p>}
                <footer>
                  <button
                    type="button"
                    disabled={savingSale}
                    onClick={() => {
                      setError("");
                      setStep("payment");
                    }}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="pos-primary"
                    disabled={savingSale}
                    onClick={() => void finishSale()}
                  >
                    {savingSale
                      ? "Saving sale…"
                      : status === "On credit"
                      ? "Complete credit sale"
                      : "Complete sale"}
                  </button>
                </footer>
              </>
            )}
          </SalesDialog>
        )}

        {step === "receipt" && receipt && (
          <SalesDialog
            title={
              receiptStatus === "Partially paid"
                ? "Sale recorded"
                : `Sale recorded · ${receiptStatus}`
            }
            subtitle={`Receipt #${receipt.reference} · ${receipt.farmer} · ${new Intl.DateTimeFormat(
              "en-GB",
              {
                day: "2-digit",
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              },
            ).format(new Date(receipt.date))}`}
            onClose={closeDialog}
          >
            <div className="pos-print-receipt">
              <Summary
                rows={[
                  ...receipt.lines.map((line, index): [string, string] => [
                    receipt.lines.length === 1
                      ? "Product"
                      : `Product ${index + 1}`,
                    `${line.name} · ${line.quantity} ${line.unit} × ${peso(line.price)}`,
                  ]),
                  ["Sale total", peso(receipt.total)],
                  ["Amount paid today", peso(receipt.paid)],
                  [
                    "Remaining balance",
                    `${peso(receipt.total - receipt.paid)} · ${receiptStatus}`,
                  ],
                ]}
              />
            </div>
            <footer>
              <button type="button" onClick={resetSale}>
                New sale
              </button>
              <button
                type="button"
                className="pos-primary"
                onClick={() => window.print()}
              >
                Print receipt
              </button>
            </footer>
          </SalesDialog>
        )}
      </main>
    </div>
  );
}
