import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  usePos: vi.fn(),
  getBusinessProfile: vi.fn(),
}));

vi.mock('../src/context/AuthContext', () => ({ useAuth: mocks.useAuth }));
vi.mock('../src/context/PosContext', () => ({ usePos: mocks.usePos }));
vi.mock('../src/services/universalBusiness', () => ({ getBusinessProfile: mocks.getBusinessProfile }));

import { RoleDashboardPage } from '../src/pages/pos/RoleDashboardPage';
import { DashboardPage } from '../src/pages/pos/DashboardPage';
import { BusinessTemplateStatusCard } from '../src/components/dashboard/BusinessTemplateStatusCard';

const emptyPos = {
  tenant: { id: 'tenant_test', name: 'Test Workspace' },
  orders: [],
  products: [],
  customers: [],
  staff: [],
  isLoading: false,
  refreshData: vi.fn(async () => {}),
};

function renderRole(role: string) {
  mocks.useAuth.mockReturnValue({ user: { role } });
  mocks.usePos.mockReturnValue(emptyPos);
  return render(<MemoryRouter><RoleDashboardPage /></MemoryRouter>);
}

describe('role-specific operational dashboards', () => {
  beforeEach(() => {
    mocks.getBusinessProfile.mockResolvedValue(null);
  });
  afterEach(() => cleanup());

  it('keeps the Owner on the full owner dashboard', () => {
    mocks.useAuth.mockReturnValue({ user: { role: 'OWNER' } });
    mocks.usePos.mockReturnValue({ ...emptyPos, ingredients: [] });
    render(<MemoryRouter><DashboardPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Owner Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Manager Dashboard' })).not.toBeInTheDocument();
  });

  it('renders the Admin dashboard with team and finance controls', async () => {
    renderRole('ADMIN');
    expect(screen.getByRole('heading', { name: 'Admin Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Team & Access')).toBeInTheDocument();
    expect(screen.getByText('Finance & Reports')).toBeInTheDocument();
    expect(screen.getByText('Team Members')).toBeInTheDocument();
  });

  it('renders the Manager dashboard without admin-only team and finance shortcuts', () => {
    renderRole('MANAGER');
    expect(screen.getByRole('heading', { name: 'Manager Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Purchasing')).toBeInTheDocument();
    expect(screen.queryByText('Team & Access')).not.toBeInTheDocument();
    expect(screen.queryByText('Finance & Reports')).not.toBeInTheDocument();
  });

  it('limits Cashier dashboard shortcuts to POS and customer workflows', () => {
    renderRole('CASHIER');
    expect(screen.getByRole('heading', { name: 'Cashier Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Open POS Counter')).toBeInTheDocument();
    expect(screen.getAllByText('Customers').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('Purchasing')).not.toBeInTheDocument();
    expect(screen.queryByText('Inventory')).not.toBeInTheDocument();
    expect(screen.queryByText("Today's Sales")).toBeInTheDocument();
  });

  it('renders Kitchen Staff queue without financial metrics or purchasing controls', () => {
    renderRole('KITCHEN_STAFF');
    expect(screen.getByRole('heading', { name: 'Kitchen Dashboard' })).toBeInTheDocument();
    expect(screen.getByText(/0 orders are pending or being prepared/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Kitchen Display/ })).toHaveAttribute('href', '/pos/kitchen');
    expect(screen.queryByText("Today's Sales")).not.toBeInTheDocument();
    expect(screen.queryByText('Purchasing')).not.toBeInTheDocument();
  });
});

describe('business template dashboard readiness', () => {
  afterEach(() => cleanup());

  it('shows planned capabilities as planned, never as available', async () => {
    mocks.getBusinessProfile.mockResolvedValue({
      id: 'profile_test', tenantId: 'tenant_test', ownerUid: 'owner_test', memberUids: [],
      name: 'Test Fashion Shop', categoryId: null, customCategoryName: '',
      templateId: 'FASHION', businessModel: 'PRODUCT', currency: 'BDT', timezone: 'Asia/Dhaka',
      vatRateBps: 0, serviceChargeBps: 0, enabledModules: ['legacy-kitchen-module'],
    });
    render(<BusinessTemplateStatusCard tenantId="tenant_test" />);
    expect(await screen.findByRole('heading', { name: 'Fashion and Apparel' })).toBeInTheDocument();
    expect(screen.getByText('product variants · Planned')).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.textContent?.replace(/\s+/g, ' ').trim() === 'product service catalog · Available')).toBeInTheDocument();
    expect(screen.getByText((_, element) => element?.textContent?.replace(/\s+/g, ' ').trim() === 'product variants · Planned')).toBeInTheDocument();
    expect(screen.getByText(/Planned workflows remain disabled/)).toBeInTheDocument();
  });

  it('keeps legacy workspace status explicit when no template exists', async () => {
    mocks.getBusinessProfile.mockResolvedValue(null);
    render(<BusinessTemplateStatusCard tenantId="tenant_test" />);
    expect(await screen.findByText(/No business template is configured/)).toBeInTheDocument();
  });
});
