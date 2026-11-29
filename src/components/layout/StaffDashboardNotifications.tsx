import { useEffect, useId, useRef, useState } from "react";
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
              <span>
                {update.status} · {update.record}
              </span>
              <strong>{update.detail}</strong>
            </li>
          ))}
        </ul>
        {!updates.length && <p>No deletion request updates.</p>}
        <footer>
          <a href="/staff/deletion-requests" onClick={close}>
            View requests
          </a>
        </footer>
      </dialog>
    </>
  );
}
