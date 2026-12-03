import { useEffect, useRef, useState, type Ref } from "react";
import { apiFetch } from "../../api/client";
import bell from "../../assets/icons/notif-default.svg";
import bellUnread from "../../assets/icons/notif-default-red.svg";
import bellOpen from "../../assets/icons/notif-click.svg";
import bellOpenUnread from "../../assets/icons/notif-click-red.svg";

type NotificationItem = { id: string; title: string; detail: string };

export default function OwnerNotifications() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ notifications: NotificationItem[]; readKeys: string[] }>(
      "/api/notifications",
    )
      .then((res) => {
        if (active) {
          setItems(res.notifications);
          setReadIds(res.readKeys);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const unread = items.filter((item) => !readIds.includes(item.id)).length;

  function markRead(keys: string[]) {
    if (!keys.length) return;
    setReadIds((prev) => Array.from(new Set([...prev, ...keys])));
    void apiFetch("/api/notifications/read", {
      method: "POST",
      body: JSON.stringify({ keys }),
    }).catch(() => {});
  }

  async function dismiss(item: NotificationItem) {
    setError("");
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    try {
      await apiFetch("/api/notifications/dismiss", {
        method: "POST",
        body: JSON.stringify({ keys: [item.id] }),
      });
    } catch (failure) {
      setItems((current) => [item, ...current]);
      setError(failure instanceof Error ? failure.message : "Could not delete notification.");
    }
  }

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
      <NotificationBell
        open={open}
        unread={unread}
        controls="owner-notification-panel"
        trigger={trigger}
        onClick={() => setOpen(!open)}
      />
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
              onClick={() => markRead(items.map((n) => n.id))}
            >
              Mark all as read
            </button>
          )}
        </header>
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <div className="owner-notification-copy">
                <strong>{item.title}</strong>
                <p>{item.detail}</p>
                {!readIds.includes(item.id) && (
                  <button
                    type="button"
                    aria-label={`Mark ${item.title} as read`}
                    onClick={() => markRead([item.id])}
                  >
                    Mark as read
                  </button>
                )}
              </div>
              <button type="button" aria-label={`Delete ${item.title} notification`} onClick={() => void dismiss(item)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
        {error && <p role="alert">{error}</p>}
        {items.length === 0 && <p>No notifications.</p>}
      </section>
    </div>
  );
}

export function NotificationBell({
  open,
  unread,
  controls,
  trigger,
  onClick,
  modal,
}: {
  open: boolean;
  unread: number;
  controls: string;
  trigger: Ref<HTMLButtonElement>;
  onClick: () => void;
  modal?: boolean;
}) {
  const icon = open
    ? unread
      ? bellOpenUnread
      : bellOpen
    : unread
      ? bellUnread
      : bell;

  return (
    <button
      type="button"
      className="owner-bell"
      ref={trigger}
      aria-expanded={open}
      aria-controls={controls}
      aria-haspopup={modal ? "dialog" : undefined}
      aria-label={`Notifications, ${unread} unread`}
      onClick={onClick}
    >
      <img src={icon} alt="" />
    </button>
  );
}
