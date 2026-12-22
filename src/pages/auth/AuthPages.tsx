import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
import { formatBDT } from '../../utils/money';
import { mountGoogleSignInButton } from '../../services/googleIdentity';

export function LoginPage() {
  const navigate = useNavigate();
  const { signInWithGoogle, signInWithPassword, user, workspaces, workspaceError, retryWorkspaceSync, logout, backendConnected, isAuthLoading, isAuthReady } = useAuth();
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthReady || !user || workspaceError) return;
    if (workspaces.length > 1) navigate('/workspaces', { replace: true });
    else if (user.tenantId) navigate('/pos', { replace: true });
  }, [isAuthReady, user, workspaces.length, workspaceError, navigate]);

  const completeLogin = (count: number) => {
    navigate(count > 1 ? '/workspaces' : '/pos', { replace: true });
  };

  useEffect(() => {
    const container = googleButtonRef.current;
    if (!container) return;
    return mountGoogleSignInButton(
      container,
      async ({ credential, nonce }) => {
        setError('');
        try {
          const result = await signInWithGoogle(credential, nonce);
          if (result.user) completeLogin(result.workspacesCount);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
        }
      },
      (err) => setError(err.message || 'Google Sign-In could not be initialized.'),
    );
  }, [signInWithGoogle, navigate]);

  const handlePasswordLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      const result = await signInWithPassword(email.trim(), password);
      if (result.user) completeLogin(result.workspacesCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email/password sign-in failed.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/"><BrandLogo showSubtext /></Link>
          <Link to="/" className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to site
          </Link>
        </div>
        <div className="p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium mb-1">
              <Cloud className="w-3.5 h-3.5" />
              <span className={backendConnected ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}>
                {backendConnected ? 'Cloudflare Worker & D1 Connected' : 'Cloudflare API Unavailable'}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight">Sign in to Bugichugi POS</h1>
            <p className="text-xs text-neutral-500 mt-1">Cloudflare-native authentication with tenant-isolated workspaces.</p>
          </div>

          <div ref={googleButtonRef} className={`w-full flex justify-center transition-opacity ${isAuthLoading ? 'pointer-events-none opacity-60' : ''}`} aria-label="Continue with Google" />

          <div className="flex items-center gap-3 text-[10px] uppercase tracking-wider text-neutral-400">
            <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
            or email and password
            <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
          </div>

          <form onSubmit={(event) => void handlePasswordLogin(event)} className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Email address</label>
              <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Password</label>
              <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            </div>
            <button type="submit" disabled={isAuthLoading}
              className="w-full py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-60">
              {isAuthLoading ? 'Signing in…' : 'Sign in with Email'}
            </button>
            <div className="text-right">
              <Link to="/auth/forgot-password" className="text-[11px] text-violet-700 dark:text-violet-400 hover:underline">Password recovery</Link>
            </div>
          </form>

          {workspaceError && user && (
            <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs space-y-2">
              <div className="font-semibold text-amber-900 dark:text-amber-200">Workspace synchronization failed for {user.email}</div>
              <p className="text-amber-800 dark:text-amber-300">{workspaceError}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={isAuthLoading} onClick={() => void retryWorkspaceSync()}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold">Retry Cloud Sync</button>
                <button type="button" onClick={() => void logout()}
                  className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 font-medium">Sign Out</button>
              </div>
            </div>
          )}
          {error && <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">{error}</div>}

          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
            <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">Workspace access</div>
            <p className="text-[11px] text-neutral-500 leading-relaxed">
              Public registration is disabled during staging. New staff must be invited by a workspace owner; the first owner account uses the private one-time staging bootstrap.
            </p>
            <Link to="/demo#book-demo" className="block text-center px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-800">
              Contact Sales
            </Link>
            <Link to="/auth/bootstrap" className="block text-center text-[10px] text-neutral-400 hover:text-violet-600">Private staging owner setup</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StagingBootstrapPage() {
  const navigate = useNavigate();
  const { bootstrapStagingOwner, isAuthLoading } = useAuth();
  const [bootstrapToken, setBootstrapToken] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('RESTAURANT');
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      const result = await bootstrapStagingOwner({
        bootstrapToken,
        email: email.trim(),
        password,
        displayName: displayName.trim(),
        businessName: businessName.trim(),
        businessType,
      });
      setBootstrapToken('');
      if (result.user) navigate('/pos', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Staging owner bootstrap failed.');
    } finally {
      setBootstrapToken('');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center p-4">
      <div className="max-w-lg w-full p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-5">
        <div className="flex items-center justify-between"><Link to="/"><BrandLogo compact /></Link><Link to="/auth/login" className="text-xs text-violet-700 dark:text-violet-400">Back to sign in</Link></div>
        <div>
          <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-amber-700 dark:text-amber-400">Private staging setup</div>
          <h1 className="font-display text-2xl font-bold mt-1">Create the first owner</h1>
          <p className="text-xs text-neutral-500 mt-2 leading-relaxed">This one-time setup works only while the clean staging D1 database has no users or businesses and the Worker bootstrap secret is configured. The token is used only for this request and is never saved in browser storage.</p>
        </div>
        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">One-time bootstrap token</label>
            <input type="password" autoComplete="off" required minLength={32} value={bootstrapToken} onChange={(event) => setBootstrapToken(event.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1"><label className="text-xs font-medium">Owner name</label><input required value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" /></div>
            <div className="space-y-1"><label className="text-xs font-medium">Business name</label><input required value={businessName} onChange={(event) => setBusinessName(event.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" /></div>
            <div className="space-y-1"><label className="text-xs font-medium">Owner email</label><input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" /></div>
            <div className="space-y-1"><label className="text-xs font-medium">Business type</label><select value={businessType} onChange={(event) => setBusinessType(event.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"><option value="RESTAURANT">Restaurant</option><option value="RETAIL">Retail</option><option value="SERVICE">Service</option><option value="OTHER">Other</option></select></div>
          </div>
          <div className="space-y-1"><label className="text-xs font-medium">Password (12+ characters)</label><input type="password" required minLength={12} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" /></div>
          {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-600 dark:text-red-400">{error}</div>}
          <button type="submit" disabled={isAuthLoading} className="w-full py-3 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 disabled:opacity-60">{isAuthLoading ? 'Creating staging owner…' : 'Create first owner'}</button>
        </form>
        <p className="text-[10px] text-neutral-500 leading-relaxed">After the first owner is created, remove <code>STAGING_BOOTSTRAP_TOKEN</code> from Worker secrets. Public registration remains disabled.</p>
      </div>
    </div>
  );
}

export function ClaimAdminPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
        <h1 className="font-display text-xl font-bold">Platform Admin Console</h1>
        <p className="text-xs text-neutral-600 dark:text-neutral-300">
          The legacy Firebase-backed platform Super Admin console is not part of this Cloudflare POS staging migration. No production admin account or resource is modified here.
        </p>
        <Link to="/auth/login" className="block text-center py-2.5 rounded-lg bg-violet-600 text-white text-sm font-semibold">Back to Sign In</Link>
      </div>
    </div>
  );
}

export function WorkspaceSelectPage() {
  const navigate = useNavigate();
  const { user, workspaces, selectWorkspace, logout, isAuthLoading } = useAuth();
  const [selectErr, setSelectErr] = useState('');
  if (!user) return null;

  const handleOpenTenant = async (tenantId: string) => {
    setSelectErr('');
    try {
      await selectWorkspace(tenantId);
      navigate('/pos');
    } catch (err) {
      setSelectErr(err instanceof Error ? err.message : 'Unable to open workspace.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link to="/"><BrandLogo showSubtext /></Link>
          <button type="button" onClick={async () => { await logout(); navigate('/'); }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
        <div className="p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-5">
          <div>
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Authenticated account · {user.email}</div>
            <h1 className="font-display text-2xl font-bold tracking-tight mt-1">Select Workspace</h1>
            <p className="text-xs text-neutral-500 mt-1">Choose a workspace where your account has active membership.</p>
          </div>
          {selectErr && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-600">{selectErr}</div>}
          {workspaces.length === 0 ? (
            <div className="p-5 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-2">
              <Building2 className="w-7 h-7 text-neutral-400 mx-auto" />
              <div className="text-sm font-semibold">No active workspace</div>
              <p className="text-xs text-neutral-500">Ask a workspace owner to invite this verified email address.</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-3">
              {workspaces.map((workspace) => (
                <button key={workspace.tenant.id} type="button" disabled={isAuthLoading}
                  onClick={() => void handleOpenTenant(workspace.tenant.id)}
                  className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-left hover:border-violet-500 hover:bg-violet-50/40 dark:hover:bg-violet-950/20 disabled:opacity-60">
                  <div className="flex items-center gap-2"><Building2 className="w-4 h-4 text-violet-600" /><span className="font-semibold text-sm">{workspace.tenant.name}</span></div>
                  <div className="mt-2 text-[11px] text-neutral-500">{workspace.role} · {workspace.tenant.currency}</div>
                  <div className="mt-3 text-xs font-semibold text-violet-700 dark:text-violet-400">Open Workspace <span aria-hidden="true">→</span></div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function RegisterBusinessPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
        <BrandLogo compact />
        <h1 className="font-display text-xl font-bold">Workspace registration is closed</h1>
        <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Public registration remains disabled while the Cloudflare staging migration is under acceptance testing. The first staging owner must use the private one-time bootstrap; additional staff join through verified workspace invitations.
        </p>
        <Link to="/auth/login" className="block w-full text-center py-2.5 rounded-lg bg-violet-600 text-white text-sm font-semibold">Return to Sign In</Link>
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
          {mode === 'forgot' ? 'Password Recovery' : 'Account Security'}
        </h1>
        <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
          Cloudflare email/password recovery delivery is not configured yet. If you signed in with Google, continue with the same verified Google account. If you use a password account, contact the workspace owner before resetting credentials.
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
      setStatusMsg('Profile updated in Cloudflare D1.');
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
              <span className="font-medium">Cloudflare Worker Auth (Google OIDC / Password)</span>
            </div>
            <div>
              <span className="text-neutral-500 block">Storage Mode</span>
              <span className="font-mono font-medium">Cloudflare D1 + IndexedDB</span>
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
              <strong>Free Hosting Tier Note:</strong> Cloudflare D1 catalog backups are downloadable JSON files. No paid object storage is enabled.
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
