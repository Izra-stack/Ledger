import { useEffect, useRef, useState, type FormEvent } from "react";
import closeIcon from "../../assets/icons/Close.svg";
import type { InventoryProduct } from "../../data/inventory";
import SearchField from "../ui/SearchField";
import "../../styles/InventoryThresholdDialog.css";

type Props = {
  products: InventoryProduct[];
  thresholdOf: (product: InventoryProduct) => number;
  onClose: () => void;
  onSave: (product: InventoryProduct, threshold: number) => void;
};

const titles = {
  choose: "Choose a product",
  edit: "Set low-stock threshold",
  confirm: "Save this low-stock threshold?",
};

export default function InventoryThresholdDialog({
  products,
  thresholdOf,
  onClose,
  onSave,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<keyof typeof titles>("choose");
  const [product, setProduct] = useState<InventoryProduct>();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const term = query.trim().toLowerCase();
  const results = products.filter((item) =>
    [item.name, item.code].some((value) => value.toLowerCase().includes(term)),
  );

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (step === "edit") {
      field.current?.focus();
      field.current?.select();
    } else {
      heading.current?.focus();
    }
  }, [step]);

  function choose(item: InventoryProduct) {
    setProduct(item);
    setDraft(String(thresholdOf(item)));
    setStep("edit");
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStep("confirm");
  }

  return (
    <dialog
      ref={dialog}
      className={`threshold-dialog threshold-dialog--${step}`}
      aria-labelledby="threshold-title"
      aria-describedby="threshold-description"
      onCancel={onClose}
    >
      <button
        type="button"
        className="threshold-close"
        aria-label="Close threshold dialog"
        onClick={onClose}
      >
        <img src={closeIcon} alt="" />
      </button>
      <h2 id="threshold-title" ref={heading} tabIndex={-1}>
        {titles[step]}
      </h2>
      <p id="threshold-description" className="threshold-description">
        {step === "choose"
          ? "Select a product to change its low-stock warning level."
          : product &&
            `${product.name} · ${product.onHand} ${product.unit} on hand`}
      </p>

      {step === "choose" && (
        <>
          <SearchField
            className="inventory-search threshold-search"
            placeholder="Search by product name or code"
            value={query}
            onChange={setQuery}
          />
          <div className="threshold-products">
            <table aria-label="Products and their current warning levels">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">On hand</th>
                  <th scope="col">Warn at</th>
                  <th scope="col" aria-label="Choose" />
                </tr>
              </thead>
              <tbody>
                {results.map((item) => (
                  <tr key={item.code} onClick={() => choose(item)}>
                    <th scope="row">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          choose(item);
                        }}
                      >
                        {item.name}
                      </button>
                    </th>
                    <td>
                      {item.onHand} {item.unit}
                    </td>
                    <td>
                      {thresholdOf(item)} {item.unit}
                    </td>
                    <td aria-hidden="true">›</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!results.length && (
              <p role="status" className="threshold-empty">
                No products match your search.
              </p>
            )}
          </div>
          <footer>
            <button type="button" onClick={onClose}>
              Cancel
            </button>
          </footer>
        </>
      )}

      {step === "edit" && product && (
        <form onSubmit={review}>
          <label className="threshold-label" htmlFor="threshold-value">
            Warn when stock reaches this amount or fewer
          </label>
          <div className="threshold-input">
            <input
              ref={field}
              id="threshold-value"
              type="number"
              min="0"
              step="1"
              max={Number.MAX_SAFE_INTEGER}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              required
            />
            <span aria-hidden="true">{product.unit}</span>
          </div>
          <p className="threshold-current">
            Current warning level: {thresholdOf(product)} {product.unit}
          </p>
          <footer>
            <button type="button" onClick={() => setStep("choose")}>
              Back to products
            </button>
            <button type="submit" className="threshold-primary">
              Save threshold
            </button>
          </footer>
        </form>
      )}

      {step === "confirm" && product && (
        <>
          <dl className="threshold-summary">
            <div>
              <dt>Current warning level</dt>
              <dd>
                {thresholdOf(product)} {product.unit}
              </dd>
            </div>
            <div>
              <dt>New warning level</dt>
              <dd>
                {Number(draft)} {product.unit}
              </dd>
            </div>
          </dl>
          <p className="threshold-note">
            A low-stock alert will appear at this stock level.
          </p>
          <footer>
            <button type="button" onClick={() => setStep("edit")}>
              Back
            </button>
            <button
              type="button"
              className="threshold-primary"
              onClick={() => onSave(product, Number(draft))}
            >
              Save threshold
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}
