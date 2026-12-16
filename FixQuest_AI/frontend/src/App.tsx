import { Route, Routes } from "react-router-dom";

import {
  RequireAdmin,
  RequireAuth,
  RequireGuest,
} from "./components/auth/RouteGuards";
import { AppShell } from "./components/layout/AppShell";
import { PublicShell } from "./components/layout/PublicShell";
import { AdminPage } from "./pages/AdminPage";
import { ApplianceDetailPage } from "./pages/ApplianceDetailPage";
import { AppliancesPage } from "./pages/AppliancesPage";
import { LoginPage, ForgotPasswordPage, RegisterPage } from "./pages/AuthPages";
import { ConversationDetailPage } from "./pages/ConversationDetailPage";
import { ConversationsPage } from "./pages/ConversationsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DiagnosesPage } from "./pages/DiagnosesPage";
import { DiagnosisDetailPage } from "./pages/DiagnosisDetailPage";
import { LandingPage } from "./pages/LandingPage";
import { MaintenancePage } from "./pages/MaintenancePage";
import { NewDiagnosisPage } from "./pages/NewDiagnosisPage";
import { ProfilePage } from "./pages/AccountPages";
import { TechniciansPage } from "./pages/TechniciansPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { WarrantyDetailPage } from "./pages/WarrantyDetailPage";
import { WarrantiesPage } from "./pages/WarrantiesPage";

export function AppRoutes() {
  return (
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
  );
}
