import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  getRedirectResult,
  onIdTokenChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import type {
  UserAccount,
  SaaSProduct,
  SubscriptionPlan,
  PlatformSettings,
  TenantBusiness,
} from '../types/domain';
import { ApiError, registerApiTransport, setActiveSessionUser, setAuthToken } from '../services/api';
import { auth, app, googleProvider, BOOTSTRAP_OWNER_EMAIL, ensureAuthPersistence } from '../services/firebase';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  checkFirestoreHealth,
  claimProductionSuperAdmin,
  fetchPublicCatalogFromFirestore,
  handleFirestoreRequest,
  isStrictBootstrappedOwnerEmail,
  registerBusinessInFirestore,
  resolveAuthenticatedSession,
  submitContactInquiryToFirestore,
  type AuthorizedWorkspace,
} from '../services/firestoreData';

export type StorageMode = 'CLOUD_FIRESTORE';

const TENANT_HINT_PREFIX = 'bugichugi_active_tenant_';

function readTenantHint(uid: string): string | null {
  try {
    return window.localStorage.getItem(`${TENANT_HINT_PREFIX}${uid}`);
  } catch {
    return null;
  }
}

function writeTenantHint(uid: string, value: string | null): void {
  try {
    const key = `${TENANT_HINT_PREFIX}${uid}`;
    if (!value) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

interface SignInOutcome {
  user: UserAccount | null;
  needsOnboarding: boolean;
  isSuperAdmin: boolean;
  workspacesCount: number;
}

interface AuthContextValue {
  user: UserAccount | null;
  firebaseUser: FirebaseUser | null;
  tenant: TenantBusiness | null;
  workspaces: AuthorizedWorkspace[];
  isSuperAdmin: boolean;
  adminAccount: UserAccount | null;
  workspaceError: string | null;
  storageMode: StorageMode;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  backendConnected: boolean;
  hasClaimedAdmin: boolean;
  requiresClaimCode: boolean;
  publicProducts: SaaSProduct[];
  publicPlans: SubscriptionPlan[];
  platformSettings: PlatformSettings;
  isAuthLoading: boolean;
  isAuthReady: boolean;
  signInWithGoogle: () => Promise<SignInOutcome>;
  selectWorkspace: (targetTenantId: string | '__ADMIN__') => Promise<UserAccount | null>;
  retryWorkspaceSync: () => Promise<void>;
  registerBusiness: (payload: {
    businessName: string;
    ownerName: string;
    email: string;
    phone: string;
    password?: string;
    industryId: string;
    address: string;
    planId: string;
    currency: string;
    billingCycle: 'MONTHLY' | 'YEARLY';
    vatRateBps?: number;
    serviceChargeBps?: number;
    businessHours?: string;
    receiptFooter?: string;
  }) => Promise<UserAccount>;
  claimProductionAdmin: (displayName?: string) => Promise<UserAccount>;
  logout: () => Promise<void>;
  refreshPublicCatalog: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  annualDiscountPercent: 0,
  annualDiscountLabel: 'Configurable annual discount (currently standard 12x rate)',
  defaultTrialDays: 14,
  maintenanceMode: false,
  supportEmail: 'hello.bugichugistudio@gmail.com',
};

const paymentFunctions = getFunctions(app, 'asia-south1');
const settlePosOrderCallable = httpsCallable<
  { tenantId: string; orderId: string; idempotencyKey: string; payments: Array<{ method: string; amountMinor: number; reference?: string }> },
  { ok: boolean; status: string; paymentStatus: string; paidMinor: number; changeMinor: number; deduplicated?: boolean }
>(paymentFunctions, 'settlePosOrder');

// Register Cloud Firestore transport once on module load
registerApiTransport(async <T,>(path: string, options: RequestInit, sessionUser: UserAccount | null): Promise<T> => {
  const method = (options.method || 'GET').toUpperCase();
  if (path === '/health' && method === 'GET') {
    return (await checkFirestoreHealth()) as T;
  }
  if (path === '/public/catalog' && method === 'GET') {
    return (await fetchPublicCatalogFromFirestore()) as T;
  }
  if (path === '/public/contact' && method === 'POST') {
    const body = options.body ? (JSON.parse(String(options.body)) as Record<string, string>) : {};
    return (await submitContactInquiryToFirestore({
      name: body.name || '',
      email: body.email || '',
      phone: body.phone,
      company: body.company,
      topic: body.topic,
      message: body.message || '',
    })) as T;
  }

  if (!sessionUser) {
    throw new ApiError('Authentication required.', 401);
  }

  // Payment settlement is server-authoritative. Never route this mutation through
  // the client Firestore handler.
  const settleMatch = path.match(/^\\/pos\\/orders\\/([^/]+)\\/settle$/);
  if (settleMatch && method === 'POST') {
    if (!sessionUser.tenantId) throw new ApiError('Select a business workspace before settling payments.', 400);
    let body: Record<string, unknown> = {};
    try {
      body = options.body ? JSON.parse(String(options.body)) as Record<string, unknown> : {};
    } catch {
      throw new ApiError('Invalid payment request payload.', 400);
    }
    const response = await settlePosOrderCallable({
      tenantId: sessionUser.tenantId,
      orderId: settleMatch[1],
      idempotencyKey: String(body.idempotencyKey || ''),
      payments: Array.isArray(body.payments) ? body.payments as Array<{ method: string; amountMinor: number; reference?: string }> : [],
    });
    return response.data as T;
  }

  return handleFirestoreRequest<T>(path, options, sessionUser);
});

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [tenant, setTenant] = useState<TenantBusiness | null>(null);
  const [workspaces, setWorkspaces] = useState<AuthorizedWorkspace[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [adminAccount, setAdminAccount] = useState<UserAccount | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [backendConnected, setBackendConnected] = useState<boolean>(true);
  const [hasClaimedAdmin, setHasClaimedAdmin] = useState<boolean>(false);
  const [requiresClaimCode, setRequiresClaimCode] = useState<boolean>(false);
  const [publicProducts, setPublicProducts] = useState<SaaSProduct[]>([]);
  const [publicPlans, setPublicPlans] = useState<SubscriptionPlan[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(false);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);

  const storageMode: StorageMode = 'CLOUD_FIRESTORE';

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const refreshPublicCatalog = useCallback(async () => {
    try {
      const [health, catalog] = await Promise.all([
        checkFirestoreHealth(),
        fetchPublicCatalogFromFirestore(),
      ]);
      setBackendConnected(Boolean(health.backendConnected));
      setHasClaimedAdmin(Boolean(health.hasClaimedAdmin));
      setRequiresClaimCode(Boolean(health.requiresClaimCode));
      setPublicProducts(catalog.products);
      setPublicPlans(catalog.plans);
      setPlatformSettings(catalog.settings);
    } catch {
      setBackendConnected(false);
    }
  }, []);

  useEffect(() => {
    void refreshPublicCatalog();
  }, [refreshPublicCatalog]);

  const applyResolvedSession = useCallback(
    (fbUser: FirebaseUser, resolved: Awaited<ReturnType<typeof resolveAuthenticatedSession>>) => {
      const strictSuperAdmin =
        resolved.isSuperAdmin &&
        isStrictBootstrappedOwnerEmail(fbUser.email, fbUser.emailVerified);
      setWorkspaces(resolved.workspaces);
      setIsSuperAdmin(strictSuperAdmin);
      setAdminAccount(strictSuperAdmin ? resolved.adminAccount : null);
      setWorkspaceError(null);
      setBackendConnected(true);

      if (resolved.user) {
        setActiveSessionUser(resolved.user);
        setUser(resolved.user);
        setTenant(resolved.tenant);
        writeTenantHint(
          fbUser.uid,
          resolved.user.role === 'SUPER_ADMIN' && !resolved.user.tenantId
            ? '__ADMIN__'
            : resolved.tenant?.id || null
        );
      } else {
        setActiveSessionUser(null);
        setUser(null);
        setTenant(null);
      }
    },
    []
  );

  const syncFirebaseUser = useCallback(
    async (fbUser: FirebaseUser | null, preferredOverride?: string | null) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setWorkspaces([]);
        setIsSuperAdmin(false);
        setAdminAccount(null);
        setWorkspaceError(null);
        setActiveSessionUser(null);
        setUser(null);
        setTenant(null);
        return;
      }

      if (!fbUser.emailVerified) {
        setWorkspaceError('A verified Google email address is required to access Cloud Firestore workspaces.');
        setActiveSessionUser(null);
        setUser(null);
        setTenant(null);
        return;
      }

      try {
        const hint = preferredOverride !== undefined ? preferredOverride : readTenantHint(fbUser.uid);
        const resolved = await resolveAuthenticatedSession(fbUser, hint);
        applyResolvedSession(fbUser, resolved);
      } catch (err) {
        // NEVER automatically call signOut() on Firestore/network transient failure
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to verify your Cloud Firestore workspace membership right now.';
        setWorkspaceError(message);
        if (err instanceof ApiError && err.isNetworkError) {
          setBackendConnected(false);
        }
      }
    },
    [applyResolvedSession]
  );

  // Initialize Firebase Auth persistence + redirect result + idToken listener cleanly
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    const initAuth = async () => {
      try {
        await ensureAuthPersistence();
        await auth.authStateReady();
        try {
          await getRedirectResult(auth);
        } catch {
          // Ignore stale redirect state errors; onIdTokenChanged handles live user
        }
      } finally {
        if (!active) return;
        let initialHandled = false;
        unsubscribe = onIdTokenChanged(auth, async (fbUser) => {
          if (!active) return;
          await syncFirebaseUser(fbUser);
          if (!initialHandled && active) {
            initialHandled = true;
            setIsAuthReady(true);
          }
        });
      }
    };

    void initAuth();

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [syncFirebaseUser]);

  const refreshMe = useCallback(async () => {
    if (auth.currentUser) {
      await syncFirebaseUser(auth.currentUser);
    }
  }, [syncFirebaseUser]);

  const retryWorkspaceSync = useCallback(async () => {
    if (!auth.currentUser) return;
    setIsAuthLoading(true);
    setWorkspaceError(null);
    try {
      await syncFirebaseUser(auth.currentUser);
    } finally {
      setIsAuthLoading(false);
    }
  }, [syncFirebaseUser]);

  const selectWorkspace = useCallback(
    async (targetTenantId: string | '__ADMIN__'): Promise<UserAccount | null> => {
      const fbUser = auth.currentUser;
      if (!fbUser || !fbUser.emailVerified) {
        throw new ApiError('Verified Google Sign-In is required.', 401);
      }
      setIsAuthLoading(true);
      setWorkspaceError(null);
      try {
        const resolved = await resolveAuthenticatedSession(fbUser, targetTenantId);
        applyResolvedSession(fbUser, resolved);
        return resolved.user;
      } finally {
        setIsAuthLoading(false);
      }
    },
    [applyResolvedSession]
  );

  const ensureGoogleUser = useCallback(async (): Promise<FirebaseUser> => {
    await ensureAuthPersistence();
    if (auth.currentUser && auth.currentUser.emailVerified) {
      return auth.currentUser;
    }
    const cred = await signInWithPopup(auth, googleProvider);
    setFirebaseUser(cred.user);
    return cred.user;
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<SignInOutcome> => {
    setIsAuthLoading(true);
    setWorkspaceError(null);
    try {
      await ensureAuthPersistence();

      let fbUser: FirebaseUser;
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        fbUser = cred.user;
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
        if (code === 'auth/popup-blocked') {
          await signInWithRedirect(auth, googleProvider);
          return { user: null, needsOnboarding: false, isSuperAdmin: false, workspacesCount: 0 };
        }
        throw err;
      }

      setFirebaseUser(fbUser);
      const hint = readTenantHint(fbUser.uid);
      const resolved = await resolveAuthenticatedSession(fbUser, hint);
      applyResolvedSession(fbUser, resolved);

      return {
        user: resolved.user,
        needsOnboarding: !resolved.user && !resolved.isSuperAdmin && resolved.workspaces.length === 0,
        isSuperAdmin: resolved.isSuperAdmin,
        workspacesCount: resolved.workspaces.length,
      };
    } finally {
      setIsAuthLoading(false);
    }
  }, [applyResolvedSession]);

  const registerBusiness = useCallback(
    async (payload: {
      businessName: string;
      ownerName: string;
      email: string;
      phone: string;
      password?: string;
      industryId: string;
      address: string;
      planId: string;
      currency: string;
      billingCycle: 'MONTHLY' | 'YEARLY';
      vatRateBps?: number;
      serviceChargeBps?: number;
      businessHours?: string;
      receiptFooter?: string;
    }) => {
      setIsAuthLoading(true);
      setWorkspaceError(null);
      try {
        const fbUser = await ensureGoogleUser();
        const result = await registerBusinessInFirestore(fbUser, payload);
        writeTenantHint(fbUser.uid, result.tenant.id);
        const resolved = await resolveAuthenticatedSession(fbUser, result.tenant.id);
        if (resolved.user) {
          applyResolvedSession(fbUser, resolved);
          return resolved.user;
        }
        setActiveSessionUser(result.user);
        setUser(result.user);
        setTenant(result.tenant);
        setBackendConnected(true);
        return result.user;
      } finally {
        setIsAuthLoading(false);
      }
    },
    [ensureGoogleUser, applyResolvedSession]
  );

  const claimProductionAdmin = useCallback(
    async (displayName?: string) => {
      setIsAuthLoading(true);
      setWorkspaceError(null);
      try {
        const fbUser = await ensureGoogleUser();
        if (!isStrictBootstrappedOwnerEmail(fbUser.email, fbUser.emailVerified)) {
          throw new Error(
            `Signed in as ${fbUser.email}. Only the verified owner account (${BOOTSTRAP_OWNER_EMAIL}) can claim Production Super Admin.`
          );
        }
        const adminAcc = await claimProductionSuperAdmin(fbUser, displayName);
        writeTenantHint(fbUser.uid, '__ADMIN__');
        setActiveSessionUser(adminAcc);
        setUser(adminAcc);
        setTenant(null);
        setAdminAccount(adminAcc);
        setIsSuperAdmin(true);
        setHasClaimedAdmin(true);
        setBackendConnected(true);
        await refreshPublicCatalog();
        return adminAcc;
      } finally {
        setIsAuthLoading(false);
      }
    },
    [ensureGoogleUser, refreshPublicCatalog]
  );

  const logout = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      writeTenantHint(uid, null);
    }
    setAuthToken(null);
    setActiveSessionUser(null);
    setUser(null);
    setTenant(null);
    setWorkspaces([]);
    setIsSuperAdmin(false);
    setAdminAccount(null);
    setWorkspaceError(null);
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut error
      }
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        tenant,
        workspaces,
        isSuperAdmin,
        adminAccount,
        workspaceError,
        storageMode,
        theme,
        toggleTheme,
        backendConnected,
        hasClaimedAdmin,
        requiresClaimCode,
        publicProducts,
        publicPlans,
        platformSettings,
        isAuthLoading,
        isAuthReady,
        signInWithGoogle,
        selectWorkspace,
        retryWorkspaceSync,
        registerBusiness,
        claimProductionAdmin,
        logout,
        refreshPublicCatalog,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
