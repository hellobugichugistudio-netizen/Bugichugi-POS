import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from '../src/pages/public/LandingPage';
import { PricingPage } from '../src/pages/public/PricingPage';
import { SolutionsPage } from '../src/pages/public/SolutionsPage';
import { RegisterBusinessPage } from '../src/pages/auth/AuthPages.firebase';
import { AiIntelligencePage } from '../src/pages/public/AiIntelligencePage';
import { SupportFaqPage } from '../src/pages/public/SupportFaqPage';
import { NotFoundPage } from '../src/pages/public/NotFoundPage';
import { GuidedWalkthroughPage } from '../src/pages/public/GuidedWalkthroughPage';
import { FeaturesPage } from '../src/pages/public/FeaturesPage';
import { ProductDemoPage } from '../src/pages/public/ProductDemoPage';
import { LegalPage } from '../src/pages/public/LegalPage';
import { LoginPage } from '../src/pages/auth/AuthPages.firebase';
import { DEFAULT_PLATFORM_SETTINGS, DEFAULT_SAAS_PRODUCTS, DEFAULT_SUBSCRIPTION_PLANS } from '../src/services/platformDefaults';

const mockApiRequest = vi.fn();

vi.mock('../src/context/AuthContext.firebase', () => ({
  useAuth: () => ({
    user: null,
    firebaseUser: null,
    workspaces: [],
    isSuperAdmin: false,
    workspaceError: null,
    hasClaimedAdmin: true,
    backendConnected: true,
    isAuthLoading: false,
    isAuthReady: true,
    signInWithGoogle: vi.fn(async () => ({ user: null, isSuperAdmin: false, workspacesCount: 0, needsOnboarding: false })),
    retryWorkspaceSync: vi.fn(async () => {}),
    logout: vi.fn(async () => {}),
    publicProducts: DEFAULT_SAAS_PRODUCTS,
    publicPlans: DEFAULT_SUBSCRIPTION_PLANS,
    platformSettings: DEFAULT_PLATFORM_SETTINGS,
    theme: 'light',
    toggleTheme: vi.fn(),
  }),
}));


vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    firebaseUser: null,
    workspaces: [],
    isSuperAdmin: false,
    workspaceError: null,
    hasClaimedAdmin: true,
    backendConnected: true,
    isAuthLoading: false,
    isAuthReady: true,
    signInWithGoogle: vi.fn(async () => ({ user: null, isSuperAdmin: false, workspacesCount: 0, needsOnboarding: false })),
    retryWorkspaceSync: vi.fn(async () => {}),
    logout: vi.fn(async () => {}),
    publicProducts: DEFAULT_SAAS_PRODUCTS,
    publicPlans: DEFAULT_SUBSCRIPTION_PLANS,
    platformSettings: DEFAULT_PLATFORM_SETTINGS,
    theme: 'light',
    toggleTheme: vi.fn(),
  }),
}));

vi.mock('../src/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/api')>();
  return { ...actual, apiRequest: (...args: unknown[]) => mockApiRequest(...args) };
});

