import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { User as FirebaseUser } from 'firebase/auth';
import type { UserAccount, UserRole } from '../src/types/domain';
import { GuidedWalkthroughPage } from '../src/pages/public/GuidedWalkthroughPage';

interface MockAuthState {
  user: UserAccount | null;
  firebaseUser: FirebaseUser | null;
  isSuperAdmin: boolean;
  workspaceError: string | null;
  isAuthLoading: boolean;
  isAuthReady: boolean;
  selectWorkspace: ReturnType<typeof vi.fn>;
  retryWorkspaceSync: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
}

const mockUseAuth = vi.fn<() => MockAuthState>();

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../src/services/firebase', () => ({
  BOOTSTRAP_OWNER_EMAIL: 'hello.bugichugistudio@gmail.com',
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
  },
  app: {},
  auth: { currentUser: null },
  db: {},
  googleProvider: {},
  ensureAuthPersistence: vi.fn(async () => {}),
  handleFirestoreError: vi.fn((error: unknown) => {
    throw error instanceof Error ? error : new Error(String(error));
  }),
  testConnection: vi.fn(async () => true),
}));

import {
  RequireAuthenticatedGoogle,
  RequirePosAuth,
  RequireSuperAdmin,
} from '../src/components/RouteGuards';

function makeFirebaseUser(overrides: Partial<FirebaseUser> = {}): FirebaseUser {
  return {
    uid: 'fb_uid_1',
    email: 'hello.bugichugistudio@gmail.com',
    emailVerified: true,
    displayName: 'Test User',
    isAnonymous: false,
    providerData: [],
    ...overrides,
  } as unknown as FirebaseUser;
}

