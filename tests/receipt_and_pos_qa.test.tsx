import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ReceiptModal } from '../src/components/ui/ReceiptModal';
import { OfflineSyncPage } from '../src/pages/pos/OfflineSyncPage';
import { PaymentSettingsPage } from '../src/pages/pos/PaymentSettingsPage';
import { SuperAdminWorkspace } from '../src/pages/admin/SuperAdminWorkspace';
import type { PosOrder, TenantBusiness } from '../src/types/domain';

const mockSyncNow = vi.fn();
const mockRetrySyncItem = vi.fn();
const mockSetSimulateOffline = vi.fn();
const mockApiRequest = vi.fn();

const mockPosState = {
  products: [{ id: 'prod-1', name: 'Kacchi Platter' }],
  categories: [{ id: 'cat-1', name: 'Signature' }],
  tables: [{ id: 'tbl-1', tableNumber: 'T-01' }],
  ingredients: [{ id: 'ing-1', name: 'Basmati Rice' }],
  syncQueue: [
    {
      clientUuid: 'uuid-offline-order-1',
      type: 'CREATE_ORDER' as const,
      payload: {},
      status: 'FAILED' as const,
      retryCount: 2,
      lastError: 'Simulated transient network timeout',
      createdAt: '2026-01-01T08:00:00.000Z',
      updatedAt: '2026-01-01T08:02:00.000Z',
    },
  ],
  browserOnline: true,
  simulateOffline: false,
  setSimulateOffline: mockSetSimulateOffline,
  isEffectivelyOnline: true,
  isSyncing: false,
  lastSyncedAt: '2026-01-01T09:00:00.000Z',
  catalogCachedAt: new Date(Date.now() - 26 * 3600000).toISOString(),
  syncNow: mockSyncNow,
  retrySyncItem: mockRetrySyncItem,
};

let mockBackendConnected = false;

vi.mock('../src/context/PosContext', () => ({
  usePos: () => mockPosState,
}));

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', name: 'Super Admin', email: 'hello.bugichugistudio@gmail.com', role: 'SUPER_ADMIN', tenantId: null },
    workspaces: [],
    backendConnected: mockBackendConnected,
    theme: 'light',
    toggleTheme: vi.fn(),
    logout: vi.fn(async () => {}),
    refreshPublicCatalog: vi.fn(async () => {}),
  }),
}));

