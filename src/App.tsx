import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { PosProvider } from './context/PosContext';
import {
  RequireAuthenticatedGoogle,
  RequirePosAuth,
  RequireSuperAdmin,
  RequirePaymentSettingsRole,
} from './components/RouteGuards';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './pages/public/LandingPage';
import {
  LoginPage,
  RegisterBusinessPage,
  ForgotResetPasswordPage,
  AccountProfilePage,
  ClaimAdminPage,
  WorkspaceSelectPage,
} from './pages/auth/AuthPages';
import { PosLayout } from './pages/pos/PosLayout';
import { DashboardPage } from './pages/pos/DashboardPage';
import { PosCounterPage } from './pages/pos/PosCounterPage';
import { TablesPage } from './pages/pos/TablesPage';
import { KitchenDisplayPage } from './pages/pos/KitchenDisplayPage';
import { MenuManagementPage } from './pages/pos/MenuManagementPage';
import { InventoryRecipesPage } from './pages/pos/InventoryRecipesPage';
import { SuppliersPurchasingPage } from './pages/pos/SuppliersPurchasingPage';
import { CustomersCrmPage } from './pages/pos/CustomersCrmPage';
import { StaffManagementPage } from './pages/pos/StaffManagementPage';
import { FinanceReportsPage } from './pages/pos/FinanceReportsPage';
import { OfflineSyncPage } from './pages/pos/OfflineSyncPage';
import { PaymentSettingsPage } from './pages/pos/PaymentSettingsPage';
import { SuperAdminWorkspace } from './pages/admin/SuperAdminWorkspace';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth/login" element={<LoginPage />} />
            <Route path="/auth/claim-admin" element={<ClaimAdminPage />} />
            <Route path="/auth/register" element={<RegisterBusinessPage />} />
            <Route path="/auth/forgot-password" element={<ForgotResetPasswordPage mode="forgot" />} />
            <Route path="/auth/reset-password" element={<ForgotResetPasswordPage mode="reset" />} />
            <Route
              path="/workspaces"
              element={
                <RequireAuthenticatedGoogle>
                  <WorkspaceSelectPage />
                </RequireAuthenticatedGoogle>
              }
            />

            <Route
              path="/pos"
              element={
                <RequirePosAuth>
                  <PosProvider>
                    <PosLayout />
                  </PosProvider>
                </RequirePosAuth>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="counter" element={<PosCounterPage />} />
              <Route path="tables" element={<TablesPage />} />
              <Route path="kitchen" element={<KitchenDisplayPage />} />
              <Route path="menu" element={<MenuManagementPage />} />
              <Route path="inventory" element={<InventoryRecipesPage />} />
              <Route path="suppliers" element={<SuppliersPurchasingPage />} />
              <Route path="customers" element={<CustomersCrmPage />} />
              <Route path="staff" element={<StaffManagementPage />} />
              <Route path="reports" element={<FinanceReportsPage />} />
              <Route path="sync" element={<OfflineSyncPage />} />
              <Route path="profile" element={<AccountProfilePage />} />
              <Route path="settings/payments" element={<RequirePaymentSettingsRole><PaymentSettingsPage /></RequirePaymentSettingsRole>} />
            </Route>

            <Route
              path="/admin/*"
              element={
                <RequireSuperAdmin>
                  <SuperAdminWorkspace />
                </RequireSuperAdmin>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
