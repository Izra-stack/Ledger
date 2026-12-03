import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import StatusFilter from "../../components/ui/StatusFilter";
import type { Decision } from "../../data/deletionRequests";
import closeIcon from "../../assets/icons/Close.svg";
import "../../styles/OwnerTransactions.css";
import "../../styles/OwnerDeletionApprovals.css";

type DeletionRequestItem = {
  id: string;
  record: string;
  requester: string;
  status: "Pending" | "Approved" | "Rejected";
  reason: string;
  rejectionReason?: string;
};

function DecisionDialog({
  record,
  action,
  close,
  save,
}: {
  record: string;
  action: "approve" | "reject";
  close: () => void;
  save: (decision: Decision) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const approving = action === "approve";
  const enteringReason = !approving && !reviewing;
  const item = record.split(" ")[0].toLowerCase();
  const title = enteringReason
    ? "Reject deletion request"
    : `${approving ? "Approve" : "Reject"} deletion of ${record}?`;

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
    if (enteringReason) input.current?.focus();
    else heading.current?.focus();
  }, [enteringReason]);

  return (
    <dialog
      ref={dialog}
      className="deletion-dialog"
      aria-labelledby="deletion-dialog-title"
      aria-describedby="deletion-description"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <button
        type="button"
        className="deletion-close"
        aria-label="Close dialog"
        onClick={close}
      >
        <img src={closeIcon} alt="" />
      </button>
      <h2 ref={heading} tabIndex={-1} id="deletion-dialog-title">
        {title}
      </h2>
      <p id="deletion-description">
        {approving
          ? `The ${item} will be removed from active use and its balance/stock effects reversed.`
          : enteringReason
            ? `${record} will stay active.`
            : `The ${item} stays active. Staff can see your reason.`}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (approving) {
            setSaving(true);
            void save({ status: "Approved" })
              .catch((err) => setError(err instanceof Error ? err.message : "Action failed."))
              .finally(() => setSaving(false));
          } else if (enteringReason && reason.trim()) {
            setReviewing(true);
          } else if (reviewing) {
            setSaving(true);
            void save({ status: "Rejected", reason: reason.trim() })
              .catch((err) => setError(err instanceof Error ? err.message : "Action failed."))
              .finally(() => setSaving(false));
          }
        }}
      >
        {enteringReason && (
          <label>
            Rejection reason
            <textarea
              ref={input}
              required
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                event.currentTarget.setCustomValidity(
                  event.target.value && !event.target.value.trim()
                    ? "Enter a rejection reason."
                    : "",
                );
              }}
            />
          </label>
        )}
        {reviewing && (
          <dl className="deletion-reason">
            <dt>Rejection reason</dt>
            <dd>{reason.trim()}</dd>
          </dl>
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button
            type="button"
            disabled={saving}
            onClick={reviewing ? () => setReviewing(false) : close}
          >
            Back
          </button>
          <button
            type="submit"
            disabled={saving}
            className={approving ? "deletion-danger" : "deletion-primary"}
          >
            {saving ? "Saving…" : approving
              ? "Approve deletion"
              : enteringReason
                ? "Review rejection"
                : "Reject request"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

const filterOptions = [
  "All status",
  "Pending",
  "Rejected",
  "Approved",
] as const;
type RequestStatus = (typeof filterOptions)[number];

export default function OwnerDeletionApprovalsPage() {
  const [requests, setRequests] = useState<DeletionRequestItem[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RequestStatus>("All status");
  const [selection, setSelection] = useState("");
  const [action, setAction] = useState<"approve" | "reject">();
  const [deletingId, setDeletingId] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const details = useRef<HTMLElement>(null);

  async function reload(focusId?: string) {
    try {
      const res = await apiFetch<{ requests: DeletionRequestItem[] }>(
        "/api/deletion-requests",
      );
      setRequests(res.requests);
      if (focusId) setSelection(focusId);
      else if (res.requests[0] && !selection) setSelection(res.requests[0].id);
    } catch {
      /* Keep current list. */
    }
  }

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const term = query.trim().toLowerCase();
  const matches = requests.filter(
    (req) =>
      (filter === "All status" || req.status === filter) &&
      [req.record, req.requester].some((value) =>
        value.toLowerCase().includes(term),
      ),
  );
  const selected = matches.find((req) => req.id === selection) ?? matches[0];

  async function save(nextDecision: Decision) {
    if (!selected || selected.status !== "Pending") return;
    await apiFetch(`/api/deletion-requests/${selected.id}/decision`, {
      method: "POST",
      body: JSON.stringify(nextDecision),
    });
    setAction(undefined);
    setRequests((current) => current.map((item) => item.id === selected.id
      ? { ...item, status: nextDecision.status, rejectionReason: nextDecision.status === "Rejected" ? nextDecision.reason : undefined }
      : item));
    requestAnimationFrame(() => details.current?.focus());
  }

  async function deleteApprovedRequest(item: DeletionRequestItem) {
    if (item.status !== "Approved" || deletingId) return;
    if (!window.confirm(`Remove the approved request for ${item.record} from this history?`)) return;
    setDeletingId(item.id);
    setDeleteError("");
    try {
      await apiFetch(`/api/deletion-requests/${item.id}`, { method: "DELETE" });
      setRequests((current) => current.filter((request) => request.id !== item.id));
      setSelection("");
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : "Could not remove the request.");
    } finally {
      setDeletingId("");
    }
  }

  function select(id: string) {
    setSelection(id);
    if (window.matchMedia("(max-width: 1050px)").matches)
      details.current?.focus();
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar activePage="deletion-approvals" />
      <main className="owner-main">
        <header className="owner-heading">
          <h1>Deletion Approvals</h1>
        </header>
        <div className="transaction-columns">
          <section
            className="transaction-ledger"
            aria-labelledby="deletion-requests"
          >
            <h2 id="deletion-requests">Deletion requests</h2>
            <div className="status-filter-toolbar">
              <SearchField
                className="transaction-search"
                placeholder="Search by record or requester"
                value={query}
                onChange={setQuery}
              />
              <StatusFilter
                value={filter}
                options={filterOptions}
                change={setFilter}
                label="Filter deletion requests by status"
              />
            </div>
            <table className="transaction-table deletion-table">
              <thead>
                <tr>
                  <th scope="col">Record</th>
                  <th scope="col">Requested by</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((item) => (
                  <tr key={item.id} onClick={() => select(item.id)}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-controls="deletion-details"
                        aria-pressed={selected?.id === item.id}
                        onClick={(event) => {
                          event.stopPropagation();
                          select(item.id);
                        }}
                      >
                        {item.record}
                      </button>
                    </th>
                    <td>{item.requester}</td>
                    <td>
                      <span data-request-status={item.status}>
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!matches.length && (
              <p className="transaction-empty" role="status">
                No requests match the current filters.
              </p>
            )}
          </section>
          <aside
            id="deletion-details"
            className="transaction-details deletion-details"
            tabIndex={-1}
            ref={details}
            aria-labelledby="deletion-details-title"
          >
            <h2 id="deletion-details-title">Request details</h2>
            {selected ? (
              <>
                <h3>{selected.record}</h3>
                <p className="transaction-meta">
                  Requested by {selected.requester}
                </p>
                <dl className="transaction-breakdown">
                  <div>
                    <dt>Reason</dt>
                    <dd>{selected.reason || "No reason recorded."}</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd aria-live="polite">{selected.status}</dd>
                  </div>
                  {selected.status === "Rejected" && selected.rejectionReason && (
                    <div>
                      <dt>Rejection reason</dt>
                      <dd>{selected.rejectionReason}</dd>
                    </div>
                  )}
                </dl>
                {selected.status === "Pending" && (
                  <div className="deletion-actions">
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => setAction("reject")}
                    >
                      Reject request
                    </button>
                    <button
                      type="button"
                      className="deletion-primary"
                      aria-haspopup="dialog"
                      onClick={() => setAction("approve")}
                    >
                      Approve deletion
                    </button>
                  </div>
                )}
                {selected.status === "Approved" && (
                  <div className="deletion-actions">
                    <button type="button" className="deletion-danger" disabled={Boolean(deletingId)} onClick={() => void deleteApprovedRequest(selected)}>
                      {deletingId === selected.id ? "Deleting…" : "Delete request"}
                    </button>
                  </div>
                )}
                {deleteError && <p role="alert">{deleteError}</p>}
              </>
            ) : (
              <p className="transaction-empty">No request selected.</p>
            )}
          </aside>
        </div>
        {selected && action && (
          <DecisionDialog
            record={selected.record}
            action={action}
            close={() => setAction(undefined)}
            save={save}
          />
        )}
      </main>
    </div>
  );
}
