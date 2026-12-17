import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BOOTSTRAP_OWNER_EMAIL } from '../services/firebase';
import { normalizeEmailLower } from '../services/firestoreData';

export function WorkspaceSyncRecoveryCard({ title }: { title: string }) {
  const { firebaseUser, workspaceError, retryWorkspaceSync, logout, isAuthLoading } = useAuth();
  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full p-6 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-neutral-900 space-y-4">
        <div className="font-display font-bold text-lg">{title}</div>
        <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Signed in as <span className="font-semibold">{firebaseUser?.email}</span>, but Cloud Firestore membership verification failed:
        </p>
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 break-words">
          {workspaceError}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isAuthLoading}
            onClick={() => void retryWorkspaceSync()}
            className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-60"
          >
            {isAuthLoading ? 'Retrying...' : 'Retry Cloud Sync'}
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

export function RequireAuthenticatedGoogle({ children }: { children: React.ReactNode }) {
  const { firebaseUser, isAuthReady } = useAuth();
  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">
        Verifying Google session...
      </div>
    );
  }
  // A Firebase session alone is insufficient: only verified Google identities
  // may enter authenticated application routes.
  if (!firebaseUser || !firebaseUser.emailVerified) {
    return <Navigate to="/auth/login" replace />;
  }
  return <>{children}</>;
}

export function RequirePosAuth({ children }: { children: React.ReactNode }) {
  const { user, firebaseUser, workspaceError, isAuthReady } = useAuth();
  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">
        Verifying workspace session...
      </div>
    );
  }
  if (!firebaseUser || !firebaseUser.emailVerified) {
    return <Navigate to="/auth/login" replace />;
  }
  if (workspaceError && !user) {
    return <WorkspaceSyncRecoveryCard title="Unable to Load Restaurant Workspace" />;
  }
  if (!user) {
    return <Navigate to="/workspaces" replace />;
  }
  if (user.role === 'SUPER_ADMIN' && !user.tenantId) {
    return <Navigate to="/admin" replace />;
  }
  return <>{children}</>;
}

export function RequireSuperAdmin({ children }: { children: React.ReactNode }) {
  const { user, firebaseUser, isSuperAdmin, workspaceError, isAuthReady, selectWorkspace } = useAuth();
  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">
        Verifying Super Admin session...
      </div>
    );
  }
  if (!firebaseUser || !firebaseUser.emailVerified) {
    return <Navigate to="/auth/login" replace />;
  }
  if (workspaceError && !user) {
    return <WorkspaceSyncRecoveryCard title="Unable to Verify Super Admin Session" />;
  }
  if (!user) {
    return <Navigate to="/workspaces" replace />;
  }
  const isVerifiedBootstrapOwner =
    Boolean(firebaseUser.emailVerified) &&
    normalizeEmailLower(firebaseUser.email) === BOOTSTRAP_OWNER_EMAIL;

  if (!isVerifiedBootstrapOwner || user.role !== 'SUPER_ADMIN') {
    if (isSuperAdmin && isVerifiedBootstrapOwner && user.role !== 'SUPER_ADMIN') {
      return (
        <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center p-4">
          <div className="max-w-md w-full p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
            <h2 className="font-display font-bold text-lg">Switch to Central Super Admin?</h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-300">
              You are currently viewing a restaurant workspace. Switch context to open the Central Super Admin Control Center.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void selectWorkspace('__ADMIN__')}
                className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
              >
                Open Super Admin
              </button>
              <Link
                to="/pos"
                className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium"
              >
                Return to POS
              </Link>
            </div>
          </div>
        </div>
      );
    }
    return <Navigate to={firebaseUser ? '/workspaces' : '/auth/login'} replace />;
  }
  return <>{children}</>;
}


/** Restricts workspace payment configuration to trusted operational roles. */
export function RequirePaymentSettingsRole({ children }: { children: React.ReactNode }) {
  const { user, firebaseUser, isAuthReady } = useAuth();
  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center text-xs text-neutral-500">
        Verifying payment settings access...
      </div>
    );
  }
  if (!firebaseUser || !user) {
    return <Navigate to={firebaseUser ? '/workspaces' : '/auth/login'} replace />;
  }
  if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(user.role)) {
    return <Navigate to="/pos" replace />;
  }
  return <>{children}</>;
}