describe('Public BUGICHUGI POS Website', () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders LandingPage with updated business positioning, honest offline boundaries, and AI Coming Soon disclosure', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/BUGICHUGI DIGITAL PRESENTS/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /One Platform\.Smarter Business\./i })).toBeInTheDocument();
    expect(screen.getByText(/Start Free\. Upgrade Only When You Need More\./i)).toBeInTheDocument();
    expect(screen.getByText(/Your Business Doesn't Stop When the Internet Does\./i)).toBeInTheDocument();
    expect(screen.getByText(/Different Businesses\. One Platform in Progress\./i)).toBeInTheDocument();
    expect(screen.getAllByText(/Coming Soon/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/© 2026 BUGICHUGI POS\. All Rights Reserved\./i)).toBeInTheDocument();
  });

  it('renders PricingPage with free-to-start messaging and no unapproved public prices', () => {
    render(<MemoryRouter initialEntries={['/pricing']}><PricingPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /Why Pay More to Manage Your Business/i })).toBeInTheDocument();
    expect(screen.getByText(/Start Free\. Upgrade Only When You Need More\./i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Get Started Free/i })).toHaveAttribute('href', '/auth/register');
    expect(screen.queryByText('৳499')).not.toBeInTheDocument();
    expect(screen.queryByText('৳999')).not.toBeInTheDocument();
    expect(screen.queryByText('৳3,990')).not.toBeInTheDocument();
  });

  it('renders SolutionsPage with honest industry availability boundaries', () => {
    render(<MemoryRouter initialEntries={['/solutions']}><SolutionsPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /One Flexible Foundation\. Different Ways to Do Business/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Availability varies/i)).toHaveLength(4);
    expect(screen.getByText(/not every industry workflow is fully integrated or available today/i)).toBeInTheDocument();
  });

  it('renders registration as a permanent free workspace without exposing conflicting paid plan prices', () => {
    render(
      <MemoryRouter initialEntries={['/auth/register']}>
        <RegisterBusinessPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Register Your Business/i })).toBeInTheDocument();
    expect(screen.getByText('Permanent Free Workspace')).toBeInTheDocument();
    expect(screen.getByText(/permanent free workspace with no trial countdown, expiry date, or payment required/i)).toBeInTheDocument();
    expect(screen.queryByText(/14-Day Free Trial/i)).not.toBeInTheDocument();
    expect(screen.queryByText('৳499/mo')).not.toBeInTheDocument();
    expect(screen.queryByText('৳999/mo')).not.toBeInTheDocument();
    expect(screen.queryByText('৳1,999/mo')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue with Google & Start Free/i })).toBeInTheDocument();
  });

  it('renders AiIntelligencePage with three roadmap layers and honest release notice', () => {
    render(
      <MemoryRouter initialEntries={['/ai-intelligence']}>
        <AiIntelligencePage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Meet the Intelligence Behind Your Business\./i)).toBeInTheDocument();
    expect(screen.getByText(/Honest Release Notice:/i)).toBeInTheDocument();
    expect(screen.getByText('Ask Your Business')).toBeInTheDocument();
    expect(screen.getByText('AI Profit Intelligence')).toBeInTheDocument();
  });

  it('filters FAQ items and submits valid contact inquiry on SupportFaqPage', async () => {
    mockApiRequest.mockResolvedValue({ message: 'Inquiry saved for support review.' });

    render(
      <MemoryRouter initialEntries={['/faq']}>
        <SupportFaqPage />
      </MemoryRouter>
    );

    const searchInput = screen.getByLabelText(/Search FAQ questions/i);
    fireEvent.change(searchInput, { target: { value: 'offline' } });
    expect(screen.getByText(/Does BUGICHUGI POS work without an internet connection\?/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Rahim Uddin' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'rahim@example.com' } });
    fireEvent.change(screen.getByLabelText(/Details/i), { target: { value: 'Requesting walkthrough for 2 outlets.' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry/i }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Inquiry saved for support review.')).toBeInTheDocument();
  });

  it('renders branded NotFoundPage with noindex directive and links to /demo#book-demo from Walkthrough and Login', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/non-existent-route']}>
        <NotFoundPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Error 404 · Route Not Found/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to Homepage/i })).toHaveAttribute('href', '/');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow');
    unmount();

    const wt = render(
      <MemoryRouter initialEntries={['/walkthrough']}>
        <GuidedWalkthroughPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: /Book a Demo/i })).toHaveAttribute('href', '/demo#book-demo');
    wt.unmount();

    render(
      <MemoryRouter initialEntries={['/auth/login']}>
        <LoginPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: /Contact Sales/i })).toHaveAttribute('href', '/demo#book-demo');
  });

  it('renders FeaturesPage, ProductDemoPage, Legal pages, and toggles mobile navigation drawer cleanly', () => {
    const feat = render(
      <MemoryRouter initialEntries={['/features']}>
        <FeaturesPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Business Tools Designed to Work Better Together\./i })).toBeInTheDocument();
    expect(screen.getAllByText(/^Category [A-F]$/)).toHaveLength(6);

    const menuToggle = screen.getByRole('button', { name: /Open navigation menu/i });
    fireEvent.click(menuToggle);
    expect(screen.getByRole('button', { name: /Close navigation menu/i })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: /Support & Help Center/i })).toHaveAttribute('href', '/support');
    feat.unmount();

    const demo = render(
      <MemoryRouter initialEntries={['/demo']}>
        <ProductDemoPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /See How Counter, Kitchen, and Offline Sync Work Together\./i })).toBeInTheDocument();
    expect(document.getElementById('book-demo')).not.toBeNull();
    demo.unmount();

    for (const [mode, heading] of [
      ['privacy', 'Privacy Policy'],
      ['terms', 'Terms & Conditions'],
      ['data-protection', 'Data Protection & Security'],
    ] as const) {
      const legal = render(
        <MemoryRouter initialEntries={[`/${mode}`]}>
          <LegalPage mode={mode} />
        </MemoryRouter>
      );
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
      legal.unmount();
    }
  });
});
