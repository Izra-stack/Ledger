import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { firebaseAuth } from "./lib/firebase";
import "@fontsource/inter/latin-600.css";
import "./styles/OwnerDashboard.css";
import "./styles/AuthLoading.css";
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

type UserRole = AuthUser["role"];
const roleHintKey = "agriledger.role-hint.v1";

function readRoleHint(uid: string): UserRole | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(roleHintKey) ?? "null");
    if (
      value &&
      typeof value === "object" &&
      "uid" in value &&
      value.uid === uid &&
      "role" in value &&
      (value.role === "owner" || value.role === "staff")
    ) {
      return value.role;
    }
  } catch {
    // Ignore a missing or malformed hint; the server remains authoritative.
  }
  return null;
}

function saveRoleHint(uid: string, role: UserRole) {
  try {
    sessionStorage.setItem(roleHintKey, JSON.stringify({ uid, role }));
  } catch {
    // Session storage can be unavailable in restricted browser contexts.
  }
}

function AuthLoading() {
  return (
    <main className="auth-loading" role="status" aria-live="polite">
      <p>Restoring your secure session…</p>
    </main>
  );
}

function ProtectedPage({
  role: userRole,
  role,
  children,
}: {
  role: UserRole | null;
  userRole: UserRole;
  children: ReactNode;
}) {
  if (!role) return <Navigate to="/" replace />;
  if (role !== userRole) return <Navigate to={`/${role}/dashboard`} replace />;
  return children;
}

