import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  UserAccount,
  UserRole,
  SaaSProduct,
  SubscriptionPlan,
  PlatformSettings,
  TenantBusiness,
} from '../types/domain';
import {
  ApiError,
  apiRequest,
   setActiveSessionUser,
  setAuthToken,
} from '../services/api';
import {
  cloudflareBootstrap,
  cloudflareGoogleLogin,
  cloudflareHealth,
  cloudflareLogin,
  cloudflareLogout,
  cloudflareMe,
  cloudflareRegister,
  cloudflareRefreshSession,
  cloudflareSelectWorkspace,
  registerCloudflareTransport,
} from '../services/cloudflareTransport';
import { requestGoogleCredential } from '../services/googleIdentity';

export type StorageMode = 'CLOUD_D1';

export interface AuthorizedWorkspace {
  tenant: TenantBusiness;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  memberName: string;
}

interface CloudflareMeResponse {
  user: { id: string; email: string; displayName: string; phone?: string; emailVerified?: boolean; createdAt?: string };
  business: { id: string; name: string; role: string; currency: string; timezone?: string };
  businesses: Array<{ id: string; name: string; role: string; currency?: string; timezone?: string }>;
  emailVerified?: boolean;
}

interface PosBootstrapResponse {
  tenant: TenantBusiness;
}

interface SignInOutcome {
  user: UserAccount | null;
  needsOnboarding: boolean;
  isSuperAdmin: boolean;
  workspacesCount: number;
}

interface AuthContextValue {
  user: UserAccount | null;
  firebaseUser: null;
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
  signInWithPassword: (email: string, password: string) => Promise<SignInOutcome>;
  bootstrapStagingOwner: (input: { bootstrapToken: string; email: string; password: string; displayName: string; businessName: string; businessType?: string; phone?: string; address?: string }) => Promise<SignInOutcome>;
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
  annualDiscountLabel: 'Annual pricing is configured by the platform owner.',
  defaultTrialDays: 14,
  maintenanceMode: false,
  supportEmail: 'hello.bugichugistudio@gmail.com',
};

registerCloudflareTransport();

function normalizeRole(value: string): UserRole {
  const role = String(value || '').toUpperCase();
  if (role === 'OWNER' || role === 'ADMIN' || role === 'MANAGER' || role === 'CASHIER' || role === 'KITCHEN_STAFF') return role;
  if (role === 'STAFF') return 'KITCHEN_STAFF';
  return 'CASHIER';
}

function minimalTenant(input: CloudflareMeResponse['businesses'][number], email: string): TenantBusiness {
  return {
    id: input.id,
    name: input.name,
    ownerName: '',
    email,
    phone: '',
    industryId: 'general',
    address: '',
    currency: input.currency || 'BDT',
    planId: 'starter',
    billingCycle: 'MONTHLY',
    subscriptionStatus: 'TRIAL',
    trialStartDate: '',
    trialEndDate: '',
    renewalDate: '',
    vatRateBps: 0,
    serviceChargeBps: 0,
    createdAt: '',
  };
}