function makeUserAccount(overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    id: 'user_1',
    email: 'hello.bugichugistudio@gmail.com',
    name: 'Bugichugi Owner',
    phone: '+8801700000000',
    role: 'SUPER_ADMIN',
    tenantId: null,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function setAuthState(overrides: Partial<MockAuthState> = {}): MockAuthState {
  const state: MockAuthState = {
    user: null,
    firebaseUser: null,
    isSuperAdmin: false,
    workspaceError: null,
    isAuthLoading: false,
    isAuthReady: true,
    selectWorkspace: vi.fn(async () => null),
    retryWorkspaceSync: vi.fn(async () => {}),
    logout: vi.fn(async () => {}),
    ...overrides,
  };
  mockUseAuth.mockReturnValue(state);
  return state;
}

function renderWithRouter(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/auth/login" element={<div data-testid="route-login">Login Page</div>} />
        <Route path="/workspaces" element={<div data-testid="route-workspaces">Workspaces Page</div>} />
        <Route
          path="/workspaces-guarded"
          element={
            <RequireAuthenticatedGoogle>
              <div data-testid="google-protected">Google Authenticated Area</div>
            </RequireAuthenticatedGoogle>
          }
        />
        <Route
          path="/pos"
          element={
            <RequirePosAuth>
              <div data-testid="pos-protected">POS Protected Area</div>
            </RequirePosAuth>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireSuperAdmin>
              <div data-testid="admin-protected">Super Admin Protected Area</div>
            </RequireSuperAdmin>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RouteGuards Unit Verification Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe('RequireSuperAdmin', () => {
    it('holds on loading state while Firebase Auth initialization is pending', () => {
      setAuthState({ isAuthReady: false });

      renderWithRouter('/admin');

      expect(screen.getByText('Verifying Super Admin session...')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
      expect(screen.queryByTestId('route-login')).not.toBeInTheDocument();
      expect(screen.queryByTestId('route-workspaces')).not.toBeInTheDocument();
    });

    it('renders recovery card with working retry and sign out actions when workspace sync fails', () => {
      const authState = setAuthState({
        isAuthReady: true,
        user: null,
        firebaseUser: makeFirebaseUser({ email: 'hello.bugichugistudio@gmail.com' }),
        workspaceError: 'Temporary Firestore unavailability during membership check.',
      });

      renderWithRouter('/admin');

      expect(screen.getByText('Unable to Verify Super Admin Session')).toBeInTheDocument();
      expect(screen.getByText('hello.bugichugistudio@gmail.com')).toBeInTheDocument();
      expect(
        screen.getByText('Temporary Firestore unavailability during membership check.'),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Retry Cloud Sync' }));
      expect(authState.retryWorkspaceSync).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
      expect(authState.logout).toHaveBeenCalledTimes(1);
    });

    it('disables retry button and shows retrying state while auth sync is in flight', () => {
      setAuthState({
        isAuthReady: true,
        isAuthLoading: true,
        user: null,
        firebaseUser: makeFirebaseUser(),
        workspaceError: 'Network timeout',
      });

      renderWithRouter('/admin');

      const retryButton = screen.getByRole('button', { name: 'Retrying...' });
      expect(retryButton).toBeDisabled();
    });

    it('redirects unauthenticated visitors to /auth/login', () => {
      setAuthState({
        isAuthReady: true,
        user: null,
        firebaseUser: null,
      });

      renderWithRouter('/admin');

      expect(screen.getByTestId('route-login')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
    });

    it('redirects signed-in Google users without an active user profile to /workspaces', () => {
      setAuthState({
        isAuthReady: true,
        user: null,
        firebaseUser: makeFirebaseUser({ email: 'staff@restaurant.com' }),
      });

      renderWithRouter('/admin');

      expect(screen.getByTestId('route-workspaces')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
    });

    it('grants access exclusively when verified hello.bugichugistudio@gmail.com holds SUPER_ADMIN', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: true,
        firebaseUser: makeFirebaseUser({
          email: 'hello.bugichugistudio@gmail.com',
          emailVerified: true,
        }),
        user: makeUserAccount({
          email: 'hello.bugichugistudio@gmail.com',
          role: 'SUPER_ADMIN',
          tenantId: null,
        }),
      });

      renderWithRouter('/admin');

      expect(screen.getByTestId('admin-protected')).toBeInTheDocument();
    });

    it('normalizes mixed-case verified hello.bugichugistudio@gmail.com email and grants access', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: true,
        firebaseUser: makeFirebaseUser({
          email: '  HELLO.BugichugiStudio@GMAIL.com ',
          emailVerified: true,
        }),
        user: makeUserAccount({
          email: 'hello.bugichugistudio@gmail.com',
          role: 'SUPER_ADMIN',
          tenantId: null,
        }),
      });

      renderWithRouter('/admin');

      expect(screen.getByTestId('admin-protected')).toBeInTheDocument();
    });

    it('rejects hello.bugichugistudio@gmail.com if emailVerified is false and redirects to /workspaces', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: false,
        firebaseUser: makeFirebaseUser({
          email: 'hello.bugichugistudio@gmail.com',
          emailVerified: false,
        }),
        user: makeUserAccount({
          email: 'hello.bugichugistudio@gmail.com',
          role: 'SUPER_ADMIN',
          tenantId: null,
        }),
      });

      renderWithRouter('/admin');

      expect(screen.getByTestId('route-workspaces')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
    });

    it('rejects any unauthorized email even with spoofed SUPER_ADMIN role and redirects to /workspaces', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: true,
        firebaseUser: makeFirebaseUser({
          email: 'intruder@gmail.com',
          emailVerified: true,
        }),
        user: makeUserAccount({
          email: 'intruder@gmail.com',
          role: 'SUPER_ADMIN',
          tenantId: null,
        }),
      });

      renderWithRouter('/admin');

      expect(screen.getByTestId('route-workspaces')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
    });

    it('redirects normal verified restaurant owners away from /admin to /workspaces', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: false,
        firebaseUser: makeFirebaseUser({
          email: 'owner@dhakabites.com',
          emailVerified: true,
        }),
        user: makeUserAccount({
          email: 'owner@dhakabites.com',
          role: 'OWNER',
          tenantId: 'tenant_dhaka_1',
        }),
      });

      renderWithRouter('/admin');

      expect(screen.getByTestId('route-workspaces')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
    });

    it('rejects /admin access when firebaseUser is absent even if a local user claim exists', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: false,
        firebaseUser: null,
        user: makeUserAccount({
          email: 'hello.bugichugistudio@gmail.com',
          role: 'SUPER_ADMIN',
          tenantId: null,
        }),
      });

      renderWithRouter('/admin');

      expect(screen.getByTestId('route-login')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
    });

    it('prompts verified Super Admin viewing a restaurant tenant to switch context to __ADMIN__', () => {
      const authState = setAuthState({
        isAuthReady: true,
        isSuperAdmin: true,
        firebaseUser: makeFirebaseUser({
          email: 'hello.bugichugistudio@gmail.com',
          emailVerified: true,
        }),
        user: makeUserAccount({
          email: 'hello.bugichugistudio@gmail.com',
          role: 'OWNER',
          tenantId: 'tenant_dhaka_1',
        }),
      });

      renderWithRouter('/admin');

      expect(screen.getByText('Switch to Central Super Admin?')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Return to POS' })).toHaveAttribute('href', '/pos');
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Open Super Admin' }));
      expect(authState.selectWorkspace).toHaveBeenCalledWith('__ADMIN__');
    });
  });

  describe('RequirePosAuth', () => {
    it('holds on loading state while workspace auth readiness is pending', () => {
      setAuthState({ isAuthReady: false });

      renderWithRouter('/pos');

      expect(screen.getByText('Verifying workspace session...')).toBeInTheDocument();
      expect(screen.queryByTestId('pos-protected')).not.toBeInTheDocument();
    });

    it('renders workspace sync recovery card when Firebase user is present but membership sync fails', () => {
      const authState = setAuthState({
        isAuthReady: true,
        user: null,
        firebaseUser: makeFirebaseUser({ email: 'cashier@dhakabites.com' }),
        workspaceError: 'Permission denied reading tenant workspace.',
      });

      renderWithRouter('/pos');

      expect(screen.getByText('Unable to Load Restaurant Workspace')).toBeInTheDocument();
      expect(screen.getByText('cashier@dhakabites.com')).toBeInTheDocument();
      expect(screen.getByText('Permission denied reading tenant workspace.')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Retry Cloud Sync' }));
      expect(authState.retryWorkspaceSync).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
      expect(authState.logout).toHaveBeenCalledTimes(1);
    });

    it('redirects unauthenticated users to /auth/login', () => {
      setAuthState({
        isAuthReady: true,
        user: null,
        firebaseUser: null,
      });

      renderWithRouter('/pos');

      expect(screen.getByTestId('route-login')).toBeInTheDocument();
      expect(screen.queryByTestId('pos-protected')).not.toBeInTheDocument();
    });

    it('redirects workspace-less verified Google users to /workspaces', () => {
      setAuthState({
        isAuthReady: true,
        user: null,
        firebaseUser: makeFirebaseUser({ email: 'newuser@gmail.com' }),
      });

      renderWithRouter('/pos');

      expect(screen.getByTestId('route-workspaces')).toBeInTheDocument();
      expect(screen.queryByTestId('pos-protected')).not.toBeInTheDocument();
    });

    it('redirects pure Super Admin context (role SUPER_ADMIN without tenantId) to /admin', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: true,
        firebaseUser: makeFirebaseUser({
          email: 'hello.bugichugistudio@gmail.com',
          emailVerified: true,
        }),
        user: makeUserAccount({
          email: 'hello.bugichugistudio@gmail.com',
          role: 'SUPER_ADMIN',
          tenantId: null,
        }),
      });

      renderWithRouter('/pos');

      expect(screen.getByTestId('admin-protected')).toBeInTheDocument();
      expect(screen.queryByTestId('pos-protected')).not.toBeInTheDocument();
    });

    it('allows SUPER_ADMIN scoped into a restaurant tenant (tenantId present) to access /pos', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: true,
        firebaseUser: makeFirebaseUser({
          email: 'hello.bugichugistudio@gmail.com',
          emailVerified: true,
        }),
        user: makeUserAccount({
          email: 'hello.bugichugistudio@gmail.com',
          role: 'SUPER_ADMIN',
          tenantId: 'tenant_dhaka_1',
        }),
      });

      renderWithRouter('/pos');

      expect(screen.getByTestId('pos-protected')).toBeInTheDocument();
    });

    it.each<Exclude<UserRole, 'SUPER_ADMIN'>>([
      'OWNER',
      'MANAGER',
      'CASHIER',
      'KITCHEN_STAFF',
    ])('grants POS access to authenticated %s staff assigned to a restaurant tenant', (role) => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: false,
        firebaseUser: makeFirebaseUser({
          email: `${role.toLowerCase()}@dhakabites.com`,
          emailVerified: true,
        }),
        user: makeUserAccount({
          email: `${role.toLowerCase()}@dhakabites.com`,
          role,
          tenantId: 'tenant_dhaka_1',
        }),
      });

      renderWithRouter('/pos');

      expect(screen.getByTestId('pos-protected')).toBeInTheDocument();
    });

    it('blocks unauthenticated or synthetic user sessions without a Firebase user from accessing /pos', () => {
      setAuthState({
        isAuthReady: true,
        isSuperAdmin: false,
        firebaseUser: null,
        user: makeUserAccount({
          id: 'synthetic_owner',
          email: 'unauthenticated@dhakabites.com',
          role: 'OWNER',
          tenantId: 'tenant_dhaka_1',
        }),
      });

      renderWithRouter('/pos');

      expect(screen.getByTestId('route-login')).toBeInTheDocument();
      expect(screen.queryByTestId('pos-protected')).not.toBeInTheDocument();
    });
  });

  describe('RequireAuthenticatedGoogle', () => {
    it('holds on Google session verification while auth is not ready', () => {
      setAuthState({ isAuthReady: false });

      renderWithRouter('/workspaces-guarded');

      expect(screen.getByText('Verifying Google session...')).toBeInTheDocument();
      expect(screen.queryByTestId('google-protected')).not.toBeInTheDocument();
    });

    it('redirects visitors without a Firebase Google session to /auth/login', () => {
      setAuthState({ isAuthReady: true, firebaseUser: null });

      renderWithRouter('/workspaces-guarded');

      expect(screen.getByTestId('route-login')).toBeInTheDocument();
    });

    it('allows users with an active Firebase Google session', () => {
      setAuthState({ isAuthReady: true, firebaseUser: makeFirebaseUser() });

      renderWithRouter('/workspaces-guarded');

      expect(screen.getByTestId('google-protected')).toBeInTheDocument();
    });
  });

  describe('GuidedWalkthroughPage (/walkthrough)', () => {
    it('renders read-only Interactive Sample Preview badge and simulates offline order queue safely', () => {
      render(
        <MemoryRouter initialEntries={['/walkthrough']}>
          <GuidedWalkthroughPage />
        </MemoryRouter>
      );

      expect(screen.getByText('Interactive Sample Preview — Read-Only Sample Data')).toBeInTheDocument();
      expect(screen.getByText('Dhaka Heritage Kitchen (Sample Preview)')).toBeInTheDocument();

      // Switch to offline simulated mode and submit pre-filled cart
      fireEvent.click(screen.getByRole('button', { name: /Network: Online/i }));
      fireEvent.click(screen.getByRole('button', { name: /Save Sample Order Offline \(IndexedDB\)/i }));

      expect(screen.getByText(/saved in local IndexedDB simulation while offline/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /3\. Offline Queue \(1\)/i })).toBeInTheDocument();
    });
  });
});
