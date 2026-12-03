import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiFetch } from "../../api/client";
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
  setupRequired?: boolean;
};
type Step =
  | "create"
  | "create-confirm"
  | "created"
  | "edit"
  | "edit-confirm"
  | "deactivate"
  | "reactivate";

const staffStatuses = ["All status", "Active", "Inactive"] as const;
type StaffStatusFilter = (typeof staffStatuses)[number];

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
  reload,
}: {
  initial: Step;
  account?: Account;
  accounts: Account[];
  close: () => void;
  reload: (focusId?: string) => Promise<void>;
}) {
  const [step, setStep] = useState(initial);
  const [name, setName] = useState(account?.name ?? "");
  const [email, setEmail] = useState(account?.email ?? "");
  const [setupLink, setSetupLink] = useState("");
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const editing = step === "edit";
  const form = editing || step === "create";
  const descriptions: Record<Step, string> = {
    create: "Enter the Staff member’s name and email.",
    "create-confirm": "Review the details before creating the account.",
    created: "Copy the one-time setup link for this Staff member.",
    edit: `${account?.name} · ${account?.status}`,
    "edit-confirm": "Review the updated account details.",
    deactivate: `${account?.name} will lose Staff access immediately.`,
    reactivate: `${account?.name} will regain Staff access.`,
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

  async function createAccount() {
    try {
      const res = await apiFetch<{ account: Account; setupLink: string }>(
        "/api/staff",
        {
          method: "POST",
          body: JSON.stringify({ name, email }),
        },
      );
      setSetupLink(res.setupLink);
      await reload(res.account.id);
      setStep("created");
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Could not create Staff account.",
      );
    }
  }

  async function saveEdit() {
    if (!account) return;
    try {
      await apiFetch(`/api/staff/${account.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name, email }),
      });
      await reload(account.id);
      close();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Could not update Staff account.",
      );
    }
  }

  async function toggleStatus() {
    if (!account) return;
    const nextStatus = step === "deactivate" ? "Inactive" : "Active";
    try {
      await apiFetch(`/api/staff/${account.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      await reload(account.id);
      close();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Could not update account status.",
      );
    }
  }

  async function copySetupLink() {
    if (!setupLink) return;
    try {
      await navigator.clipboard.writeText(setupLink);
      setMessage("Setup link copied.");
    } catch {
      setMessage("Could not copy the setup link.");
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
        <>
          {message && <p role="alert">{message}</p>}
          <footer>
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button
              type="button"
              className={step === "deactivate" ? "staff-danger" : "staff-primary"}
              onClick={() => void toggleStatus()}
            >
              {step === "deactivate" ? "Deactivate" : "Reactivate"}
            </button>
          </footer>
        </>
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
          {step === "created" && setupLink && (
            <label className="staff-setup-link">
              One-time setup link
              <input readOnly value={setupLink} onFocus={(event) => event.currentTarget.select()} />
            </label>
          )}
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
                onClick={() => void copySetupLink()}
              >
                Copy setup link
              </button>
            ) : step === "create-confirm" ? (
              <button
                type="button"
                className="staff-primary"
                onClick={() => void createAccount()}
              >
                Create account
              </button>
            ) : (
              <button
                type="button"
                className="staff-primary"
                onClick={() => void saveEdit()}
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
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StaffStatusFilter>("All status");
  const [selection, setSelection] = useState("");
  const [setupLinks, setSetupLinks] = useState<Record<string, string>>({});
  const [setupMessage, setSetupMessage] = useState("");
  const [action, setAction] = useState<{ step: Step; account?: Account }>();
  const details = useRef<HTMLElement>(null);

  async function reload(focusId?: string) {
    try {
      const res = await apiFetch<{ accounts: Account[] }>("/api/staff");
      setAccounts(res.accounts);
      if (focusId) {
        setQuery("");
        setSelection(focusId);
      } else if (res.accounts[0] && !selection) {
        setSelection(res.accounts[0].id);
      }
    } catch {
      /* Keep current list on fetch failure. */
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  function select(id: string) {
    setSelection(id);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  async function createSetupLink(account: Account) {
    setSetupMessage("");
    try {
      const res = await apiFetch<{ setupLink: string }>(`/api/staff/${account.id}/setup-link`, { method: "POST" });
      setSetupLinks((links) => ({ ...links, [account.id]: res.setupLink }));
      setSetupMessage("Setup link created. Share it privately with this Staff member.");
    } catch (err) {
      setSetupMessage(err instanceof Error ? err.message : "Could not create a setup link.");
    }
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
                {selected.setupRequired && <p className="transaction-meta">Firebase setup is still needed for this account.</p>}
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
                  {selected.setupRequired && selected.status === "Active" && (
                    <button type="button" className="staff-outline" onClick={() => void createSetupLink(selected)}>
                      Create setup link
                    </button>
                  )}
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
                {setupLinks[selected.id] && (
                  <div className="staff-setup-link">
                    <label htmlFor="staff-setup-link">One-time setup link</label>
                    <input id="staff-setup-link" readOnly value={setupLinks[selected.id]} onFocus={(event) => event.currentTarget.select()} />
                  </div>
                )}
                {setupMessage && <p role="status" className="transaction-meta">{setupMessage}</p>}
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
            reload={reload}
          />
        )}
      </main>
    </div>
  );
}