vi.mock('../src/services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

const SAMPLE_TENANT: TenantBusiness = {
  id: 'tenant-qa',
  name: 'Nawab Biryani House',
  ownerName: 'Tariq Mahmud',
  email: 'owner@nawabbiryani.example',
  phone: '+8801711000000',
  industryId: 'restaurant-pos',
  address: 'Banani Road 11, Dhaka',
  currency: 'BDT',
  planId: 'growth',
  billingCycle: 'MONTHLY',
  subscriptionStatus: 'ACTIVE',
  trialStartDate: '2026-01-01',
  trialEndDate: '2026-01-15',
  renewalDate: '2026-02-01',
  vatRateBps: 500,
  serviceChargeBps: 500,
  businessHours: '11:00 AM - 11:30 PM',
  receiptFooter: 'Thank you for dining with us.',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const SAMPLE_ORDER: PosOrder = {
  id: 'ord-qa-1',
  clientUuid: 'uuid-qa-1234',
  orderNumber: 'ORD-1042',
  tenantId: 'tenant-qa',
  orderType: 'DINE_IN',
  tableId: 'tbl-4',
  tableNumber: 'T-04',
  guestCount: 3,
  customerId: 'cust-qa-1',
  customerName: 'Nadia Rahman',
  staffId: 'staff-1',
  staffName: 'Sadia Counter',
  items: [
    {
      id: 'item-1',
      productId: 'prod-1',
      productName: 'Mutton Kacchi',
      variationName: 'Full',
      addonNames: ['Borhani', 'Jali Kabab'],
      addonTotalMinor: 0,
      quantity: 2,
      unitPriceMinor: 42000,
      itemDiscountMinor: 0,
      lineTotalMinor: 84000,
      costEstimateMinor: 48000,
      notes: 'Less spice on one plate',
    },
  ],
  subtotalMinor: 84000,
  itemDiscountsMinor: 0,
  billDiscountMinor: 4000,
  taxMinor: 4000,
  serviceChargeMinor: 4000,
  totalMinor: 88000,
  paidMinor: 90000,
  changeMinor: 2000,
  payments: [
    {
      id: 'pay-1',
      method: 'CASH',
      amountMinor: 50000,
      reference: 'MANUAL-CASH',
      verificationStatus: 'MANUAL_RECORDED',
      recordedAt: '2026-01-01T12:00:00.000Z',
    },
    {
      id: 'pay-2',
      method: 'BKASH',
      amountMinor: 40000,
      reference: 'BKASH-REF-1042',
      verificationStatus: 'MANUAL_RECORDED',
      recordedAt: '2026-01-01T12:00:30.000Z',
    },
  ],
  paymentStatus: 'PAID',
  status: 'PAID',
  kitchenStatus: 'PREPARING',
  priority: 'HIGH',
  notes: 'Serve hot with mint chutney',
  stockDeducted: true,
  stockReversed: false,
  syncState: 'SYNCED',
  createdAt: '2026-01-01T12:00:00.000Z',
  updatedAt: '2026-01-01T12:01:00.000Z',
};

describe('POS Printing, Offline Sync, Payment Honesty & Admin Recovery QA', () => {
  beforeEach(() => {
    mockSyncNow.mockReset();
    mockRetrySyncItem.mockReset();
    mockSetSimulateOffline.mockReset();
    mockApiRequest.mockReset();
    mockBackendConnected = false;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders Customer Invoice and KOT modes in ReceiptModal with 80mm/58mm thermal width switching and BDT formatting', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const onClose = vi.fn();

    render(<ReceiptModal order={SAMPLE_ORDER} tenant={SAMPLE_TENANT} onClose={onClose} />);

    const printable = document.getElementById('printable-receipt');
    expect(printable).toHaveAttribute('data-paper', '80mm');
    expect(screen.getByText('Nawab Biryani House')).toBeInTheDocument();
    expect(screen.getByText('৳880')).toBeInTheDocument();
    expect(screen.getByText(/CASH \(Manual Record\)/i)).toBeInTheDocument();
    expect(screen.getByText(/BKASH \(Manual Record\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Ref UUID: uuid-qa-1234/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '58mm' }));
    expect(document.getElementById('printable-receipt')).toHaveAttribute('data-paper', '58mm');

    fireEvent.click(screen.getByRole('button', { name: 'Print Receipt' }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Kitchen Ticket (KOT)' }));
    expect(screen.getByText('Kitchen Order Ticket')).toBeInTheDocument();
    expect(screen.getByText(/\*\*\* HIGH PRIORITY \/ RUSH \*\*\*/i)).toBeInTheDocument();
    expect(screen.getByText(/KITCHEN NOTE: Serve hot with mint chutney/i)).toBeInTheDocument();
    expect(screen.getByText(/Note: Less spice on one plate/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Print KOT' }));
    expect(printSpy).toHaveBeenCalledTimes(2);
  });

  it('displays honest offline/cloud-unreachable/stale-catalog notices and triggers sync & item retry on OfflineSyncPage', async () => {
    mockSyncNow.mockResolvedValue({ synced: 1, failed: 0 });
    mockRetrySyncItem.mockResolvedValue(undefined);

    render(<OfflineSyncPage />);

    expect(screen.getByText(//Cloudflare D1 is currently unreachable/i/i)).toBeInTheDocument();
    expect(screen.getByText(/Cached menu & recipe snapshot is \d+ hours old/i)).toBeInTheDocument();
    expect(screen.getByText('Simulated transient network timeout')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sync Now' }));
    expect(mockSyncNow).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Synchronization pass completed/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry Sync' }));
    expect(mockRetrySyncItem).toHaveBeenCalledWith('uuid-offline-order-1');
  });

  it('enforces honest placeholder boundary with disabled gateway buttons on PaymentSettingsPage', () => {
    render(<PaymentSettingsPage />);

    expect(screen.getByText(/Placeholder mode — no provider is connected/i)).toBeInTheDocument();
    expect(screen.getAllByText('Not Connected')).toHaveLength(4);
    const comingSoonButtons = screen.getAllByRole('button', { name: 'Coming Soon' });
    expect(comingSoonButtons).toHaveLength(4);
    expect(comingSoonButtons.every((btn) => (btn as HTMLButtonElement).disabled)).toBe(true);
  });

  it('renders an error recovery card with Retry action if SuperAdminWorkspace telemetry fails to load', async () => {
    mockBackendConnected = true;
    mockApiRequest
      .mockRejectedValueOnce(new Error('Simulated Firestore overview failure'))
      .mockResolvedValueOnce({
        tenants: [],
        invoices: [],
        products: [],
        tickets: [],
        auditLogs: [],
        users: [],
        settings: {
          annualDiscountPercent: 20,
          annualDiscountLabel: 'Save up to 20%',
          defaultTrialDays: 14,
          maintenanceMode: false,
          supportEmail: 'hello.bugichugistudio@gmail.com',
        },
        inquiries: [],
      });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin/*" element={<SuperAdminWorkspace />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Failed to Load Super Admin Telemetry')).toBeInTheDocument();
    expect(screen.getByText('Simulated Firestore overview failure')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry Telemetry Load' }));
    expect(await screen.findByText('Central Super Admin Dashboard')).toBeInTheDocument();
  });
});
