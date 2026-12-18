import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from '../src/pages/public/LandingPage';
import { PricingPage } from '../src/pages/public/PricingPage';
import { SolutionsPage } from '../src/pages/public/SolutionsPage';
import { RegisterBusinessPage } from '../src/pages/auth/AuthPages';
import { AiIntelligencePage } from '../src/pages/public/AiIntelligencePage';
import { SupportFaqPage } from '../src/pages/public/SupportFaqPage';
import { NotFoundPage } from '../src/pages/public/NotFoundPage';
import { GuidedWalkthroughPage } from '../src/pages/public/GuidedWalkthroughPage';
import { FeaturesPage } from '../src/pages/public/FeaturesPage';
import { ProductDemoPage } from '../src/pages/public/ProductDemoPage';
import { LegalPage } from '../src/pages/public/LegalPage';
import App from '../src/App';
import { LoginPage } from '../src/pages/auth/AuthPages';
import { DEFAULT_PLATFORM_SETTINGS, DEFAULT_SAAS_PRODUCTS, DEFAULT_SUBSCRIPTION_PLANS } from '../src/services/platformDefaults';

const mockApiRequest = vi.fn();

vi.mock('../src/context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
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

vi.mock('../src/services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

vi.mock('../src/context/PosContext', () => ({
  PosProvider: ({ children }: { children: React.ReactNode }) => children,
}));

describe('Public BUGICHUGI POS Website', () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
  });

  it('keeps the lazy authenticated route table at the router root so registration resolves correctly', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    window.history.pushState({}, '', '/auth/register');

    render(<App />);

    expect(await screen.findByRole('heading', { name: /Register Your Business/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Sign in to Bugichugi POS/i })).not.toBeInTheDocument();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders LandingPage with BUGICHUGI DIGITAL branding, honest offline boundaries, and AI Coming Soon disclosure', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/BUGICHUGI DIGITAL PRESENTS/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Business Never Stops\./i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/One Platform\. Every Business\./i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Your Business Doesn't Stop When the Internet Does\./i)).toBeInTheDocument();
    expect(screen.getAllByText(/Current Focus/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Coming Soon/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/© 2026 BUGICHUGI POS\. All Rights Reserved\./i)).toBeInTheDocument();
  });

  it('renders PricingPage as Commercial Preview with monthly and proposed annual toggle', () => {
    render(
      <MemoryRouter initialEntries={['/pricing']}>
        <PricingPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Commercial Preview \(Pending Billing Activation\)/i)).toBeInTheDocument();
    expect(screen.getByText('Free (৳0)')).toBeInTheDocument();
    expect(screen.getByText('৳499')).toBeInTheDocument();
    expect(screen.getByText('৳999')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Discuss .* Plan/i })).toHaveLength(4);
    expect(screen.getAllByRole('link', { name: /Discuss .* Plan/i }).every((link) => link.getAttribute('href') === '/demo#book-demo')).toBe(true);
    expect(screen.getByText(/do not change your workspace plan or activate a charge/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Proposed Annual/i }));

    expect(screen.getByText('৳3,990')).toBeInTheDocument();
    expect(screen.getByText('৳7,990')).toBeInTheDocument();
  });

  it('renders SolutionsPage distinguishing the current Restaurant product focus from Expansion Roadmap modules', () => {
    render(
      <MemoryRouter initialEntries={['/solutions']}>
        <SolutionsPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Current Focus · Current Product Focus/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Restaurant POS Is Our Current Focus/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Live Today for Restaurants/i })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Restaurant & Food Business/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Expansion Roadmap/i).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText(/Future Expansion/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/fully operational now/i)).not.toBeInTheDocument();
  });

  it('renders registration as a 14-day trial without exposing conflicting paid plan prices', () => {
    render(
      <MemoryRouter initialEntries={['/auth/register']}>
        <RegisterBusinessPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Register Your Business/i })).toBeInTheDocument();
    expect(screen.getByText('14-Day Trial Workspace')).toBeInTheDocument();
    expect(screen.getByText(/No paid subscription tier or price is selected or charged during registration/i)).toBeInTheDocument();
    expect(screen.queryByText('৳499/mo')).not.toBeInTheDocument();
    expect(screen.queryByText('৳999/mo')).not.toBeInTheDocument();
    expect(screen.queryByText('৳1,999/mo')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue with Google & Start 14-Day Free Trial/i })).toBeInTheDocument();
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
    expect(screen.getByText(/Does it really work when my restaurant internet disconnects\?/i)).toBeInTheDocument();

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
    expect(screen.getByRole('link', { name: /Book a Free Demo/i })).toHaveAttribute('href', '/demo#book-demo');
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
    expect(screen.getByRole('heading', { name: /Organized Systems for Fast Counters and Clean Books\./i })).toBeInTheDocument();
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
