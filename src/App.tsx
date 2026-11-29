import { useEffect, useState } from "react";
import "@fontsource/inter/latin-600.css";
import "./styles/OwnerDashboard.css";
import { apiFetch, type AuthUser } from "./api/client";
import StaffDataImportPage from "./pages/staff/StaffDataImportPage";
import StaffDeletionRequestsPage from "./pages/staff/StaffDeletionRequestsPage";
import FarmerRecordsPage from "./pages/shared/FarmerRecordsPage";
import OwnerInventoryPage from "./pages/owner/OwnerInventoryPage";
import OwnerTransactionsPage from "./pages/owner/OwnerTransactionsPage";
import OwnerFinancialReportsPage from "./pages/owner/OwnerFinancialReportsPage";
import OwnerStockAlertsPage from "./pages/owner/OwnerStockAlertsPage";
import BusinessExpensesPage from "./pages/shared/BusinessExpensesPage";
import OwnerStaffManagementPage from "./pages/owner/OwnerStaffManagementPage";
import OwnerDeletionApprovalsPage from "./pages/owner/OwnerDeletionApprovalsPage";
import OwnerAuditLogsPage from "./pages/owner/OwnerAuditLogsPage";
import StaffDashboardPage from "./pages/staff/StaffDashboardPage";
import StaffInventoryPage from "./pages/staff/StaffInventoryPage";
import StaffSalesPage from "./pages/staff/StaffSalesPage";
import StaffPaymentsPage from "./pages/staff/StaffPaymentsPage";
import StaffCashAssistancePage from "./pages/staff/StaffCashAssistancePage";
import LoginPage from "./pages/LoginPage";
import OwnerDashboardPage from "./pages/owner/OwnerDashboardPage";

export default function App() {
  const path = window.location.pathname.replace(/\/$/, "");
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    apiFetch<{ user: AuthUser }>("/api/auth/me")
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (user === undefined) {
    return null;
  }

  if (!user) {
    if (path !== "" && path !== "/") {
      window.history.replaceState(null, "", "/");
    }
    return <LoginPage onLogin={setUser} />;
  }

  if (path === "" || path === "/") {
    window.history.replaceState(null, "", `/${user.role}/dashboard`);
    return user.role === "owner" ? <OwnerDashboardPage /> : <StaffDashboardPage />;
  }

  if (path.startsWith("/owner") && user.role !== "owner") {
    window.history.replaceState(null, "", "/staff/dashboard");
    return <StaffDashboardPage />;
  }
  if (path.startsWith("/staff") && user.role !== "staff") {
    window.history.replaceState(null, "", "/owner/dashboard");
    return <OwnerDashboardPage />;
  }

  if (path === "/staff/data-import") return <StaffDataImportPage />;
  if (path === "/staff/deletion-requests") return <StaffDeletionRequestsPage />;
  if (path === "/staff/dashboard") return <StaffDashboardPage />;
  if (path === "/owner/stock-alerts") return <OwnerStockAlertsPage />;
  if (path === "/owner/deletion-approvals")
    return <OwnerDeletionApprovalsPage />;
  if (path === "/owner/audit-logs") return <OwnerAuditLogsPage />;
  if (path === "/owner/staff") return <OwnerStaffManagementPage />;
  if (path === "/staff/expenses") return <BusinessExpensesPage role="staff" />;
  if (path === "/owner/expenses") return <BusinessExpensesPage />;
  if (path === "/owner/reports") return <OwnerFinancialReportsPage />;
  if (path === "/owner/transactions") return <OwnerTransactionsPage />;
  if (path === "/owner/inventory") return <OwnerInventoryPage />;
  if (path === "/owner/farmers") return <FarmerRecordsPage role="owner" />;
  if (path === "/staff/cash-assistance") return <StaffCashAssistancePage />;
  if (path === "/staff/payments") return <StaffPaymentsPage />;
  if (path === "/staff/sales") return <StaffSalesPage />;
  if (path === "/staff/inventory") return <StaffInventoryPage />;
  if (path === "/staff/farmers") return <FarmerRecordsPage role="staff" />;

  return user.role === "owner" ? <OwnerDashboardPage /> : <StaffDashboardPage />;
}
