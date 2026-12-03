import { useEffect, useRef, useState } from "react";
import { signOut } from "firebase/auth";
import { Link, useNavigate } from "react-router-dom";
import { firebaseAuth } from "../../lib/firebase";
import logo from "../../assets/logo/agriledger-logo.svg";
import dashboard from "../../assets/icons/dashboard.svg";
import farmers from "../../assets/icons/farmers.svg";
import box from "../../assets/icons/box.svg";
import arrows from "../../assets/icons/arrows.svg";
import alert from "../../assets/icons/alert.svg";
import chart from "../../assets/icons/chart.svg";
import receipt from "../../assets/icons/receipt.svg";
import staff from "../../assets/icons/staff.svg";
import check from "../../assets/icons/check.svg";
import clock from "../../assets/icons/clock.svg";
import logout from "../../assets/icons/logout.svg";

const sections = [
  {
    title: "Operations",
    items: [
      ["Farmer Records", farmers, "farmers"],
      ["Inventory Monitoring", box, "inventory"],
      ["Transactions & Payments", arrows, "transactions"],
      ["Stock Alerts", alert, "stock-alerts"],
    ],
  },
  {
    title: "Finance",
    items: [
      ["Financial Reports", chart, "reports"],
      ["Business Expenses", receipt, "expenses"],
    ],
  },
  {
    title: "Administration",
    items: [
      ["Staff Management", staff, "staff"],
      ["Deletion Approvals", check, "deletion-approvals"],
      ["Audit Logs", clock, "audit-logs"],
    ],
  },
];

const staffSections: typeof sections = [
  { title: "Operations", items: [["Farmer Records", farmers, "farmers"], ["Inventory Management", box, "inventory"], ["POS / Sales", arrows, "sales"], ["Cash Assistance", receipt, "cash-assistance"]] },
  { title: "Finance", items: [["Payments", receipt, "payments"], ["Business Expenses", receipt, "expenses"]] },
  { title: "Administration", items: [["Deletion Requests", check, "deletion-requests"], ["Data Import", clock, "data-import"]] },
];

export default function OwnerSidebar({
  activePage = "dashboard",
  role = "owner",
}: {
  role?: "owner" | "staff";
  activePage?: "dashboard" | "farmers" | "inventory" | "transactions" | "reports" | "stock-alerts" | "expenses" | "staff" | "deletion-approvals" | "audit-logs" | "deletion-requests" | "sales" | "cash-assistance" | "payments" | "data-import";
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const navigationTitle = role === "staff" ? "Staff" : "Owner";

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <aside className="owner-sidebar">
      <div className="owner-brand">
        <img src={logo} alt="" />
        <span>AgriLedger</span>
      </div>
      <button
        ref={menuButton}
        type="button"
        className="owner-mobile-menu"
        aria-controls="owner-navigation"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Menu
      </button>
      <nav
        aria-label={navigationTitle + " navigation"}
        id="owner-navigation"
        className={open ? "is-open" : ""}
      >
        <h2>{navigationTitle}</h2>
        <Link
          className={
            activePage === "dashboard"
              ? "owner-nav-item active"
              : "owner-nav-item"
          }
          to={`/${role}/dashboard`}
          aria-current={activePage === "dashboard" ? "page" : undefined}
        >
          <img src={dashboard} alt="" />
          Dashboard
        </Link>
        {(role === "staff" ? staffSections : sections).map((section) => (
          <div className="owner-nav-group" key={section.title}>
            <h2>{section.title}</h2>
            {section.items.map(([title, icon, page]) =>
              page ? (
                <Link
                  key={title}
                  to={`/${role}/${page}`}
                  className={
                    activePage === page
                      ? "owner-nav-item active"
                      : "owner-nav-item"
                  }
                  aria-current={activePage === page ? "page" : undefined}
                >
                  <img src={icon} alt="" />
                  {title}
                </Link>
              ) : (
                <span
                  key={title}
                  className="owner-nav-item"
                  aria-disabled="true"
                >
                  <img src={icon} alt="" />
                  {title}
                </span>
              ),
            )}
          </div>
        ))}
        <div className="owner-signout">
          <Link
            className="owner-nav-item"
            to="/"
            onClick={(event) => {
              event.preventDefault();
              void (async () => {
                if (firebaseAuth) await signOut(firebaseAuth);
                navigate("/", { replace: true });
              })();
            }}
          >
            <img src={logout} alt="" />
            Sign out
          </Link>
        </div>
      </nav>
    </aside>
  );
}
