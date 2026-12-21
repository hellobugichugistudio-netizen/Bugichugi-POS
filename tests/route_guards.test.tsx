import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { UserAccount, UserRole } from '../src/types/domain';
import { GuidedWalkthroughPage } from '../src/pages/public/GuidedWalkthroughPage';

interface MockAuthState {
  user: UserAccount | null;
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

import {
  RequireAuthenticatedGoogle,
  RequirePosAuth,
  RequireSuperAdmin,
  RequireWorkspaceRoles,
} from '../src/components/RouteGuards';

function makeUserAccount(overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    id: 'user_1',
    email: 'owner@example.com',
    name: 'Test Owner',
    phone: '',
    role: 'OWNER',
    tenantId: 'business_1',
    isActive: true,
    emailVerified: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function setAuthState(overrides: Partial<MockAuthState> = {}): MockAuthState {
  const state: MockAuthState = {
    user: null,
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
              <div data-testid="google-protected">Cloudflare Authenticated Area</div>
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
              <div data-testid="admin-protected">Legacy Admin Console</div>
            </RequireSuperAdmin>
          }
        />
        <Route
          path="/reports-guarded"
          element={
            <RequireWorkspaceRoles roles={['OWNER', 'ADMIN', 'MANAGER']}>
              <div data-testid="reports-protected">Finance Reports</div>
            </RequireWorkspaceRoles>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Cloudflare Route Guards', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  describe('RequireSuperAdmin', () => {
    it('waits for Cloudflare auth readiness', () => {
      setAuthState({ isAuthReady: false });
      renderWithRouter('/admin');
      expect(screen.getByText('Verifying platform access...')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
    });

    it('redirects signed-out visitors to login', () => {
      setAuthState({ isAuthReady: true, user: null });
      renderWithRouter('/admin');
      expect(screen.getByTestId('route-login')).toBeInTheDocument();
    });

    it('does not expose the legacy platform admin console to workspace users', () => {
      setAuthState({ isAuthReady: true, user: makeUserAccount() });
      renderWithRouter('/admin');
      expect(screen.getByTestId('pos-protected')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-protected')).not.toBeInTheDocument();
    });
  });

  describe('RequirePosAuth', () => {
    it('waits for Cloudflare session readiness', () => {
      setAuthState({ isAuthReady: false });
      renderWithRouter('/pos');
      expect(screen.getByText('Verifying workspace session...')).toBeInTheDocument();
      expect(screen.queryByTestId('pos-protected')).not.toBeInTheDocument();
    });

    it('redirects signed-out users to login even when the initial /me call returned 401', () => {
      setAuthState({ isAuthReady: true, user: null, workspaceError: 'Authentication required.' });
      renderWithRouter('/pos');
      expect(screen.getByTestId('route-login')).toBeInTheDocument();
      expect(screen.queryByText('Unable to Load Workspace')).not.toBeInTheDocument();
    });

    it('shows recovery actions when an authenticated user cannot load their workspace', () => {
      const authState = setAuthState({
        user: makeUserAccount(),
        workspaceError: 'Permission denied reading tenant workspace.',
      });
      renderWithRouter('/pos');
      expect(screen.getByText('Unable to Load Workspace')).toBeInTheDocument();
      expect(screen.getByText('owner@example.com')).toBeInTheDocument();
      expect(screen.getByText('Permission denied reading tenant workspace.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Retry Cloud Sync' }));
      expect(authState.retryWorkspaceSync).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
      expect(authState.logout).toHaveBeenCalledTimes(1);
    });

    it.each<Exclude<UserRole, 'SUPER_ADMIN'>>([
      'OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF',
    ])('allows an authenticated %s workspace member', (role) => {
      setAuthState({ user: makeUserAccount({ role }) });
      renderWithRouter('/pos');
      expect(screen.getByTestId('pos-protected')).toBeInTheDocument();
    });
  });


  describe('RequireWorkspaceRoles (direct route authorization)', () => {
    it('waits until workspace auth is ready', () => {
      setAuthState({ isAuthReady: false, user: makeUserAccount() });
      renderWithRouter('/reports-guarded');
      expect(screen.getByText('Verifying workspace permissions...')).toBeInTheDocument();
      expect(screen.queryByTestId('reports-protected')).not.toBeInTheDocument();
    });

    it.each<UserRole>(['OWNER', 'ADMIN', 'MANAGER'])('allows %s to open finance reports', (role) => {
      setAuthState({ user: makeUserAccount({ role }) });
      renderWithRouter('/reports-guarded');
      expect(screen.getByTestId('reports-protected')).toBeInTheDocument();
    });

    it.each<UserRole>(['CASHIER', 'KITCHEN_STAFF'])('blocks %s from finance reports even with a direct URL', (role) => {
      setAuthState({ user: makeUserAccount({ role }) });
      renderWithRouter('/reports-guarded');
      expect(screen.getByTestId('pos-protected')).toBeInTheDocument();
      expect(screen.queryByTestId('reports-protected')).not.toBeInTheDocument();
    });
  });

  describe('RequireAuthenticatedGoogle (Cloudflare identity)', () => {
    it('waits for session verification while auth is not ready', () => {
      setAuthState({ isAuthReady: false });
      renderWithRouter('/workspaces-guarded');
      expect(screen.getByText('Verifying Cloudflare session...')).toBeInTheDocument();
      expect(screen.queryByTestId('google-protected')).not.toBeInTheDocument();
    });

    it('redirects visitors without a Cloudflare session to login', () => {
      setAuthState({ isAuthReady: true, user: null });
      renderWithRouter('/workspaces-guarded');
      expect(screen.getByTestId('route-login')).toBeInTheDocument();
    });

    it('allows a verified Cloudflare user session', () => {
      setAuthState({ isAuthReady: true, user: makeUserAccount({ emailVerified: true }) });
      renderWithRouter('/workspaces-guarded');
      expect(screen.getByTestId('google-protected')).toBeInTheDocument();
    });
  });

  describe('GuidedWalkthroughPage (/walkthrough)', () => {
    it('renders read-only sample data and simulates an offline order queue safely', () => {
      render(
        <MemoryRouter initialEntries={['/walkthrough']}>
          <GuidedWalkthroughPage />
        </MemoryRouter>
      );
      expect(screen.getByText('Interactive Sample Preview — Illustrative POS Workflow')).toBeInTheDocument();
      expect(screen.getByText('Dhaka Heritage Kitchen (Sample Preview)')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Network: Online/i }));
      fireEvent.click(screen.getByRole('button', { name: /Save Sample Order in Offline Demo Queue/i }));
      expect(screen.getByText(/saved in this page's offline demonstration state/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /3\. Offline Queue \(1\)/i })).toBeInTheDocument();
    });
  });
});
