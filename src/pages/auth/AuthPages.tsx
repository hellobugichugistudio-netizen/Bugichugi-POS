import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  KeyRound,
  CheckCircle2,
  Cloud,
  LogIn,
  Building2,
  Plus,
  RefreshCw,
  LogOut,
  Shield,
  Download,
  Upload,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { SubscriptionRenewalModal } from '../../components/ui/SubscriptionRenewalModal';
import { useAuth } from '../../context/AuthContext';
import { usePos } from '../../context/PosContext';
import { apiRequest } from '../../services/api';
import { BOOTSTRAP_OWNER_EMAIL } from '../../services/firebase';
import { normalizeEmailLower } from '../../services/firestoreData';
import { formatBDT } from '../../utils/money';

export function LoginPage() {
  const navigate = useNavigate();
  const {
    signInWithGoogle,
    user,
    firebaseUser,
    workspaces,
    isSuperAdmin,
    workspaceError,
    retryWorkspaceSync,
    logout,
    hasClaimedAdmin,
    backendConnected,
    isAuthLoading,
    isAuthReady,
  } = useAuth();
  const [error, setError] = useState('');
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  // If the user is already signed in with Google, redirect cleanly instead of leaving them on Login
  useEffect(() => {
    if (!isAuthReady || !firebaseUser || workspaceError) return;
    if (user?.role === 'SUPER_ADMIN' && !user.tenantId) {
      navigate('/admin', { replace: true });
      return;
    }
    if (workspaces.length > 1 || (isSuperAdmin && workspaces.length > 0)) {
      navigate('/workspaces', { replace: true });
      return;
    }
    if (user?.tenantId) {
      navigate('/pos', { replace: true });
      return;
    }
    if (firebaseUser.emailVerified && workspaces.length === 0 && !isSuperAdmin) {
      setNeedsOnboarding(true);
    }
  }, [isAuthReady, firebaseUser, user, workspaces.length, isSuperAdmin, workspaceError, navigate]);

  const handleGoogleLogin = async () => {
    setError('');
    setNeedsOnboarding(false);
    try {
      const result = await signInWithGoogle();
      if (result.user) {
        if (result.isSuperAdmin && result.workspacesCount > 0) {
          navigate('/workspaces');
        } else if (result.user.role === 'SUPER_ADMIN') {
          navigate('/admin');
        } else if (result.workspacesCount > 1) {
          navigate('/workspaces');
        } else {
          navigate('/pos');
        }
      } else if (result.needsOnboarding) {
        setNeedsOnboarding(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/">
            <BrandLogo showSubtext />
          </Link>
          <Link to="/" className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to site
          </Link>
        </div>

        <div className="p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mb-1">
              <Cloud className="w-3.5 h-3.5" />
              {backendConnected ? 'Cloud Firestore Persistent Storage Ready' : 'Cloud Firestore Unreachable'}
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight">Sign in to Bugichugi POS</h1>
            <p className="text-xs text-neutral-500 mt-1">
              Verified Google Authentication with persistent Cloud Firestore tenant isolation
            </p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              disabled={isAuthLoading}
              onClick={() => void handleGoogleLogin()}
              className="w-full py-3 px-4 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-violet-700 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {isAuthLoading ? 'Verifying Google Session...' : 'Sign in with Google (Cloud Production)'}
            </button>

            {workspaceError && firebaseUser && (
              <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs space-y-2.5">
                <div className="font-semibold text-amber-900 dark:text-amber-200">
                  Signed in as {firebaseUser.email}, but Cloud workspace sync hit an error
                </div>
                <p className="text-amber-800 dark:text-amber-300">{workspaceError}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isAuthLoading}
                    onClick={() => void retryWorkspaceSync()}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold hover:bg-violet-700 inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isAuthLoading ? 'animate-spin' : ''}`} />
                    Retry Cloud Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 font-medium"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            )}

            {needsOnboarding && (
              <div className="p-3.5 rounded-lg border border-violet-300 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/30 text-xs space-y-2">
                <div className="font-semibold text-neutral-900 dark:text-white">
                  Signed in as {firebaseUser?.email}
                </div>
                <p className="text-neutral-600 dark:text-neutral-300">
                  No active cloud business workspace was found for this Google account yet.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    to="/auth/register"
                    className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold hover:bg-violet-700"
                  >
                    Create 14-Day Free Trial Workspace
                  </Link>
                  {!hasClaimedAdmin && normalizeEmailLower(firebaseUser?.email) === BOOTSTRAP_OWNER_EMAIL && (
                    <Link
                      to="/auth/claim-admin"
                      className="px-3 py-1.5 rounded-lg border border-violet-400 text-violet-700 dark:text-violet-300 font-semibold"
                    >
                      Claim Super Admin
                    </Link>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">
                {error}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              Individual Staff &amp; Client Access
            </div>
            <p className="text-[11px] text-neutral-500 leading-relaxed">
              Restaurant owners, managers, cashiers, and kitchen staff sign in with their own Google email address. Invited staff are linked to their assigned restaurant workspace automatically.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Link
                to="/auth/register"
                className="px-3 py-2.5 rounded-lg bg-violet-600 text-white text-xs font-semibold text-center hover:bg-violet-700 transition-colors"
              >
                Start 14-Day Free Trial
              </Link>
              <Link
                to="/#contact"
                className="px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-center hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
              >
                Contact Sales
              </Link>
            </div>
          </div>

          {!hasClaimedAdmin && backendConnected && (
            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
              <Link
                to="/auth/claim-admin"
                className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                First-Run Setup: Claim Production Super Admin
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ClaimAdminPage() {
  const navigate = useNavigate();
  const { claimProductionAdmin, hasClaimedAdmin, backendConnected, firebaseUser, isAuthLoading } = useAuth();
  const [displayName, setDisplayName] = useState('Bugichugi Studio Super Admin');
  const [error, setError] = useState('');

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await claimProductionAdmin(displayName);
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim Super Admin account.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/">
            <BrandLogo showSubtext />
          </Link>
          <Link to="/auth/login" className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white">
            <ArrowLeft className="w-3.5 h-3.5" /> Login
          </Link>
        </div>

        <div className="p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight">Production Super Admin Setup</h1>
              <p className="text-xs text-neutral-500 mt-1">
                Atomic, one-time Cloud Firestore claim for Bugichugi POS Control Center.
              </p>
            </div>
          </div>

          {!backendConnected ? (
            <div className="p-4 rounded-lg border border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 space-y-1">
              <div className="font-semibold">Cloud Persistence Required</div>
              <p>
                Production Super Admin claim cannot run while Cloud Firestore is unreachable. Verified Google authentication is required.
              </p>
            </div>
          ) : hasClaimedAdmin ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-semibold">Admin Claim Permanently Locked</div>
                <p>
                  The first production Super Admin account has already been permanently recorded in Cloud Firestore. Repeated claims are blocked by database security rules.
                </p>
              </div>
              <Link
                to="/auth/login"
                className="block w-full text-center py-2.5 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-sm font-semibold"
              >
                Go to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={(e) => void handleClaim(e)} className="space-y-4">
              <div className="p-3.5 rounded-lg bg-neutral-100 dark:bg-neutral-800/70 text-xs text-neutral-700 dark:text-neutral-300 space-y-1.5">
                <div className="font-semibold">Authorized Owner Verification</div>
                <p>
                  Cloud Firestore rules permit first-run initialization strictly for verified Google account{' '}
                  <span className="font-mono font-semibold">{BOOTSTRAP_OWNER_EMAIL}</span>. Once executed, the lock document in Cloud Firestore becomes immutable.
                </p>
                {firebaseUser && (
                  <div className="pt-1 font-mono text-[11px] text-violet-700 dark:text-violet-300">
                    Current Google session: {firebaseUser.email}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Administrator Display Name</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
                />
              </div>

              {error && <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">{error}</div>}

              <button
                type="submit"
                disabled={isAuthLoading}
                className="w-full py-2.5 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-colors disabled:opacity-60"
              >
                {isAuthLoading ? 'Claiming in Cloud Firestore...' : 'Verify Google & Claim Production Super Admin'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function WorkspaceSelectPage() {
  const navigate = useNavigate();
  const {
    firebaseUser,
    workspaces,
    isSuperAdmin,
    hasClaimedAdmin,
    workspaceError,
    selectWorkspace,
    retryWorkspaceSync,
    logout,
    isAuthLoading,
  } = useAuth();
  const [selectErr, setSelectErr] = useState('');

  if (!firebaseUser) return null;

  const handleOpenTenant = async (tenantId: string) => {
    setSelectErr('');
    try {
      await selectWorkspace(tenantId);
      navigate('/pos');
    } catch (err) {
      setSelectErr(err instanceof Error ? err.message : 'Unable to open workspace.');
    }
  };

  const handleOpenAdmin = async () => {
    setSelectErr('');
    try {
      await selectWorkspace('__ADMIN__');
      navigate('/admin');
    } catch (err) {
      setSelectErr(err instanceof Error ? err.message : 'Unable to open Central Super Admin.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link to="/">
            <BrandLogo showSubtext />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              Public Home
            </Link>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <Cloud className="w-3.5 h-3.5" />
                Verified Google Session · {firebaseUser.email}
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight mt-1">Select Cloud Workspace</h1>
              <p className="text-xs text-neutral-500 mt-0.5">
                Choose a verified restaurant workspace or provision a new 14-day free trial outlet.
              </p>
            </div>
            <Link
              to="/auth/register"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 whitespace-nowrap self-start"
            >
              <Plus className="w-3.5 h-3.5" />
              New Restaurant Workspace
            </Link>
          </div>

          {workspaceError && (
            <div className="p-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs space-y-2">
              <div className="font-semibold text-amber-900 dark:text-amber-200">Cloud Sync Warning</div>
              <p className="text-amber-800 dark:text-amber-300">{workspaceError}</p>
              <button
                type="button"
                disabled={isAuthLoading}
                onClick={() => void retryWorkspaceSync()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isAuthLoading ? 'animate-spin' : ''}`} />
                Retry Cloud Sync
              </button>
            </div>
          )}

          {selectErr && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-600">{selectErr}</div>}

          {isSuperAdmin && (
            <div className="p-4 rounded-xl border border-violet-300 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-display font-semibold text-sm">Bugichugi Central Super Admin</div>
                  <div className="text-xs text-neutral-600 dark:text-neutral-300">
                    Manage platform clients, subscriptions, trial extensions, and multi-industry entitlements.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={isAuthLoading}
                onClick={() => void handleOpenAdmin()}
                className="px-4 py-2 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-violet-700 whitespace-nowrap"
              >
                Open Super Admin
              </button>
            </div>
          )}

          {!hasClaimedAdmin && normalizeEmailLower(firebaseUser.email) === BOOTSTRAP_OWNER_EMAIL && (
            <div className="p-4 rounded-xl border border-violet-300 dark:border-violet-800 bg-violet-50/50 dark:bg-violet-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-semibold">Production Super Admin Not Yet Claimed</div>
                <p className="text-neutral-600 dark:text-neutral-400 mt-0.5">
                  Initialize your permanent Central Super Admin record in Cloud Firestore.
                </p>
              </div>
              <Link
                to="/auth/claim-admin"
                className="px-3.5 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 whitespace-nowrap"
              >
                Claim Super Admin
              </Link>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Authorized Restaurant Workspaces ({workspaces.length})
            </h2>
            {workspaces.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-3">
                <Building2 className="w-7 h-7 text-neutral-400 mx-auto" />
                <div className="text-sm font-semibold">No Restaurant Workspace Linked Yet</div>
                <p className="text-xs text-neutral-500 max-w-md mx-auto">
                  Start your 14-day free trial to create a dedicated Cloud Firestore restaurant workspace with menu, tables, recipes, and offline POS.
                </p>
                <Link
                  to="/auth/register"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create 14-Day Free Trial Workspace
                </Link>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {workspaces.map((ws) => (
                  <div
                    key={ws.tenant.id}
                    className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-950 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-semibold text-base truncate">{ws.tenant.name}</span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-neutral-200/70 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                          {ws.role}
                        </span>
                      </div>
                      <div className="text-xs text-neutral-500 truncate">{ws.tenant.address}</div>
                      <div className="text-[11px] font-medium capitalize text-violet-700 dark:text-violet-400">
                        {ws.tenant.planId} plan · {ws.tenant.subscriptionStatus}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isAuthLoading}
                      onClick={() => void handleOpenTenant(ws.tenant.id)}
                      className="w-full py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 transition-colors"
                    >
                      Open Restaurant POS
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function RegisterBusinessPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { publicProducts, publicPlans, firebaseUser, registerBusiness, isAuthLoading } = useAuth();

  const initialPlan = searchParams.get('plan') || 'growth';
  const initialCycle = searchParams.get('cycle') === 'YEARLY' ? 'YEARLY' : 'MONTHLY';

  const [form, setForm] = useState({
    businessName: '',
    ownerName: firebaseUser?.displayName || '',
    email: firebaseUser?.email || '',
    phone: '+880 ',
    industryId: 'restaurant-pos',
    address: '',
    planId: initialPlan,
    currency: 'BDT',
    billingCycle: initialCycle as 'MONTHLY' | 'YEARLY',
    vatPercent: '5',
    serviceChargePercent: '5',
    businessHours: '10:00 AM – 11:00 PM',
    receiptFooter: 'Thank you for dining with us!',
  });
  const [error, setError] = useState('');

  useEffect(() => {
    if (firebaseUser) {
      setForm((prev) => ({
        ...prev,
        ownerName: prev.ownerName || firebaseUser.displayName || '',
        email: prev.email || firebaseUser.email || '',
      }));
    }
  }, [firebaseUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await registerBusiness({
        ...form,
        vatRateBps: Math.max(0, Math.min(3000, Math.round((Number(form.vatPercent) || 0) * 100))),
        serviceChargeBps: Math.max(0, Math.min(2500, Math.round((Number(form.serviceChargePercent) || 0) * 100))),
      });
      navigate('/pos');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Business registration failed.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 py-10 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/">
            <BrandLogo showSubtext />
          </Link>
          <Link to="/auth/login" className="text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white">
            Already have an account? Login
          </Link>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-5">
          <div>
            <p className="text-xs font-medium text-violet-700 dark:text-violet-400">14-Day Free Trial Onboarding (Cloud Firestore)</p>
            <h1 className="font-display text-2xl font-bold tracking-tight mt-1">Register Your Business</h1>
            <p className="text-xs text-neutral-500 mt-1">
              {firebaseUser
                ? `Signed in with Google (${firebaseUser.email}). Submitting creates your isolated tenant workspace.`
                : 'Submitting will sign you in with Google and provision an isolated Cloud Firestore workspace.'}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium">Business Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Dhaka Spice Bistro"
                value={form.businessName}
                onChange={(e) => setForm((f) => ({ ...f, businessName: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Owner Name</label>
              <input
                type="text"
                required
                placeholder="Full Name"
                value={form.ownerName}
                onChange={(e) => setForm((f) => ({ ...f, ownerName: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Phone Number</label>
              <input
                type="tel"
                required
                placeholder="+880 17XX-XXXXXX"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Business Industry</label>
              <select
                value={form.industryId}
                onChange={(e) => setForm((f) => ({ ...f, industryId: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm"
              >
                {publicProducts.map((p) => {
                  const isLive = p.status === 'LIVE' || p.status === 'LIVE_DEMO';
                  return (
                    <option key={p.id} value={p.id} disabled={!isLive}>
                      {p.indexNumber} — {p.name} {isLive ? '(Available)' : '(Coming Soon)'}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium">Preferred Currency</label>
              <select
                value={form.currency}
                onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm"
              >
                <option value="BDT">BDT (৳) — Bangladeshi Taka</option>
                <option value="USD">USD ($) — US Dollar</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Business Address</label>
              <input
                type="text"
                required
                placeholder="House, Road, Area, Dhaka, Bangladesh"
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium">VAT / Tax Rate (%)</label>
              <input
                type="number"
                min={0}
                max={30}
                step="0.5"
                value={form.vatPercent}
                onChange={(e) => setForm((f) => ({ ...f, vatPercent: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Dine-In Service Charge (%)</label>
              <input
                type="number"
                min={0}
                max={25}
                step="0.5"
                value={form.serviceChargePercent}
                onChange={(e) => setForm((f) => ({ ...f, serviceChargePercent: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Business Hours</label>
              <input
                type="text"
                maxLength={160}
                placeholder="e.g. 10:00 AM – 11:00 PM"
                value={form.businessHours}
                onChange={(e) => setForm((f) => ({ ...f, businessHours: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Receipt Footer Text</label>
              <input
                type="text"
                maxLength={300}
                placeholder="e.g. Thank you for dining with us!"
                value={form.receiptFooter}
                onChange={(e) => setForm((f) => ({ ...f, receiptFooter: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium">Selected Subscription (14-Day Free Trial · No Live Card Charge)</label>
            <div className="grid sm:grid-cols-3 gap-2.5">
              {publicPlans
                .filter((pl) => pl.monthlyPriceMinor !== null)
                .map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, planId: pl.id }))}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      form.planId === pl.id
                        ? 'border-violet-600 bg-violet-50/50 dark:bg-violet-950/30'
                        : 'border-neutral-200 dark:border-neutral-700'
                    }`}
                  >
                    <div className="font-semibold text-sm">{pl.name}</div>
                    <div className="font-mono text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                      {formatBDT(pl.monthlyPriceMinor || 0)}/mo
                    </div>
                  </button>
                ))}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-neutral-100 dark:bg-neutral-800/70 text-[11px] text-neutral-600 dark:text-neutral-300">
            Note: Automated live bKash/Nagad/Card payment processing is disabled during the 14-day trial. Payments recorded at the POS counter serve as manual/reconciliation records.
          </div>

          {error && <div className="text-xs text-red-600 bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">{error}</div>}

          <button
            type="submit"
            disabled={isAuthLoading}
            className="w-full py-3 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-colors disabled:opacity-60"
          >
            {isAuthLoading
              ? 'Provisioning Cloud Workspace...'
              : firebaseUser
                ? 'Create Business & Start 14-Day Free Trial'
                : 'Continue with Google & Start 14-Day Free Trial'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function ForgotResetPasswordPage({ mode }: { mode: 'forgot' | 'reset' }) {
  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex flex-col justify-center py-12 px-4">
      <div className="max-w-md w-full mx-auto p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-5">
        <div className="flex items-center justify-between">
          <BrandLogo compact />
          <Link to="/auth/login" className="text-xs text-violet-700 dark:text-violet-400 hover:underline">
            Back to Login
          </Link>
        </div>

        <h1 className="font-display text-xl font-bold">
          {mode === 'forgot' ? 'Google Account Recovery' : 'Account Security'}
        </h1>
        <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Bugichugi POS uses verified Google Sign-In for cloud production workspaces, so passwords are never stored in application databases. To recover or update your credentials, manage your Google Account security settings directly.
        </p>
        <Link
          to="/auth/login"
          className="block w-full text-center py-2.5 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700"
        >
          Return to Sign In
        </Link>
      </div>
    </div>
  );
}

export function AccountProfilePage() {
  const { user, tenant: authTenant, refreshMe, platformSettings } = useAuth();
  const { tenant: posTenant, refreshData } = usePos();
  const tenant = posTenant || authTenant;

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [renewalModalOpen, setRenewalModalOpen] = useState(false);

  const [storeForm, setStoreForm] = useState({
    name: tenant?.name || '',
    phone: tenant?.phone || '',
    address: tenant?.address || '',
    vatPercent: String(((tenant?.vatRateBps ?? 500) / 100).toFixed(2).replace(/\.00$/, '')),
    serviceChargePercent: String(((tenant?.serviceChargeBps ?? 500) / 100).toFixed(2).replace(/\.00$/, '')),
    businessHours: tenant?.businessHours || '',
    receiptFooter: tenant?.receiptFooter || '',
  });
  const [savingStore, setSavingStore] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);

  useEffect(() => {
    if (tenant) {
      setStoreForm({
        name: tenant.name || '',
        phone: tenant.phone || '',
        address: tenant.address || '',
        vatPercent: String(((tenant.vatRateBps ?? 500) / 100).toFixed(2).replace(/\.00$/, '')),
        serviceChargePercent: String(((tenant.serviceChargeBps ?? 500) / 100).toFixed(2).replace(/\.00$/, '')),
        businessHours: tenant.businessHours || '',
        receiptFooter: tenant.receiptFooter || '',
      });
    }
  }, [tenant]);

  if (!user) return null;

  const canManageStore = Boolean(tenant && ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(user.role));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');
    try {
      await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, phone }),
      });
      await refreshMe();
      setStatusMsg('Profile updated in Cloud Firestore.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  };

  const handleSaveStoreSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    setErrorMsg('');
    setSavingStore(true);
    try {
      await apiRequest('/pos/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name: storeForm.name,
          phone: storeForm.phone,
          address: storeForm.address,
          vatRateBps: Math.max(0, Math.min(3000, Math.round((Number(storeForm.vatPercent) || 0) * 100))),
          serviceChargeBps: Math.max(0, Math.min(2500, Math.round((Number(storeForm.serviceChargePercent) || 0) * 100))),
          businessHours: storeForm.businessHours,
          receiptFooter: storeForm.receiptFooter,
        }),
      });
      await Promise.all([refreshMe(), refreshData()]);
      setStatusMsg('Store configuration, tax rates, and receipt settings saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save store settings.');
    } finally {
      setSavingStore(false);
    }
  };

  const handleDownloadBackup = async () => {
    if (!tenant) return;
    setStatusMsg('');
    setErrorMsg('');
    setExportingBackup(true);
    try {
      const snapshot = await apiRequest<Record<string, unknown>>('/pos/bootstrap', { method: 'GET' });
      const backupPayload = {
        schemaVersion: '1.0',
        app: 'Bugichugi POS',
        exportedAt: new Date().toISOString(),
        exportedBy: user.email,
        tenantId: tenant.id,
        ...snapshot,
      };
      const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bugichugi-backup-${tenant.id}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('Full workspace JSON backup downloaded safely.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to export workspace backup.');
    } finally {
      setExportingBackup(false);
    }
  };

  const handleRestoreCatalogFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !tenant) return;
    setStatusMsg('');
    setErrorMsg('');
    setRestoringBackup(true);
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON backup file.');
      }
      const res = await apiRequest<{
        restoredCategories: number;
        restoredIngredients: number;
        restoredProducts: number;
        restoredTables: number;
      }>('/pos/restore-catalog', {
        method: 'POST',
        body: JSON.stringify({
          categories: parsed.categories,
          ingredients: parsed.ingredients,
          products: parsed.products,
          tables: parsed.tables,
        }),
      });
      await refreshData();
      setStatusMsg(
        `Catalog restore completed: ${res.restoredCategories} categories, ${res.restoredIngredients} ingredients, ${res.restoredProducts} menu items, ${res.restoredTables} new tables.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to restore catalog backup.');
    } finally {
      setRestoringBackup(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Account Profile, Store Settings &amp; Backups</h1>
        <p className="text-sm text-neutral-500 mt-1">Manage your identity, restaurant tax/receipt configuration, and workspace data backups.</p>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {statusMsg}
        </div>
      )}
      {errorMsg && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 text-xs">{errorMsg}</div>}

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={(e) => void handleSaveProfile(e)} className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <h2 className="font-display font-semibold text-base">Profile Details</h2>
          <div className="space-y-1">
            <label className="text-xs text-neutral-500">Email</label>
            <input type="text" disabled value={user.email} className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-sm text-neutral-500" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-neutral-500">Full Name</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-neutral-500">Phone</label>
            <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
          >
            Save Profile
          </button>
        </form>

        <div className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-base">Authentication &amp; Storage</h2>
          <div className="text-xs space-y-2 text-neutral-600 dark:text-neutral-300">
            <div>
              <span className="text-neutral-500 block">Authentication Provider</span>
              <span className="font-medium">Verified Google OAuth (Firebase Auth)</span>
            </div>
            <div>
              <span className="text-neutral-500 block">Storage Mode</span>
              <span className="font-mono font-medium">Persistent Cloud Firestore</span>
            </div>
            <div>
              <span className="text-neutral-500 block">Role</span>
              <span className="font-mono font-medium">{user.role}</span>
            </div>
            {tenant && (
              <div className="space-y-2">
                <div>
                  <span className="text-neutral-500 block">Plan &amp; Renewal</span>
                  <span className="font-medium capitalize">
                    {tenant.planId} · {tenant.subscriptionStatus} ({new Date(tenant.renewalDate).toLocaleDateString()})
                  </span>
                </div>
                {canManageStore && (
                  <button
                    type="button"
                    onClick={() => setRenewalModalOpen(true)}
                    className="px-3.5 py-2 rounded-lg border border-violet-500 text-violet-700 dark:text-violet-300 font-semibold hover:bg-violet-50 dark:hover:bg-violet-950/30 transition-colors"
                  >
                    Request Plan Renewal Invoice
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {canManageStore && tenant && (
        <form onSubmit={(e) => void handleSaveStoreSettings(e)} className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-semibold text-base">Restaurant Tax, Hours &amp; Receipt Settings</h2>
              <p className="text-xs text-neutral-500">Applied across POS billing calculations and printed customer invoices.</p>
            </div>
            <span className="text-[11px] font-mono text-neutral-500">Currency: {tenant.currency}</span>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs text-neutral-500">Restaurant Name</label>
              <input
                type="text"
                required
                value={storeForm.name}
                onChange={(e) => setStoreForm((s) => ({ ...s, name: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-neutral-500">Store Phone</label>
              <input
                type="text"
                value={storeForm.phone}
                onChange={(e) => setStoreForm((s) => ({ ...s, phone: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-neutral-500">Business Hours</label>
              <input
                type="text"
                placeholder="10:00 AM – 11:00 PM"
                value={storeForm.businessHours}
                onChange={(e) => setStoreForm((s) => ({ ...s, businessHours: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1 space-y-1">
              <label className="text-xs text-neutral-500">VAT / Tax (%)</label>
              <input
                type="number"
                min={0}
                max={30}
                step="0.5"
                value={storeForm.vatPercent}
                onChange={(e) => setStoreForm((s) => ({ ...s, vatPercent: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-1 space-y-1">
              <label className="text-xs text-neutral-500">Service Charge (%)</label>
              <input
                type="number"
                min={0}
                max={25}
                step="0.5"
                value={storeForm.serviceChargePercent}
                onChange={(e) => setStoreForm((s) => ({ ...s, serviceChargePercent: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-1 space-y-1">
              <label className="text-xs text-neutral-500">Store Address</label>
              <input
                type="text"
                required
                value={storeForm.address}
                onChange={(e) => setStoreForm((s) => ({ ...s, address: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-neutral-500">Receipt Footer Message</label>
            <input
              type="text"
              maxLength={300}
              placeholder="Thank you for dining with us!"
              value={storeForm.receiptFooter}
              onChange={(e) => setStoreForm((s) => ({ ...s, receiptFooter: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingStore}
            className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-50"
          >
            {savingStore ? 'Saving Store Settings...' : 'Save Store Configuration'}
          </button>
        </form>
      )}

      {canManageStore && tenant && (
        <div className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base">Workspace Backup &amp; Safe Catalog Restore</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Export your complete restaurant dataset as JSON for safekeeping, or restore menu categories, items, ingredients, and tables from a verified backup.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={exportingBackup}
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-violet-700 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {exportingBackup ? 'Preparing JSON Backup...' : 'Download Full JSON Backup'}
            </button>

            <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {restoringBackup ? 'Restoring Catalog...' : 'Restore Catalog from JSON'}
              <input
                type="file"
                accept="application/json,.json"
                disabled={restoringBackup}
                onChange={(e) => void handleRestoreCatalogFile(e)}
                className="hidden"
              />
            </label>
          </div>

          <div className="p-3 rounded-lg bg-neutral-100 dark:bg-neutral-800/70 text-[11px] text-neutral-600 dark:text-neutral-300 space-y-1">
            <div>
              <strong>Safe Restore Scope:</strong> Catalog restore only updates categories, ingredients, menu items, and new tables within <code>{tenant.id}</code>; historical orders, payments, invoices, and subscriptions are never overwritten.
            </div>
            <div>
              <strong>Free Hosting Tier Note:</strong> Automated scheduled server-side Firestore exports to Cloud Storage buckets (<code>gcloud firestore exports</code>) require a paid Google Cloud Blaze billing account.
            </div>
          </div>
        </div>
      )}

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
