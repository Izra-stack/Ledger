import { useEffect, useRef, useState } from "react";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import SearchField from "../../components/ui/SearchField";
import StatusFilter from "../../components/ui/StatusFilter";
import { loadDecisions, loadRequests, storageKey, type Decision } from "../../data/deletionRequests";
import closeIcon from "../../assets/icons/Close.svg";
import "../../styles/OwnerTransactions.css";
import "../../styles/OwnerDeletionApprovals.css";

function DecisionDialog({
  record,
  action,
  close,
  save,
}: {
  record: string;
  action: "approve" | "reject";
  close: () => void;
  save: (decision: Decision) => void;
}) {
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState(false);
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
          ? `The ${item} will be moved out of active use after approval is connected to the backend.`
          : enteringReason
            ? `${record} will stay active.`
            : `The ${item} stays active. Staff can see your reason once connected to the backend.`}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (approving) save({ status: "Approved" });
          else if (enteringReason && reason.trim()) setReviewing(true);
          else if (reviewing)
            save({ status: "Rejected", reason: reason.trim() });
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
        <footer>
          <button
            type="button"
            onClick={reviewing ? () => setReviewing(false) : close}
          >
            Back
          </button>
          <button
            type="submit"
            className={approving ? "deletion-danger" : "deletion-primary"}
          >
            {approving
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
  const [requests] = useState(loadRequests);
  const [decisions, setDecisions] = useState(loadDecisions);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RequestStatus>("All status");
  const [selection, setSelection] = useState<string>(requests[0][0]);
  const [action, setAction] = useState<"approve" | "reject">();
  const details = useRef<HTMLElement>(null);
  const term = query.trim().toLowerCase();
  const matches = requests.filter(
    ([record, requester, initial]) =>
      (filter === "All status" ||
        (decisions[record]?.status ?? initial) === filter) &&
      [record, requester].some((value) => value.toLowerCase().includes(term)),
  );
  const selected =
    matches.find(([record]) => record === selection) ?? matches[0];
  const decision = selected && decisions[selected[0]];
  const status = decision?.status ?? selected?.[2];

  function save(nextDecision: Decision) {
    if (!selected || status !== "Pending") return;
    const next = { ...decisions, [selected[0]]: nextDecision };
    setDecisions(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Keep the result in this view. */
    }
    setAction(undefined);
    requestAnimationFrame(() => details.current?.focus());
  }

  function select(record: string) {
    setSelection(record);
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
                {matches.map(([record, requester, initial]) => (
                  <tr key={record} onClick={() => select(record)}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-controls="deletion-details"
                        aria-pressed={selected?.[0] === record}
                        onClick={(event) => {
                          event.stopPropagation();
                          select(record);
                        }}
                      >
                        {record}
                      </button>
                    </th>
                    <td>{requester}</td>
                    <td>
                      <span
                        data-request-status={
                          decisions[record]?.status ?? initial
                        }
                      >
                        {decisions[record]?.status ?? initial}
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
                <h3>{selected[0]}</h3>
                <p className="transaction-meta">Requested by {selected[1]}</p>
                <dl className="transaction-breakdown">
                  <div>
                    <dt>Reason</dt>
                    <dd>{selected[3] ?? "No reason recorded."}</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd aria-live="polite">{status}</dd>
                  </div>
                  {decision?.status === "Rejected" && (
                    <div>
                      <dt>Rejection reason</dt>
                      <dd>{decision.reason}</dd>
                    </div>
                  )}
                </dl>
                {status === "Pending" && (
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
              </>
            ) : (
              <p className="transaction-empty">No request selected.</p>
            )}
          </aside>
        </div>
        {selected && action && (
          <DecisionDialog
            record={selected[0]}
            action={action}
            close={() => setAction(undefined)}
            save={save}
          />
        )}
      </main>
    </div>
  );
}
