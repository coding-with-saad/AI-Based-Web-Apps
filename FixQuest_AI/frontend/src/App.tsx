import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { LoaderCircle } from "lucide-react";

import {
  RequireAdmin,
  RequireAuth,
  RequireGuest,
} from "./components/auth/RouteGuards";
import { AppShell } from "./components/layout/AppShell";
import { PublicShell } from "./components/layout/PublicShell";

// Route-level code splitting keeps the initial bundle small; each page loads on
// first navigation and is cached afterwards.
const AdminPage = lazy(() =>
  import("./pages/AdminPage").then((module) => ({ default: module.AdminPage })),
);
const ApplianceDetailPage = lazy(() =>
  import("./pages/ApplianceDetailPage").then((module) => ({
    default: module.ApplianceDetailPage,
  })),
);
const AppliancesPage = lazy(() =>
  import("./pages/AppliancesPage").then((module) => ({
    default: module.AppliancesPage,
  })),
);
const LoginPage = lazy(() =>
  import("./pages/AuthPages").then((module) => ({ default: module.LoginPage })),
);
const RegisterPage = lazy(() =>
  import("./pages/AuthPages").then((module) => ({ default: module.RegisterPage })),
);
const ForgotPasswordPage = lazy(() =>
  import("./pages/AuthPages").then((module) => ({
    default: module.ForgotPasswordPage,
  })),
);
const ConversationDetailPage = lazy(() =>
  import("./pages/ConversationDetailPage").then((module) => ({
    default: module.ConversationDetailPage,
  })),
);
const ConversationsPage = lazy(() =>
  import("./pages/ConversationsPage").then((module) => ({
    default: module.ConversationsPage,
  })),
);
const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((module) => ({
    default: module.DashboardPage,
  })),
);
const DiagnosesPage = lazy(() =>
  import("./pages/DiagnosesPage").then((module) => ({
    default: module.DiagnosesPage,
  })),
);
const DiagnosisDetailPage = lazy(() =>
  import("./pages/DiagnosisDetailPage").then((module) => ({
    default: module.DiagnosisDetailPage,
  })),
);
const LandingPage = lazy(() =>
  import("./pages/LandingPage").then((module) => ({
    default: module.LandingPage,
  })),
);
const MaintenancePage = lazy(() =>
  import("./pages/MaintenancePage").then((module) => ({
    default: module.MaintenancePage,
  })),
);
const NewDiagnosisPage = lazy(() =>
  import("./pages/NewDiagnosisPage").then((module) => ({
    default: module.NewDiagnosisPage,
  })),
);
const NotificationsPage = lazy(() =>
  import("./pages/NotificationsPage").then((module) => ({
    default: module.NotificationsPage,
  })),
);
const ProfilePage = lazy(() =>
  import("./pages/AccountPages").then((module) => ({
    default: module.ProfilePage,
  })),
);
const TechniciansPage = lazy(() =>
  import("./pages/TechniciansPage").then((module) => ({
    default: module.TechniciansPage,
  })),
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((module) => ({
    default: module.NotFoundPage,
  })),
);
const WarrantyDetailPage = lazy(() =>
  import("./pages/WarrantyDetailPage").then((module) => ({
    default: module.WarrantyDetailPage,
  })),
);
const WarrantiesPage = lazy(() =>
  import("./pages/WarrantiesPage").then((module) => ({
    default: module.WarrantiesPage,
  })),
);

function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[40vh] items-center justify-center gap-3 text-sm text-muted"
    >
      <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
      Loading…
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<PublicShell />}>
          <Route index element={<LandingPage />} />
          <Route
            path="login"
            element={
              <RequireGuest>
                <LoginPage />
              </RequireGuest>
            }
          />
          <Route
            path="register"
            element={
              <RequireGuest>
                <RegisterPage />
              </RequireGuest>
            }
          />
          <Route
            path="forgot-password"
            element={
              <RequireGuest>
                <ForgotPasswordPage />
              </RequireGuest>
            }
          />
        </Route>

        <Route
          path="app"
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="appliances" element={<AppliancesPage />} />
          <Route path="appliances/:id" element={<ApplianceDetailPage />} />
          <Route path="diagnoses" element={<DiagnosesPage />} />
          <Route path="diagnoses/new" element={<NewDiagnosisPage />} />
          <Route path="diagnoses/:id" element={<DiagnosisDetailPage />} />
          <Route path="conversations" element={<ConversationsPage />} />
          <Route path="conversations/:id" element={<ConversationDetailPage />} />
          <Route path="maintenance" element={<MaintenancePage />} />
          <Route path="warranties" element={<WarrantiesPage />} />
          <Route path="warranties/:id" element={<WarrantyDetailPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="technicians" element={<TechniciansPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route
            path="admin"
            element={
              <RequireAdmin>
                <AdminPage />
              </RequireAdmin>
            }
          />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