function AuthenticatedApp() {
  const [role, setRole] = useState<UserRole | null | undefined>(undefined);
  const [dataLoading, setDataLoading] = useState(false);
  const dataLoadCount = useRef(0);
  const loadingVisible = useRef(false);
  const loadingShownAt = useRef(0);

  useLayoutEffect(() => {
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const update = (event: Event) => {
      const change = (event as CustomEvent<number>).detail;
      dataLoadCount.current = Math.max(0, dataLoadCount.current + change);
      if (dataLoadCount.current > 0) {
        if (hideTimer) clearTimeout(hideTimer);
        hideTimer = undefined;
        if (!loadingVisible.current && !showTimer) {
          showTimer = setTimeout(() => {
            if (dataLoadCount.current > 0) {
              loadingVisible.current = true;
              loadingShownAt.current = Date.now();
              setDataLoading(true);
            }
            showTimer = undefined;
          }, 180);
        }
      } else {
        if (showTimer) clearTimeout(showTimer);
        showTimer = undefined;
        if (loadingVisible.current) {
          const remaining = Math.max(0, 1_000 - (Date.now() - loadingShownAt.current));
          if (remaining > 0) {
            hideTimer = setTimeout(() => {
              if (dataLoadCount.current === 0) {
                loadingVisible.current = false;
                setDataLoading(false);
              }
              hideTimer = undefined;
            }, remaining);
          } else {
            loadingVisible.current = false;
            setDataLoading(false);
          }
        }
      }
    };
    window.addEventListener("agriledger:data-loading", update);
    return () => {
      if (showTimer) clearTimeout(showTimer);
      if (hideTimer) clearTimeout(hideTimer);
      window.removeEventListener("agriledger:data-loading", update);
    };
  }, []);

  useEffect(() => {
    if (!firebaseAuth) {
      setRole(null);
      return;
    }

    let active = true;
    let generation = 0;
    const unsubscribe = onAuthStateChanged(firebaseAuth, (firebaseUser) => {
      const currentGeneration = ++generation;
      if (!firebaseUser) {
        try {
          sessionStorage.removeItem(roleHintKey);
        } catch {
          // Ignore storage cleanup failures.
        }
        setRole(null);
        return;
      }

      const cachedRole = readRoleHint(firebaseUser.uid);
      setRole(cachedRole ?? undefined);
      void apiFetch<{ user: AuthUser }>("/api/auth/me")
        .then((result) => {
          if (active && currentGeneration === generation) {
            saveRoleHint(firebaseUser.uid, result.user.role);
            setRole(result.user.role);
          }
        })
        .catch(() => {
          if (active && currentGeneration === generation) {
            try {
              sessionStorage.removeItem(roleHintKey);
            } catch {
              // Ignore storage cleanup failures.
            }
            setRole(null);
          }
        });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (role === undefined) return <AuthLoading />;

  const acceptLogin = (user: AuthUser) => {
    setRole(user.role);
    if (firebaseAuth?.currentUser) {
      saveRoleHint(firebaseAuth.currentUser.uid, user.role);
    }
  };

  return (
    <>
    {dataLoading && (
      <div className="app-data-loading" role="status" aria-live="polite">
        <span className="app-data-loading-spinner" aria-hidden="true" />
        <span>Loading your records…</span>
      </div>
    )}
    <Routes>
      <Route
        path="/"
        element={role ? <Navigate to={`/${role}/dashboard`} replace /> : <LoginPage onLogin={acceptLogin} />}
      />
      <Route path="/owner/dashboard" element={<ProtectedPage role={role} userRole="owner"><OwnerDashboardPage /></ProtectedPage>} />
      <Route path="/owner/farmers" element={<ProtectedPage role={role} userRole="owner"><FarmerRecordsPage role="owner" /></ProtectedPage>} />
      <Route path="/owner/inventory" element={<ProtectedPage role={role} userRole="owner"><OwnerInventoryPage /></ProtectedPage>} />
      <Route path="/owner/transactions" element={<ProtectedPage role={role} userRole="owner"><OwnerTransactionsPage /></ProtectedPage>} />
      <Route path="/owner/stock-alerts" element={<ProtectedPage role={role} userRole="owner"><OwnerStockAlertsPage /></ProtectedPage>} />
      <Route path="/owner/reports" element={<ProtectedPage role={role} userRole="owner"><OwnerFinancialReportsPage /></ProtectedPage>} />
      <Route path="/owner/expenses" element={<ProtectedPage role={role} userRole="owner"><BusinessExpensesPage /></ProtectedPage>} />
      <Route path="/owner/staff" element={<ProtectedPage role={role} userRole="owner"><OwnerStaffManagementPage /></ProtectedPage>} />
      <Route path="/owner/deletion-approvals" element={<ProtectedPage role={role} userRole="owner"><OwnerDeletionApprovalsPage /></ProtectedPage>} />
      <Route path="/owner/audit-logs" element={<ProtectedPage role={role} userRole="owner"><OwnerAuditLogsPage /></ProtectedPage>} />
      <Route path="/staff/dashboard" element={<ProtectedPage role={role} userRole="staff"><StaffDashboardPage /></ProtectedPage>} />
      <Route path="/staff/farmers" element={<ProtectedPage role={role} userRole="staff"><FarmerRecordsPage role="staff" /></ProtectedPage>} />
      <Route path="/staff/inventory" element={<ProtectedPage role={role} userRole="staff"><StaffInventoryPage /></ProtectedPage>} />
      <Route path="/staff/sales" element={<ProtectedPage role={role} userRole="staff"><StaffSalesPage /></ProtectedPage>} />
      <Route path="/staff/payments" element={<ProtectedPage role={role} userRole="staff"><StaffPaymentsPage /></ProtectedPage>} />
      <Route path="/staff/cash-assistance" element={<ProtectedPage role={role} userRole="staff"><StaffCashAssistancePage /></ProtectedPage>} />
      <Route path="/staff/expenses" element={<ProtectedPage role={role} userRole="staff"><BusinessExpensesPage role="staff" /></ProtectedPage>} />
      <Route path="/staff/deletion-requests" element={<ProtectedPage role={role} userRole="staff"><StaffDeletionRequestsPage /></ProtectedPage>} />
      <Route path="/staff/data-import" element={<ProtectedPage role={role} userRole="staff"><StaffDataImportPage /></ProtectedPage>} />
      <Route path="*" element={<Navigate to={role ? `/${role}/dashboard` : "/"} replace />} />
    </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthenticatedApp />
    </BrowserRouter>
  );
}
