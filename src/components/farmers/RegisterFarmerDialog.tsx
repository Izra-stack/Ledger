import { useEffect, useRef, useState, type FormEvent } from "react";
import closeIcon from "../../assets/icons/Close.svg";
import type { Farmer, Registration } from "../../data/farmers";

type Props = {
  farmer?: Farmer;
  farmers: Farmer[];
  onClose: () => void;
  onSave: (fields: Registration, id?: string) => Promise<void>;
  onUseExisting: (id: string) => void;
};

const fields = [
  {
    key: "name",
    label: "Full name",
    placeholder: "Enter full name",
    autoComplete: "name",
  },
  {
    key: "contact",
    label: "Contact number",
    placeholder: "Enter mobile number",
    autoComplete: "tel",
  },
  {
    key: "address",
    label: "Address",
    placeholder: "Enter address",
    autoComplete: "street-address",
  },
] as const;

const normalizeName = (value: string) =>
  value.trim().toLowerCase().replace(/\s+/g, " ");
const normalizeContact = (value: string) =>
  value.replace(/[\s()+-]/g, "").replace(/^63(?=9\d{9}$)/, "0");

export default function RegisterFarmerDialog({
  farmer,
  farmers,
  onClose,
  onSave,
  onUseExisting,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<"form" | "duplicate" | "confirm">("form");
  const [draft, setDraft] = useState<Registration>({
    name: farmer?.name ?? "",
    contact: farmer?.contact ?? "",
    address: farmer?.address ?? "",
  });
  const [duplicate, setDuplicate] = useState<Farmer>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const title =
    step === "duplicate"
      ? "Possible duplicate farmer"
      : step === "confirm"
        ? farmer
          ? "Save farmer profile changes?"
          : "Are you sure you want to create this farmer?"
        : farmer
          ? "Edit farmer profile"
          : "Register Farmer";
  const description =
    step === "duplicate"
      ? "A farmer with the same name or contact number was found."
      : step === "confirm"
        ? farmer
          ? "Review the updated record."
          : "No existing farmer matches this name or contact number."
        : (farmer?.name ?? "Enter the farmer’s contact details.");

  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  useEffect(() => {
    if (step === "form")
      dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    else heading.current?.focus();
  }, [step]);

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = {
      name: draft.name.trim(),
      contact: draft.contact.trim(),
      address: draft.address.trim(),
    };
    for (const field of fields) {
      if (!values[field.key]) {
        const input = event.currentTarget.elements.namedItem(
          field.key,
        ) as HTMLInputElement;
        input.setCustomValidity("Please fill in this field.");
        input.reportValidity();
        return;
      }
    }
    const match = farmer
      ? undefined
      : farmers.find(
          (record) =>
            normalizeName(record.name) === normalizeName(values.name) ||
            normalizeContact(record.contact) ===
              normalizeContact(values.contact),
        );
    setDraft(values);
    setDuplicate(match);
    setStep(match ? "duplicate" : "confirm");
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setSaveError("");
    try {
      await onSave(draft, farmer?.id);
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save the farmer. Please try again.",
      );
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={`farmer-register farmer-dialog--${step}`}
      aria-labelledby="register-heading"
      aria-describedby="farmer-dialog-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <button
        className="farmer-close"
        type="button"
        aria-label="Close dialog"
        disabled={saving}
        onClick={onClose}
      >
        <img src={closeIcon} alt="" />
      </button>
      <h2 id="register-heading" tabIndex={-1} ref={heading}>
        {title}
      </h2>
      <p id="farmer-dialog-description">{description}</p>

      {step === "form" && (
        <form onSubmit={review}>
          {fields.map((field) => (
            <label key={field.key}>
              {field.label}
              <input
                name={field.key}
                type={field.key === "contact" ? "tel" : "text"}
                autoComplete={field.autoComplete}
                placeholder={field.placeholder}
                pattern={
                  field.key === "contact"
                    ? String.raw`\+?[0-9](?:[\s-]?[0-9]){6,14}`
                    : undefined
                }
                value={draft[field.key]}
                required
                onChange={(event) => {
                  event.currentTarget.setCustomValidity("");
                  setDraft({
                    ...draft,
                    [field.key]: event.currentTarget.value,
                  });
                }}
              />
            </label>
          ))}
          <footer>
            {!farmer && (
              <button type="button" onClick={onClose}>
                Cancel
              </button>
            )}
            <button type="submit">
              {farmer ? "Review changes" : "Check for duplicates"}
            </button>
          </footer>
        </form>
      )}

      {step === "duplicate" && duplicate && (
        <>
          <dl className="farmer-dialog-details">
            <div>
              <dt>Matching farmer</dt>
              <dd>
                {duplicate.name} · {duplicate.contact}
              </dd>
            </div>
          </dl>
          <footer>
            <button type="button" onClick={() => setStep("form")}>
              Back to form
            </button>
            <button
              type="button"
              className="farmer-dialog-primary"
              onClick={() => onUseExisting(duplicate.id)}
            >
              Use existing farmer
            </button>
          </footer>
        </>
      )}

      {step === "confirm" && (
        <>
          <dl className="farmer-dialog-details">
            {fields.map((field) => (
              <div key={field.key}>
                <dt>
                  {farmer && field.key === "name" ? "Farmer" : field.label}
                </dt>
                <dd>{draft[field.key]}</dd>
              </div>
            ))}
          </dl>
          {saving && (
            <p className="farmer-save-status" role="status" aria-live="polite">
              {farmer ? "Saving farmer changes…" : "Creating farmer…"}
            </p>
          )}
          {saveError && <p className="farmer-save-error" role="alert">{saveError}</p>}
          <footer>
            <button type="button" disabled={saving} onClick={() => setStep("form")}>
              Back
            </button>
            <button
              type="button"
              className="farmer-dialog-primary"
              disabled={saving}
              aria-busy={saving}
              onClick={() => void save()}
            >
              {saving ? (farmer ? "Saving…" : "Creating…") : (farmer ? "Save changes" : "Create farmer")}
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}
