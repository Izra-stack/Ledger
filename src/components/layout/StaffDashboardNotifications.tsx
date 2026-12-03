import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import { NotificationBell } from "./OwnerNotifications";
import closeIcon from "../../assets/icons/Close.svg";

type UpdateItem = {
  id: string;
  status: string;
  record: string;
  detail: string;
};

export default function StaffDashboardNotifications() {
  const [open, setOpen] = useState(false);
  const [updates, setUpdates] = useState<UpdateItem[]>([]);
  const [readKeys, setReadKeys] = useState<string[]>([]);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    let active = true;
    apiFetch<{ updates: UpdateItem[]; readKeys: string[] }>("/api/notifications")
      .then((res) => {
        if (active) {
          setUpdates(res.updates);
          setReadKeys(res.readKeys);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const unread = updates.filter((u) => !readKeys.includes(u.id)).length;

  useEffect(() => {
    if (!open) return;
    const element = dialog.current!;
    const opener = trigger.current;
    element.showModal();
    title.current?.focus();
    return () => {
      element.close();
      opener?.focus();
    };
  }, [open]);

  function close() {
    setOpen(false);
    const keys = updates.map((u) => u.id);
    if (keys.length) {
      setReadKeys((prev) => Array.from(new Set([...prev, ...keys])));
      void apiFetch("/api/notifications/read", {
        method: "POST",
        body: JSON.stringify({ keys }),
      }).catch(() => {});
    }
  }

  async function dismiss(update: UpdateItem) {
    setError("");
    setUpdates((current) => current.filter((item) => item.id !== update.id));
    setReadKeys((current) => current.filter((key) => key !== update.id));
    try {
      await apiFetch("/api/notifications/dismiss", {
        method: "POST",
        body: JSON.stringify({ keys: [update.id] }),
      });
    } catch (failure) {
      setUpdates((current) => [update, ...current]);
      setError(failure instanceof Error ? failure.message : "Could not delete notification.");
    }
  }

  return (
    <>
      <NotificationBell
        open={open}
        unread={unread}
        controls={id}
        trigger={trigger}
        onClick={() => setOpen(true)}
        modal
      />
      <dialog
        ref={dialog}
        id={id}
        className="staff-notification-dialog"
        aria-labelledby={id + "-title"}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <button
          className="staff-notification-close"
          type="button"
          aria-label="Close notifications"
          onClick={close}
        >
          <img src={closeIcon} alt="" />
        </button>
        <h2 ref={title} id={id + "-title"} tabIndex={-1}>
          Notifications
        </h2>
        <p>Deletion request updates</p>
        <ul>
          {updates.map((update) => (
            <li key={update.id}>
              <div>
                <span>
                  {update.status} · {update.record}
                </span>
                <strong>{update.detail}</strong>
              </div>
              <button type="button" aria-label={`Delete ${update.status.toLowerCase()} notification for ${update.record}`} onClick={() => void dismiss(update)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
        {error && <p role="alert">{error}</p>}
        {!updates.length && <p>No deletion request updates.</p>}
        <footer>
          <Link to="/staff/deletion-requests" onClick={close}>
            View requests
          </Link>
        </footer>
      </dialog>
    </>
  );
}
