import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from '../src/pages/public/LandingPage';
import { PricingPage } from '../src/pages/public/PricingPage';
import { SolutionsPage } from '../src/pages/public/SolutionsPage';
import { RegisterBusinessPage } from '../src/pages/auth/AuthPages';
import { SupportFaqPage } from '../src/pages/public/SupportFaqPage';
import { NotFoundPage } from '../src/pages/public/NotFoundPage';
import { GuidedWalkthroughPage } from '../src/pages/public/GuidedWalkthroughPage';
import { FeaturesPage } from '../src/pages/public/FeaturesPage';
import { ProductDemoPage } from '../src/pages/public/ProductDemoPage';
import { LegalPage } from '../src/pages/public/LegalPage';
import { LoginPage } from '../src/pages/auth/AuthPages';
import { DEFAULT_PLATFORM_SETTINGS, DEFAULT_SAAS_PRODUCTS, DEFAULT_SUBSCRIPTION_PLANS } from '../src/services/platformDefaults';

const mockApiRequest = vi.fn();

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

vi.mock('../src/services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

describe('Public BUGICHUGI POS Website', () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders LandingPage with universal business positioning and honest offline boundaries', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/BUGICHUGI DIGITAL PRESENTS/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Business Never Stops\./i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/One Platform\. Every Business\./i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Your Business Doesn't Stop When the Internet Does\./i)).toBeInTheDocument();
    expect(screen.getByText(/Business Management · One Flexible Workspace/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /One Flexible Workspace\. Different Ways to Do Business\./i })).toBeInTheDocument();
    expect(screen.queryByText(/Coming Soon/i)).not.toBeInTheDocument();
    expect(screen.getByText(/© 2026 BUGICHUGI POS\. All Rights Reserved\./i)).toBeInTheDocument();
  });

  it('renders PricingPage with the currently available 14-day trial and no unapproved prices', () => {
    render(
      <MemoryRouter initialEntries={['/pricing']}>
        <PricingPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Explore Before You Commit\./i })).toBeInTheDocument();
    expect(screen.getAllByText(/14-day trial workspace/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /Start Your Trial/i })).toHaveAttribute('href', '/auth/register');
    expect(screen.queryByText(/৳499|৳999|Commercial Preview/i)).not.toBeInTheDocument();
  });

  it('renders SolutionsPage for multiple business types without a single-industry focus', () => {
    render(
      <MemoryRouter initialEntries={['/solutions']}>
        <SolutionsPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /One Flexible Workspace\. Different Ways to Do Business\./i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Product-Based Businesses/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Service Businesses/i })).toBeInTheDocument();
    expect(screen.queryByText(/Current Focus|Expansion Roadmap|Future Expansion/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/fully operational now/i)).not.toBeInTheDocument();
  });

  it('keeps public workspace registration closed during Cloudflare staging acceptance', () => {
    render(
      <MemoryRouter initialEntries={['/auth/register']}>
        <RegisterBusinessPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Workspace registration is closed/i })).toBeInTheDocument();
    expect(screen.getByText(/Public registration remains disabled while the Cloudflare staging migration is under acceptance testing/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Return to Sign In/i })).toHaveAttribute('href', '/auth/login');
    expect(screen.queryByText('14-Day Trial Workspace')).not.toBeInTheDocument();
  });

  it('keeps unavailable AI feature claims out of the public landing page', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.queryByRole('link', { name: /AI Intelligence/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/AI roadmap|AI Coming Soon|AI Intelligence Roadmap/i)).not.toBeInTheDocument();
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
    expect(screen.getByRole('heading', { name: /Practical Tools to Organize Your Business\./i })).toBeInTheDocument();
    expect(screen.getAllByText(/^Category [A-E]$/)).toHaveLength(5);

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
    expect(screen.getByRole('heading', { name: /Explore the Workspace and Supported POS Workflows\./i })).toBeInTheDocument();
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
