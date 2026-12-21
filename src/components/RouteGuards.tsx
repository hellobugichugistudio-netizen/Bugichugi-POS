import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/domain';

export function WorkspaceSyncRecoveryCard({ title }: { title: string }) {
  const { user, workspaceError, retryWorkspaceSync, logout, isAuthLoading } = useAuth();
  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full p-6 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-neutral-900 space-y-4">
        <div className="font-display font-bold text-lg">{title}</div>
        <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Signed in as <span className="font-semibold">{user?.email}</span>, but the Cloudflare workspace could not be synchronized:
        </p>
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 break-words">
          {workspaceError}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={isAuthLoading} onClick={() => void retryWorkspaceSync()}
            className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-60">
            {isAuthLoading ? 'Retrying...' : 'Retry Cloud Sync'}
          </button>
          <button type="button" onClick={() => void logout()}
            className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

export function RequireAuthenticatedGoogle({ children }: { children: React.ReactNode }) {
  const { user, isAuthReady } = useAuth();
  if (!isAuthReady) {
    return <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">Verifying Cloudflare session...</div>;
  }
  if (!user) return <Navigate to="/auth/login" replace />;
  return <>{children}</>;
}

export function RequirePosAuth({ children }: { children: React.ReactNode }) {
  const { user, workspaceError, isAuthReady } = useAuth();
  if (!isAuthReady) {
    return <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">Verifying workspace session...</div>;
  }
  if (workspaceError && user) return <WorkspaceSyncRecoveryCard title="Unable to Load Workspace" />;
  if (!user) return <Navigate to="/auth/login" replace />;
  if (user.role === 'SUPER_ADMIN') return <Navigate to="/auth/login" replace />;
  return <>{children}</>;
}

export function RequireSuperAdmin({ children }: { children: React.ReactNode }) {
  const { user, isAuthReady } = useAuth();
  if (!isAuthReady) {
    return <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">Verifying platform access...</div>;
  }
  // The legacy SaaS Super Admin console is not part of the Cloudflare POS cutover.
  if (!user) return <Navigate to="/auth/login" replace />;
  return <Navigate to="/pos" replace />;
}

/** Restricts workspace payment configuration to trusted operational roles. */
export function RequirePaymentSettingsRole({ children }: { children: React.ReactNode }) {
  const { user, isAuthReady } = useAuth();
  if (!isAuthReady) {
    return <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">Verifying payment settings access...</div>;
  }
  if (!user) return <Navigate to="/auth/login" replace />;
  if (!['OWNER', 'ADMIN', 'MANAGER', 'SUPER_ADMIN'].includes(user.role)) return <Navigate to="/pos" replace />;
  return <>{children}</>;
}


/** Protects workspace routes even when a user enters a URL directly. */
export function RequireWorkspaceRoles({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  const { user, isAuthReady } = useAuth();
  if (!isAuthReady) {
    return <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">Verifying workspace permissions...</div>;
  }
  if (!user) return <Navigate to="/auth/login" replace />;
  if (user.role === 'SUPER_ADMIN' || !roles.includes(user.role)) return <Navigate to="/pos" replace />;
  return <>{children}</>;
}
