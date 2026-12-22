import { useState } from 'react';
import { Outlet, NavLink, useNavigate, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingCart,
  Grid2x2,
  ChefHat,
  Utensils,
  Boxes,
  Truck,
  Users,
  UserCog,
  BarChart3,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  Shield,
  UserCircle,
  Settings2,
  BriefcaseBusiness,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { SubscriptionRenewalModal } from '../../components/ui/SubscriptionRenewalModal';
import { useAuth } from '../../context/AuthContext';
import { usePos } from '../../context/PosContext';
import type { UserRole } from '../../types/domain';

// Fail closed: AI is visible only when the deployment explicitly enables it.
const AI_ASSISTANT_ENABLED = import.meta.env.VITE_AI_ASSISTANT_ENABLED === 'true';

const NAV_ITEMS: Array<{
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  end?: boolean;
}> = [
  { to: '/pos', label: 'Dashboard', icon: LayoutDashboard, roles: ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'SUPER_ADMIN'], end: true },
  { to: '/pos/counter', label: 'POS Counter', icon: ShoppingCart, roles: ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'SUPER_ADMIN'] },
  { to: '/pos/tables', label: 'Tables & Floor', icon: Grid2x2, roles: ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'SUPER_ADMIN'] },
  { to: '/pos/kitchen', label: 'Kitchen Display', icon: ChefHat, roles: ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF', 'SUPER_ADMIN'] },
  { to: '/pos/menu', label: 'Menu Manager', icon: Utensils, roles: ['OWNER', 'ADMIN', 'MANAGER', 'SUPER_ADMIN'] },
  { to: '/pos/business', label: 'Business Setup & Catalog', icon: BriefcaseBusiness, roles: ['OWNER', 'ADMIN', 'MANAGER', 'SUPER_ADMIN'] },
  { to: '/pos/inventory', label: 'Inventory & Recipes', icon: Boxes, roles: ['OWNER', 'ADMIN', 'MANAGER', 'KITCHEN_STAFF', 'SUPER_ADMIN'] },
  { to: '/pos/suppliers', label: 'Suppliers & POs', icon: Truck, roles: ['OWNER', 'ADMIN', 'MANAGER', 'SUPER_ADMIN'] },
  { to: '/pos/customers', label: 'Customer CRM', icon: Users, roles: ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'SUPER_ADMIN'] },
  { to: '/pos/staff', label: 'Staff & Roles', icon: UserCog, roles: ['OWNER', 'ADMIN', 'MANAGER', 'SUPER_ADMIN'] },
  { to: '/pos/reports', label: 'Finance & Reports', icon: BarChart3, roles: ['OWNER', 'ADMIN', 'MANAGER', 'SUPER_ADMIN'] },
  { to: '/pos/ai-assistant', label: 'AI Assistant', icon: Sparkles, roles: ['OWNER', 'ADMIN', 'MANAGER'] },
  { to: '/pos/sync', label: 'Offline Sync Engine', icon: Wifi, roles: ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF', 'SUPER_ADMIN'] },
  { to: '/pos/profile', label: 'Account Profile', icon: UserCircle, roles: ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF', 'SUPER_ADMIN'] },
  { to: '/pos/settings/payments', label: 'Payment Settings', icon: Settings2, roles: ['OWNER', 'ADMIN', 'MANAGER', 'SUPER_ADMIN'] },
];

export function PosLayout() {
  const navigate = useNavigate();
  const {
    user,
    tenant: authTenant,
    workspaces,
    isSuperAdmin,
    backendConnected,
    logout,
    theme,
    toggleTheme,
    platformSettings,
  } = useAuth();
  const {
    tenant: posTenant,
    orders,
    ingredients,
    syncQueue,
    simulateOffline,
    setSimulateOffline,
    isEffectivelyOnline,
    isSyncing,
    syncNow,
  } = usePos();

  const tenant = posTenant || authTenant;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [renewalModalOpen, setRenewalModalOpen] = useState(false);

  if (!user) return null;

  const trialDaysLeft = tenant
    ? Math.max(0, Math.ceil((new Date(tenant.trialEndDate).getTime() - Date.now()) / 86400000))
    : 0;
  const isTrialNearExpiry = Boolean(tenant && tenant.subscriptionStatus === 'TRIAL' && trialDaysLeft <= 3);
  const canRequestRenewal = ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(user.role);

  const pendingCount = syncQueue.filter((q) => q.status === 'PENDING' || q.status === 'SYNCING').length;
  const failedCount = syncQueue.filter((q) => q.status === 'FAILED').length;
  const activeKitchenCount = orders.filter(
    (o) =>
      o.status !== 'VOIDED' &&
      o.status !== 'REFUNDED' &&
      (o.kitchenStatus === 'PENDING' || o.kitchenStatus === 'PREPARING' || o.kitchenStatus === 'READY')
  ).length;
  const lowStockCount = ingredients.filter((i) => i.currentStock <= i.minStockLevel).length;

  let syncStatusLabel = 'Online • Synced to Cloudflare D1';
  let syncTone =
    'text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40';

  if (!backendConnected) {
    syncStatusLabel = 'Cloud Offline — Local IndexedDB Queue Active';
    syncTone = 'text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40';
  } else if (isSyncing) {
    syncStatusLabel = `Syncing • ${pendingCount} Remaining`;
    syncTone = 'text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40';
  } else if (failedCount > 0) {
    syncStatusLabel = `Sync Failed • ${failedCount} Retry Required`;
    syncTone = 'text-red-700 dark:text-red-300 border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40';
  } else if (!isEffectivelyOnline) {
    syncStatusLabel = `Offline • ${pendingCount} Local Unsynced`;
    syncTone = 'text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40';
  } else if (pendingCount > 0) {
    syncStatusLabel = `Cloud • ${pendingCount} Unsynced`;
    syncTone = 'text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40';
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => item.roles.includes(user.role) && (item.to !== '/pos/ai-assistant' || AI_ASSISTANT_ENABLED)
  );

  return (
    <div className="min-h-screen flex bg-[#FAF9F7] dark:bg-neutral-950 text-neutral-950 dark:text-neutral-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Dark Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-neutral-950 text-neutral-100 flex flex-col border-r border-neutral-800 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-neutral-800 shrink-0">
          <Link to="/" className="whitespace-nowrap">
            <BrandLogo inverted compact />
          </Link>
          <button type="button" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar" className="lg:hidden p-1 text-neutral-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-neutral-800 space-y-1">
          <div className="text-xs font-semibold text-white truncate">
            {tenant?.name || 'Restaurant Workspace'}
          </div>
          <div className="text-[11px] text-neutral-400 truncate">
            {user.role.replace('_', ' ')}
          </div>
          {tenant && (
            <div className="text-[10px] font-mono text-violet-300 truncate capitalize">
              {tenant.planId === 'free' ? 'Free Plan' : tenant.planId} ·{' '}
              {tenant.subscriptionStatus === 'TRIAL'
                ? `Trial (${Math.max(0, Math.ceil((new Date(tenant.trialEndDate).getTime() - Date.now()) / 86400000))}d left)`
                : tenant.subscriptionStatus}
            </div>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const navCount =
              item.to === '/pos/kitchen'
                ? activeKitchenCount
                : item.to === '/pos/inventory'
                  ? lowStockCount
                  : item.to === '/pos/sync'
                    ? pendingCount + failedCount
                    : 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-violet-600 text-white'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-900'
                  }`
                }
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {navCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums opacity-80 shrink-0">{navCount}</span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-neutral-800 space-y-2">
          {(workspaces.length > 1 || isSuperAdmin) && (
            <Link
              to="/workspaces"
              onClick={() => setSidebarOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-violet-300 hover:bg-neutral-900 transition-colors"
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span>Switch Workspace</span>
            </Link>
          )}
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-neutral-400 hover:text-white hover:bg-neutral-900 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-neutral-200 dark:border-neutral-700"
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Real Offline/Sync State Indicator */}
            <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${syncTone}`}>
              {isEffectivelyOnline ? <Wifi className="w-3.5 h-3.5 shrink-0" /> : <WifiOff className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate max-w-[200px] sm:max-w-none">{syncStatusLabel}</span>
            </div>

            {(pendingCount > 0 || failedCount > 0) && isEffectivelyOnline && (
              <button
                type="button"
                onClick={() => void syncNow()}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Simulate Offline Toggle */}
            <button
              type="button"
              onClick={() => setSimulateOffline(!simulateOffline)}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                simulateOffline
                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                  : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" />
              {simulateOffline ? 'Offline Simulated (On)' : 'Simulate Offline'}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {tenant && (tenant.subscriptionStatus === 'SUSPENDED' || tenant.subscriptionStatus === 'EXPIRED') && (
          <div className="px-4 sm:px-6 py-2.5 border-b border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-900 dark:text-red-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Workspace Subscription {tenant.subscriptionStatus}:</strong> Read-only mode active. Cloud POS writes and order creation are paused until renewed.
            </span>
            <div className="flex items-center gap-3">
              {canRequestRenewal && (
                <button
                  type="button"
                  onClick={() => setRenewalModalOpen(true)}
                  className="px-3 py-1 rounded-md bg-red-700 text-white font-semibold hover:bg-red-800 whitespace-nowrap"
                >
                  Request Plan Renewal Invoice
                </button>
              )}
              <a href="mailto:hello.bugichugistudio@gmail.com" className="font-semibold underline whitespace-nowrap">
                Billing Support
              </a>
            </div>
          </div>
        )}

        {tenant && isTrialNearExpiry && (
          <div className="px-4 sm:px-6 py-2 border-b border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>{trialDaysLeft === 0 ? '14-Day Trial Ends Today:' : `Trial Expiring in ${trialDaysLeft} Day${trialDaysLeft === 1 ? '' : 's'}:`}</strong> Submit a renewal invoice request to keep cloud billing active without interruption.
            </span>
            {canRequestRenewal && (
              <button
                type="button"
                onClick={() => setRenewalModalOpen(true)}
                className="px-3 py-1 rounded-md bg-amber-700 text-white font-semibold hover:bg-amber-800 whitespace-nowrap"
              >
                Request Renewal Invoice
              </button>
            )}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      {tenant && (
        <SubscriptionRenewalModal
          open={renewalModalOpen}
          onClose={() => setRenewalModalOpen(false)}
          tenant={tenant}
          annualDiscountPercent={platformSettings.annualDiscountPercent}
        />
      )}
    </div>
  );
}
