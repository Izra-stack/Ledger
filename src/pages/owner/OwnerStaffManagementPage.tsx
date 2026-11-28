import { useEffect, useRef, useState, type FormEvent } from "react";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import StatusFilter from "../../components/ui/StatusFilter";
import SearchField from "../../components/ui/SearchField";
import closeIcon from "../../assets/icons/Close.svg";
import "../../styles/OwnerTransactions.css";
import "../../styles/OwnerStaffManagement.css";

type Account = {
  id: string;
  name: string;
  email: string;
  status: "Active" | "Inactive";
};
type Step =
  | "create"
  | "create-confirm"
  | "created"
  | "edit"
  | "edit-confirm"
  | "deactivate"
  | "reactivate";
const storageKey = "agriledger.owner.preview.staff.v1";
const seed: Account[] = [
  "Sidray Ocha",
  "Anthony Ong",
  "Mojo",
  "Rex Orange",
  "Niki Niki",
  "Luke Chiang",
  "Rini Rini",
  "Jeff Bernat",
  "Bruno Major",
].map((name, index) => ({
  id: String(index + 1),
  name,
  email:
    (index === 0 ? "sid" : name.toLowerCase().replace(/ /g, ".")) +
    "@example.com",
  status: index === 8 ? "Inactive" : "Active",
}));

const staffStatuses = ["All status", "Active", "Inactive"] as const;
type StaffStatusFilter = (typeof staffStatuses)[number];

function loadAccounts(): Account[] {
  try {
    const value: unknown = JSON.parse(
      sessionStorage.getItem(storageKey) ?? "null",
    );
    if (
      Array.isArray(value) &&
      value.every(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          typeof item.email === "string" &&
          ["Active", "Inactive", "Setup pending"].includes(item.status),
      )
    )
      return value.map((account) =>
        account.status === "Setup pending" ? { ...account, status: "Active" } : account,
      );
  } catch {
    /* Use the sample directory if browser storage is unavailable. */
  }
  return seed;
}

const titles: Record<Step, string> = {
  create: "Create Staff account",
  "create-confirm": "Create this Staff account?",
  created: "Staff account created",
  edit: "Edit Staff account",
  "edit-confirm": "Save Staff account changes?",
  deactivate: "Deactivate Staff account?",
  reactivate: "Reactivate Staff account?",
};

function StaffDialog({
  initial,
  account,
  accounts,
  close,
  save,
}: {
  initial: Step;
  account?: Account;
  accounts: Account[];
  close: () => void;
  save: (account: Account) => void;
}) {
  const [step, setStep] = useState(initial);
  const [name, setName] = useState(account?.name ?? "");
  const [email, setEmail] = useState(account?.email ?? "");
  const [created, setCreated] = useState<Account>();
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const editing = step === "edit";
  const form = editing || step === "create";
  const descriptions: Record<Step, string> = {
    create: "Enter the Staff member’s name and email.",
    "create-confirm": "Review the details before creating the account.",
    created: "Copy a preview link to this Staff record.",
    edit: `${account?.name} · ${account?.status}`,
    "edit-confirm": "Review the updated account details.",
    deactivate: `${account?.name} will lose Staff access when connected to authentication.`,
    reactivate: `${account?.name} will regain Staff access when connected to authentication.`,
  };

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
    if (form) dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    else title.current?.focus();
  }, [form, step]);

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!name.trim()) {
      setMessage("Enter a full name.");
      return;
    }
    if (
      accounts.some(
        (item) =>
          item.id !== account?.id &&
          item.email.toLowerCase() === normalizedEmail,
      )
    ) {
      setMessage("A Staff account already uses this email.");
      return;
    }
    setName(name.trim());
    setEmail(normalizedEmail);
    setMessage("");
    setStep(editing ? "edit-confirm" : "create-confirm");
  }

  function createAccount() {
    const record: Account = {
      id: crypto.randomUUID(),
      name,
      email,
      status: "Active",
    };
    save(record);
    setCreated(record);
    setStep("created");
  }

  async function copyPreview() {
    if (!created) return;
    const url = new URL(window.location.href);
    url.searchParams.set("account", created.id);
    try {
      await navigator.clipboard.writeText(url.href);
      setMessage("Preview link copied.");
    } catch {
      setMessage("Could not copy the preview link.");
    }
  }

  const summary =
    step === "created"
      ? [
          ["Staff member", name],
          ["Email", email],
          ["Access", "Staff · Active"],
        ]
      : step === "create-confirm"
        ? [
            ["Name", name],
            ["Email", email],
            ["Access", "Staff"],
          ]
        : [
            ["Name", name],
            ["New email", email],
          ];

  return (
    <dialog
      className="staff-dialog"
      ref={dialog}
      aria-labelledby="staff-dialog-title"
      aria-describedby="staff-dialog-description"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <button
        type="button"
        className="staff-close"
        aria-label="Close dialog"
        onClick={close}
      >
        <img src={closeIcon} alt="" />
      </button>
      <h2 ref={title} tabIndex={-1} id="staff-dialog-title">
        {titles[step]}
      </h2>
      <p id="staff-dialog-description">{descriptions[step]}</p>
      {form ? (
        <form onSubmit={review} onChange={() => setMessage("")}>
          <label>
            Full name
            <input
              autoComplete="name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Email
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {!editing && <p className="staff-access">Access: Staff</p>}
          {message && <p role="alert">{message}</p>}
          <footer>
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button className="staff-primary" type="submit">
              {editing ? "Save changes" : "Create account"}
            </button>
          </footer>
        </form>
      ) : step === "deactivate" || step === "reactivate" ? (
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className={step === "deactivate" ? "staff-danger" : "staff-primary"}
            onClick={() => {
              if (!account) return;
              save({
                ...account,
                status: step === "deactivate" ? "Inactive" : "Active",
              });
              close();
            }}
          >
            {step === "deactivate" ? "Deactivate" : "Reactivate"}
          </button>
        </footer>
      ) : (
        <>
          <dl className="staff-summary">
            {summary.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {message && <p role="status">{message}</p>}
          <footer>
            <button
              type="button"
              onClick={
                step === "created"
                  ? close
                  : () => setStep(step === "create-confirm" ? "create" : "edit")
              }
            >
              {step === "created" ? "Done" : "Back"}
            </button>
            {step === "created" ? (
              <button
                type="button"
                className="staff-primary"
                onClick={copyPreview}
              >
                Copy preview link
              </button>
            ) : step === "create-confirm" ? (
              <button
                type="button"
                className="staff-primary"
                onClick={createAccount}
              >
                Create account
              </button>
            ) : (
              <button
                type="button"
                className="staff-primary"
                onClick={() => {
                  if (account) save({ ...account, name, email });
                  close();
                }}
              >
                Save changes
              </button>
            )}
          </footer>
        </>
      )}
    </dialog>
  );
}