function mapAccount(response: CloudflareMeResponse): UserAccount {
  return {
    id: response.user.id,
    email: response.user.email,
    name: response.user.displayName || response.user.email,
    phone: response.user.phone || '',
    role: normalizeRole(response.business.role),
    tenantId: response.business.id,
    isActive: true,
    emailVerified: Boolean(response.user.emailVerified || response.emailVerified),
    createdAt: response.user.createdAt || new Date().toISOString(),
  };
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [tenant, setTenant] = useState<TenantBusiness | null>(null);
  const [workspaces, setWorkspaces] = useState<AuthorizedWorkspace[]>([]);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [backendConnected, setBackendConnected] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [isAuthReady, setIsAuthReady] = useState(false);

  const refreshPublicCatalog = useCallback(async () => {
    try {
      const health = await cloudflareHealth();
      setBackendConnected(Boolean(health.ok));
    } catch {
      setBackendConnected(false);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const response = await cloudflareMe<CloudflareMeResponse>();
      await cloudflareRefreshSession();
      const account = mapAccount(response);
      setActiveSessionUser(account);
      const snapshot = await apiRequest<PosBootstrapResponse>('/pos/bootstrap');
      setUser(account);
      setTenant(snapshot.tenant);
      setWorkspaces(response.businesses.map((business) => ({
        tenant: business.id === response.business.id ? snapshot.tenant : minimalTenant(business, response.user.email),
        role: normalizeRole(business.role) as Exclude<UserRole, 'SUPER_ADMIN'>,
        memberName: response.user.displayName || response.user.email,
      })));
      setWorkspaceError(null);
      setBackendConnected(true);
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : 'Cloudflare workspace synchronization failed.');
      if (error instanceof ApiError && error.status === 401) {
        setAuthToken(null);
        setActiveSessionUser(null);
        setUser(null);
        setTenant(null);
        setWorkspaces([]);
      }
      throw error;
    }
  }, []);

  const retryWorkspaceSync = useCallback(async () => {
    setIsAuthLoading(true);
    try {
      await refreshMe();
    } finally {
      setIsAuthLoading(false);
    }
  }, [refreshMe]);

  const applyLogin = useCallback(async (response: {
    user: { id: string; email: string; displayName: string; emailVerified?: boolean };
    business: { id: string; name: string; role: string; currency: string; timezone?: string };
    businesses?: Array<{ id: string; name: string; role: string; currency?: string; timezone?: string }>;
    emailVerified?: boolean;
  }): Promise<SignInOutcome> => {
    const businesses = response.businesses || [response.business];
    const meResponse: CloudflareMeResponse = {
      user: { ...response.user },
      business: response.business,
      emailVerified: response.emailVerified,
      businesses,
    };
    const account = mapAccount(meResponse);
    setActiveSessionUser(account);
    setUser(account);
    await refreshMe();
    return {
      user: account,
      needsOnboarding: false,
      isSuperAdmin: false,
      workspacesCount: businesses.length,
    };
  }, [refreshMe]);

  const signInWithGoogle = useCallback(async (): Promise<SignInOutcome> => {
    setIsAuthLoading(true);
    setWorkspaceError(null);
    try {
      const { credential, nonce } = await requestGoogleCredential();
      const response = await cloudflareGoogleLogin({ credential, nonce });
      return await applyLogin(response);
    } finally {
      setIsAuthLoading(false);
    }
  }, [applyLogin]);

  const signInWithPassword = useCallback(async (email: string, password: string): Promise<SignInOutcome> => {
    setIsAuthLoading(true);
    setWorkspaceError(null);
    try {
      const response = await cloudflareLogin(email, password);
      return await applyLogin(response);
    } finally {
      setIsAuthLoading(false);
    }
  }, [applyLogin]);

  const bootstrapStagingOwner = useCallback(async (input: {
    bootstrapToken: string;
    email: string;
    password: string;
    displayName: string;
    businessName: string;
    businessType?: string;
    phone?: string;
    address?: string;
  }): Promise<SignInOutcome> => {
    setIsAuthLoading(true);
    setWorkspaceError(null);
    try {
      const response = await cloudflareBootstrap(input);
      return await applyLogin(response);
    } finally {
      setIsAuthLoading(false);
    }
  }, [applyLogin]);

  const selectWorkspace = useCallback(async (targetTenantId: string | '__ADMIN__'): Promise<UserAccount | null> => {
    if (targetTenantId === '__ADMIN__') throw new ApiError('The legacy platform Super Admin console has not been migrated.', 403);
    if (!user) throw new ApiError('Authentication required.', 401);
    setIsAuthLoading(true);
    try {
      await cloudflareSelectWorkspace(targetTenantId);
      const nextUser = { ...user, tenantId: targetTenantId };
      try { window.localStorage.setItem('bugichugi_active_workspace', targetTenantId); } catch { /* Workspace selection remains session-scoped if storage is unavailable. */ }
      setActiveSessionUser(nextUser);
      setUser(nextUser);
      await refreshMe();
      return nextUser;
    } finally {
      setIsAuthLoading(false);
    }
  }, [user, refreshMe]);

  const registerBusiness = useCallback(async (payload: {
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
  }): Promise<UserAccount> => {
    if (!payload.password) throw new ApiError('Set a password to create a Cloudflare account.', 400);
    setIsAuthLoading(true);
    try {
      const response = await cloudflareRegister({
        email: payload.email,
        password: payload.password,
        displayName: payload.ownerName,
        businessName: payload.businessName,
        businessType: payload.industryId,
      });
      await applyLogin(response);
      return mapAccount({ user: response.user, business: response.business, businesses: response.businesses || [response.business] });
    } finally {
      setIsAuthLoading(false);
    }
  }, [applyLogin]);

  const claimProductionAdmin = useCallback(async (): Promise<UserAccount> => {
    throw new ApiError('The legacy Production Super Admin console is intentionally disabled in the Cloudflare staging migration.', 403);
  }, []);

  const logout = useCallback(async () => {
    try {
      await cloudflareLogout();
    } finally {
      setAuthToken(null);
      try { window.localStorage.removeItem('bugichugi_active_workspace'); } catch { /* Ignore unavailable browser storage. */ }
      setActiveSessionUser(null);
      setUser(null);
      setTenant(null);
      setWorkspaces([]);
      setWorkspaceError(null);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((previous) => previous === 'light' ? 'dark' : 'light');
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      await refreshPublicCatalog();
      try {
        await refreshMe();
      } catch {
        // No active cookie session is the expected signed-out state on first visit.
      }
      if (active) setIsAuthReady(true);
    };
    void initialize();
    return () => { active = false; };
  }, [refreshMe, refreshPublicCatalog]);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    firebaseUser: null,
    tenant,
    workspaces,
    isSuperAdmin: false,
    adminAccount: null,
    workspaceError,
    storageMode: 'CLOUD_D1',
    theme,
    toggleTheme,
    backendConnected,
    hasClaimedAdmin: false,
    requiresClaimCode: false,
    publicProducts: [],
    publicPlans: [],
    platformSettings: DEFAULT_SETTINGS,
    isAuthLoading,
    isAuthReady,
    signInWithGoogle,
    signInWithPassword,
    bootstrapStagingOwner,
    selectWorkspace,
    retryWorkspaceSync,
    registerBusiness,
    claimProductionAdmin,
    logout,
    refreshPublicCatalog,
    refreshMe,
  }), [
    user,tenant,workspaces,workspaceError,theme,toggleTheme,backendConnected,isAuthLoading,isAuthReady,
    signInWithGoogle,signInWithPassword,bootstrapStagingOwner,selectWorkspace,retryWorkspaceSync,registerBusiness,
    claimProductionAdmin,logout,refreshPublicCatalog,refreshMe,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
