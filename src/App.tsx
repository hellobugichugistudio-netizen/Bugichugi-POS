import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { PosProvider } from './context/PosContext';
import {
  RequireAuthenticatedGoogle,
  RequirePosAuth,
  RequireSuperAdmin,
  RequirePaymentSettingsRole,
  RequireWorkspaceRoles,
} from './components/RouteGuards';
import { ErrorBoundary } from './components/ErrorBoundary';

const LandingPage = lazy(() => import('./pages/public/LandingPage').then((m) => ({ default: m.LandingPage })));
const FeaturesPage = lazy(() => import('./pages/public/FeaturesPage').then((m) => ({ default: m.FeaturesPage })));
const SolutionsPage = lazy(() => import('./pages/public/SolutionsPage').then((m) => ({ default: m.SolutionsPage })));
const PricingPage = lazy(() => import('./pages/public/PricingPage').then((m) => ({ default: m.PricingPage })));
const ProductDemoPage = lazy(() => import('./pages/public/ProductDemoPage').then((m) => ({ default: m.ProductDemoPage })));
const SupportFaqPage = lazy(() => import('./pages/public/SupportFaqPage').then((m) => ({ default: m.SupportFaqPage })));
const LegalPage = lazy(() => import('./pages/public/LegalPage').then((m) => ({ default: m.LegalPage })));
const GuidedWalkthroughPage = lazy(() => import('./pages/public/GuidedWalkthroughPage').then((m) => ({ default: m.GuidedWalkthroughPage })));
const NotFoundPage = lazy(() => import('./pages/public/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const LoginPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.LoginPage })));
const RegisterBusinessPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.RegisterBusinessPage })));
const ForgotResetPasswordPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.ForgotResetPasswordPage })));
const AccountProfilePage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.AccountProfilePage })));
const StagingBootstrapPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.StagingBootstrapPage })));
const ClaimAdminPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.ClaimAdminPage })));
const WorkspaceSelectPage = lazy(() => import('./pages/auth/AuthPages').then((m) => ({ default: m.WorkspaceSelectPage })));

const PosLayout = lazy(() => import('./pages/pos/PosLayout').then((m) => ({ default: m.PosLayout })));
const DashboardPage = lazy(() => import('./pages/pos/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PosCounterPage = lazy(() => import('./pages/pos/PosCounterPage').then((m) => ({ default: m.PosCounterPage })));
const TablesPage = lazy(() => import('./pages/pos/TablesPage').then((m) => ({ default: m.TablesPage })));
const KitchenDisplayPage = lazy(() => import('./pages/pos/KitchenDisplayPage').then((m) => ({ default: m.KitchenDisplayPage })));
const MenuManagementPage = lazy(() => import('./pages/pos/MenuManagementPage').then((m) => ({ default: m.MenuManagementPage })));
const InventoryRecipesPage = lazy(() => import('./pages/pos/InventoryRecipesPage').then((m) => ({ default: m.InventoryRecipesPage })));
const SuppliersPurchasingPage = lazy(() => import('./pages/pos/SuppliersPurchasingPage').then((m) => ({ default: m.SuppliersPurchasingPage })));
const CustomersCrmPage = lazy(() => import('./pages/pos/CustomersCrmPage').then((m) => ({ default: m.CustomersCrmPage })));
const StaffManagementPage = lazy(() => import('./pages/pos/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage })));
const FinanceReportsPage = lazy(() => import('./pages/pos/FinanceReportsPage').then((m) => ({ default: m.FinanceReportsPage })));
const AIAssistantPage = lazy(() => import('./pages/pos/AIAssistantPage').then((m) => ({ default: m.AIAssistantPage })));
const AI_ASSISTANT_ENABLED = import.meta.env.VITE_AI_ASSISTANT_ENABLED === 'true';
const OfflineSyncPage = lazy(() => import('./pages/pos/OfflineSyncPage').then((m) => ({ default: m.OfflineSyncPage })));
const PaymentSettingsPage = lazy(() => import('./pages/pos/PaymentSettingsPage').then((m) => ({ default: m.PaymentSettingsPage })));
const UniversalBusinessPage = lazy(() => import('./pages/pos/UniversalBusinessPage').then((m) => ({ default: m.UniversalBusinessPage })));
const SuperAdminWorkspace = lazy(() => import('./pages/admin/SuperAdminWorkspace').then((m) => ({ default: m.SuperAdminWorkspace })));

function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

function RouteFallback() {
  return (
    <div className="min-h-screen bg-white dark:bg-[#09090B] flex items-center justify-center text-xs font-medium text-neutral-500">
      Loading Bugichugi POS module...
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <ScrollManager />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/features" element={<FeaturesPage />} />
              <Route path="/solutions" element={<SolutionsPage />} />
              <Route path="/ai-intelligence" element={<Navigate to="/features" replace />} />
              <Route path="/pricing" element={<PricingPage />} />
              <Route path="/demo" element={<ProductDemoPage />} />
              <Route path="/faq" element={<SupportFaqPage />} />
              <Route path="/support" element={<SupportFaqPage />} />
              <Route path="/privacy" element={<LegalPage mode="privacy" />} />
              <Route path="/terms" element={<LegalPage mode="terms" />} />
              <Route path="/data-protection" element={<LegalPage mode="data-protection" />} />
              <Route path="/walkthrough" element={<GuidedWalkthroughPage />} />

              <Route path="/auth/login" element={<LoginPage />} />
          <Route path="/auth/bootstrap" element={<StagingBootstrapPage />} />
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
                <Route index element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER", "CASHIER", "KITCHEN_STAFF"]}><DashboardPage /></RequireWorkspaceRoles>} />
                <Route path="counter" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER", "CASHIER"]}><PosCounterPage /></RequireWorkspaceRoles>} />
                <Route path="tables" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER", "CASHIER"]}><TablesPage /></RequireWorkspaceRoles>} />
                <Route path="kitchen" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER", "CASHIER", "KITCHEN_STAFF"]}><KitchenDisplayPage /></RequireWorkspaceRoles>} />
                <Route path="menu" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER"]}><MenuManagementPage /></RequireWorkspaceRoles>} />
                <Route path="business" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER"]}><UniversalBusinessPage /></RequireWorkspaceRoles>} />
                <Route path="inventory" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER"]}><InventoryRecipesPage /></RequireWorkspaceRoles>} />
                <Route path="suppliers" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER"]}><SuppliersPurchasingPage /></RequireWorkspaceRoles>} />
                <Route path="customers" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER", "CASHIER"]}><CustomersCrmPage /></RequireWorkspaceRoles>} />
                <Route path="staff" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER"]}><StaffManagementPage /></RequireWorkspaceRoles>} />
                <Route path="reports" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER"]}><FinanceReportsPage /></RequireWorkspaceRoles>} />
                <Route path="ai-assistant" element={AI_ASSISTANT_ENABLED ? <RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER"]}><AIAssistantPage /></RequireWorkspaceRoles> : <Navigate to="/pos" replace />} />
                <Route path="sync" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER", "CASHIER", "KITCHEN_STAFF"]}><OfflineSyncPage /></RequireWorkspaceRoles>} />
                <Route path="profile" element={<RequireWorkspaceRoles roles={["OWNER", "ADMIN", "MANAGER", "CASHIER", "KITCHEN_STAFF"]}><AccountProfilePage /></RequireWorkspaceRoles>} />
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

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
