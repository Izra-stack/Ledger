import { useEffect, useRef, useState, type Ref } from "react";
import bell from "../../assets/icons/notif-default.svg";
import bellUnread from "../../assets/icons/notif-default-red.svg";
import bellOpen from "../../assets/icons/notif-click.svg";
import bellOpenUnread from "../../assets/icons/notif-click-red.svg";
import { notifications } from "../../data/ownerDashboard";

const storageKey = "agriledger.owner.preview.read-notifications";

function loadReadIds(): string[] {
  try {
    const saved: unknown = JSON.parse(
      sessionStorage.getItem(storageKey) ?? "[]",
    );
    return Array.isArray(saved)
      ? saved.filter((id) => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export default function OwnerNotifications() {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState(loadReadIds);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const unread = notifications.filter(
    (item) => !readIds.includes(item.id),
  ).length;
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(readIds));
    } catch {
      /* In-memory state still works. */
    }
  }, [readIds]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !wrapper.current?.contains(event.target)
      )
        setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="owner-notifications" ref={wrapper}>
      <NotificationBell open={open} unread={unread} controls="owner-notification-panel"
        trigger={trigger} onClick={() => setOpen(!open)} />
      <section
        id="owner-notification-panel"
        hidden={!open}
        aria-label="Notifications"
      >
        <header>
          <h2>Notifications</h2>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => setReadIds(notifications.map((n) => n.id))}
            >
              Mark all as read
            </button>
          )}
        </header>
        <ul>
          {notifications.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <p>{item.detail}</p>
              {!readIds.includes(item.id) && (
                <button
                  type="button"
                  aria-label={`Mark ${item.title} as read`}
                  onClick={() => setReadIds((ids) => [...ids, item.id])}
                >
                  Mark as read
                </button>
              )}
            </li>
          ))}
        </ul>
        {notifications.length === 0 && <p>No notifications.</p>}
      </section>
    </div>
  );
}

export function NotificationBell({ open, unread, controls, trigger, onClick, modal }: {
  open: boolean
  unread: number
  controls: string
  trigger: Ref<HTMLButtonElement>
  onClick: () => void
  modal?: boolean
}) {
  const icon = open
    ? unread
      ? bellOpenUnread
      : bellOpen
    : unread
      ? bellUnread
      : bell;

  return (
    <button type="button" className="owner-bell" ref={trigger} aria-expanded={open}
      aria-controls={controls} aria-haspopup={modal ? "dialog" : undefined}
      aria-label={`Notifications, ${unread} unread`} onClick={onClick}>
      <img src={icon} alt="" />
    </button>
  )
}