export default function OwnerStaffManagementPage() {
  const [accounts, setAccounts] = useState(loadAccounts);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StaffStatusFilter>("All status");
  const [selection, setSelection] = useState(
    () => new URLSearchParams(window.location.search).get("account") ?? "1",
  );
  const [action, setAction] = useState<{ step: Step; account?: Account }>();
  const details = useRef<HTMLElement>(null);
  const term = query.trim().toLowerCase();
  const matches = accounts.filter(
    (account) =>
      (status === "All status" || account.status === status) &&
      [account.name, account.email].some((value) =>
        value.toLowerCase().includes(term),
      ),
  );
  const selected =
    matches.find((account) => account.id === selection) ?? matches[0];

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(accounts));
    } catch {
      /* Keep this view usable in memory. */
    }
  }, [accounts]);

  function save(account: Account) {
    setAccounts((list) =>
      list.some((item) => item.id === account.id)
        ? list.map((item) => (item.id === account.id ? account : item))
        : [account, ...list],
    );
    setQuery("");
    setSelection(account.id);
  }

  function select(id: string) {
    setSelection(id);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar activePage="staff" />
      <main className="owner-main">
        <header className="owner-heading staff-heading">
          <h1>Staff Management</h1>
          <button
            type="button"
            className="owner-action-button"
            aria-haspopup="dialog"
            onClick={() => setAction({ step: "create" })}
          >
            Create account
          </button>
        </header>
        <div className="transaction-columns">
          <section
            className="transaction-ledger"
            aria-labelledby="staff-accounts"
          >
            <h2 id="staff-accounts">Staff accounts</h2>
            <div className="status-filter-toolbar staff-filter-toolbar">
              <SearchField
                className="transaction-search"
                placeholder="Search by name or email"
                value={query}
                onChange={setQuery}
              />
              <StatusFilter
                value={status}
                options={staffStatuses}
                change={setStatus}
                label="Filter staff by status"
              />
            </div>
            <table className="transaction-table staff-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((account) => (
                  <tr key={account.id} onClick={() => select(account.id)}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-pressed={selected === account}
                        aria-controls="staff-details"
                        onClick={(event) => {
                          event.stopPropagation();
                          select(account.id);
                        }}
                      >
                        {account.name}
                      </button>
                    </th>
                    <td>{account.email}</td>
                    <td>
                      <span
                        className={
                          account.status === "Inactive"
                            ? "staff-status-inactive"
                            : undefined
                        }
                      >
                        {account.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {matches.length === 0 && (
              <p className="transaction-empty" role="status">
                No staff accounts match the current filters.
              </p>
            )}
          </section>
          <aside
            className="transaction-details staff-details"
            id="staff-details"
            tabIndex={-1}
            ref={details}
            aria-labelledby="staff-details-heading"
          >
            <h2 id="staff-details-heading">Account details</h2>
            {selected ? (
              <>
                <h3>{selected.name}</h3>
                <p className="transaction-meta">{selected.email}</p>
                <dl className="transaction-breakdown">
                  <div>
                    <dt>Role</dt>
                    <dd>Staff</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd
                      className={
                        selected.status === "Inactive"
                          ? "staff-status-inactive"
                          : undefined
                      }
                    >
                      {selected.status}
                    </dd>
                  </div>
                </dl>
                <div className="staff-actions">
                  <button
                    type="button"
                    className="staff-outline"
                    aria-haspopup="dialog"
                    onClick={() =>
                      setAction({ step: "edit", account: selected })
                    }
                  >
                    Edit account
                  </button>
                  <button
                    type="button"
                    className={
                      selected.status === "Inactive"
                        ? "staff-primary"
                        : "staff-danger"
                    }
                    aria-haspopup="dialog"
                    onClick={() =>
                      setAction({
                        step:
                          selected.status === "Inactive"
                            ? "reactivate"
                            : "deactivate",
                        account: selected,
                      })
                    }
                  >
                    {selected.status === "Inactive"
                      ? "Reactivate"
                      : "Deactivate"}
                  </button>
                </div>
              </>
            ) : (
              <p className="transaction-empty">No account selected.</p>
            )}
          </aside>
        </div>
        {action && (
          <StaffDialog
            initial={action.step}
            account={action.account}
            accounts={accounts}
            close={() => setAction(undefined)}
            save={save}
          />
        )}
      </main>
    </div>
  );
}
