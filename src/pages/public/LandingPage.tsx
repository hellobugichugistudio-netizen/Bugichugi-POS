import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  ShoppingBag,
  Pill,
  Apple,
  Shirt,
  Cpu,
  Scissors,
  Building2,
  Warehouse,
  Briefcase,
  ArrowRight,
  Check,
  ShieldCheck,
  WifiOff,
  Layers,
  Menu,
  X,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp,
  Mail,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/api';
import { formatBDT } from '../../utils/money';
import type { SaaSProduct } from '../../types/domain';

const PRODUCT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'restaurant-pos': UtensilsCrossed,
  'retail-pos': ShoppingBag,
  'pharmacy-pos': Pill,
  'grocery-pos': Apple,
  'fashion-pos': Shirt,
  'electronics-pos': Cpu,
  'salon-spa': Scissors,
  'hotel-management': Building2,
  'wholesale-pos': Warehouse,
  'business-manager': Briefcase,
};

const COMMON_SAAS_CORE = [
  { name: 'Authentication', desc: 'Role-verified sign-in, password hashing, and session isolation.' },
  { name: 'Tenant Isolation', desc: 'Strict business ID scoping preventing cross-tenant data leaks.' },
  { name: 'Subscription Management', desc: '14-day trials, plan tiers, renewals, and billing invoices.' },
  { name: 'POS & Billing', desc: 'Minor-unit BDT calculations, VAT, discounts, and split tenders.' },
  { name: 'Inventory', desc: 'Real-time stock ledgers, low-stock alerts, and movement logs.' },
  { name: 'Customer CRM', desc: 'Guest profiles, order history, loyalty points, and segments.' },
  { name: 'Finance', desc: 'Revenue, gross profit estimates, expenses, and tax summaries.' },
  { name: 'Staff Management', desc: 'Role-based access, shift scheduling, and attendance tracking.' },
  { name: 'Business Analytics', desc: 'Daily, weekly, and product-level sales visualizations.' },
  { name: 'Notifications', desc: 'Kitchen order alerts, sync warnings, and stock thresholds.' },
  { name: 'Security', desc: 'Server-side RBAC, audit trails, and idempotent transactions.' },
  { name: 'API Integrations', desc: 'Modular REST endpoints ready for future hardware and gateways.' },
];

const JOURNEY_STEPS = [
  { step: '01', title: 'Launch Live Restaurant POS', desc: 'Sign in with your Google account to launch a tenant-isolated Restaurant POS counter, Kitchen Display, and IndexedDB offline sync engine.' },
  { step: '02', title: 'Register Your Business', desc: 'Complete onboarding with your business name, Bangladesh address, industry, and 14-day free trial.' },
  { step: '03', title: 'Configure Menu & Recipes', desc: 'Import food items, set variations and add-ons, and link ingredient recipes for automatic deduction.' },
  { step: '04', title: 'Serve Guests Online or Offline', desc: 'Take dine-in table orders, takeaway, or delivery bills even if internet connectivity drops.' },
  { step: '05', title: 'Coordinate Kitchen & Stock', desc: 'Orders flow to the Kitchen Display while ingredient stock updates deterministically without duplicates.' },
  { step: '06', title: 'Monitor Revenue & Scale', desc: 'Track BDT sales, expenses, and multi-branch growth under one unified Bugichugi account.' },
];

const FAQS = [
  {
    q: 'Does Bugichugi POS keep working when restaurant internet disconnects?',
    a: 'Yes. Menu items, categories, tables, and tax settings are cached in IndexedDB. Cashiers can create orders, calculate VAT, record payments, and print receipts offline. Queued transactions sync with idempotency keys once Cloud Firestore responds.',
  },
  {
    q: 'Are bKash, Nagad, and Card payments processed through live payment gateways?',
    a: 'In the current release, bKash, Nagad, Card, and Bank Transfer are recorded as Manual Payment Records for counter reconciliation. Live merchant gateway webhooks require external merchant credentials.',
  },
  {
    q: 'How does the Central Super Admin architecture work across industries?',
    a: 'All industry products share the Common SaaS Core (authentication, tenant isolation, billing, CRM, finance, and audit logs). Super Admin controls client subscriptions, trial status, and which industry modules are enabled per tenant.',
  },
  {
    q: 'Can I launch Retail POS, Pharmacy POS, or Grocery POS today?',
    a: 'Currently, 01 — Restaurant POS is live and fully operational. Products 02 through 10 are designed in the modular entitlement architecture and marked Coming Soon until their specialized workflows are released.',
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const {
    user,
    firebaseUser,
    workspaces,
    isSuperAdmin,
    publicProducts,
    publicPlans,
    platformSettings,
    theme,
    toggleTheme,
  } = useAuth();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<'POS' | 'KDS' | 'OFFLINE'>('POS');
  const [previewCartCount, setPreviewCartCount] = useState(2);
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [selectedProductModal, setSelectedProductModal] = useState<SaaSProduct | null>(null);
  const [enterpriseModalOpen, setEnterpriseModalOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Contact form state
  const [contactForm, setContactForm] = useState({ name: '', email: '', phone: '', company: '', topic: 'Sales & Onboarding', message: '' });
  const [contactStatus, setContactStatus] = useState<{ type: 'idle' | 'submitting' | 'success' | 'error'; text: string }>({
    type: 'idle',
    text: '',
  });

  const isRealSignedIn = Boolean(firebaseUser);

  const handleOpenWorkspace = () => {
    if (isRealSignedIn) {
      if (user?.role === 'SUPER_ADMIN' && !user.tenantId) {
        navigate('/admin');
      } else if (workspaces.length > 1 || (isSuperAdmin && workspaces.length > 0)) {
        navigate('/workspaces');
      } else if (user?.tenantId) {
        navigate('/pos');
      } else {
        navigate('/workspaces');
      }
      return;
    }
    navigate('/auth/login');
  };

  const handleContactSubmit = async (e: React.FormEvent, defaultTopic?: string) => {
    e.preventDefault();
    setContactStatus({ type: 'submitting', text: '' });
    try {
      const res = await apiRequest<{ message: string }>('/public/contact', {
        method: 'POST',
        body: JSON.stringify({ ...contactForm, topic: defaultTopic || contactForm.topic }),
      });
      setContactStatus({ type: 'success', text: res.message });
      setContactForm({ name: '', email: '', phone: '', company: '', topic: 'Sales & Onboarding', message: '' });
    } catch (err) {
      setContactStatus({ type: 'error', text: err instanceof Error ? err.message : 'Unable to submit message.' });
    }
  };

  const computePlanDisplayPrice = (monthlyMinor: number | null) => {
    if (monthlyMinor === null) return 'Custom Pricing';
    if (billingCycle === 'MONTHLY') {
      return `${formatBDT(monthlyMinor)}/month`;
    }
    const discountPct = platformSettings.annualDiscountPercent || 0;
    const annualMinor = Math.round(monthlyMinor * 12 * ((100 - discountPct) / 100));
    return `${formatBDT(annualMinor)}/year`;
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-neutral-950 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 border-b border-neutral-200/80 dark:border-neutral-800 bg-[#FAF9F7]/95 dark:bg-neutral-950/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a href="#home" className="whitespace-nowrap shrink-0">
            <BrandLogo />
          </a>

          <nav className="hidden xl:flex items-center gap-6 text-sm font-medium text-neutral-600 dark:text-neutral-300">
            <a href="#home" className="hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Home</a>
            <a href="#products" className="hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Products</a>
            <a href="#architecture" className="hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Features</a>
            <a href="#solutions" className="hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Solutions</a>
            <a href="#pricing" className="hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Pricing</a>
            <a href="#about" className="hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">About</a>
            <a href="#roadmap" className="hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Roadmap</a>
            <a href="#contact" className="hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">Contact</a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            {isRealSignedIn ? (
              <Link
                to="/workspaces"
                className="hidden sm:inline-block text-sm font-medium text-neutral-700 dark:text-neutral-200 hover:text-neutral-950 dark:hover:text-white whitespace-nowrap shrink-0 px-2 py-1.5"
              >
                Workspaces
              </Link>
            ) : (
              <Link
                to="/auth/login"
                className="hidden sm:inline-block text-sm font-medium text-neutral-700 dark:text-neutral-200 hover:text-neutral-950 dark:hover:text-white whitespace-nowrap shrink-0 px-2 py-1.5"
              >
                Login
              </Link>
            )}
            <Link
              to="/auth/register"
              className="hidden md:inline-block text-sm font-medium text-neutral-900 dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 rounded-lg px-3.5 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0"
            >
              Start Free Trial
            </Link>
            <button
              type="button"
              onClick={handleOpenWorkspace}
              className="px-4 py-2 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-sm font-medium hover:bg-neutral-800 dark:hover:bg-violet-700 transition-colors whitespace-nowrap shrink-0"
            >
              {isRealSignedIn ? 'Open Workspace' : 'Launch Restaurant POS'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="xl:hidden p-2 rounded-lg text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-4 space-y-3">
            <div className="grid grid-cols-2 gap-2 text-sm font-medium">
              {[
                ['Home', '#home'],
                ['Products', '#products'],
                ['Features', '#architecture'],
                ['Solutions', '#solutions'],
                ['Pricing', '#pricing'],
                ['About', '#about'],
                ['Roadmap', '#roadmap'],
                ['Contact', '#contact'],
              ].map(([label, href]) => (
                <a
                  key={label}
                  href={href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  {label}
                </a>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <Link
                to={isRealSignedIn ? '/workspaces' : '/auth/login'}
                className="flex-1 text-center px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm font-medium"
              >
                {isRealSignedIn ? 'Workspaces' : 'Login'}
              </Link>
              <Link
                to="/auth/register"
                className="flex-1 text-center px-3 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium"
              >
                Start Free Trial
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section id="home" className="pt-14 pb-20 sm:pt-20 sm:pb-24 border-b border-neutral-200 dark:border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-medium tracking-wide text-violet-700 dark:text-violet-400">
              BUGICHUGI POS · Powered by BUGICHUGI DIGITAL · AI-Powered Solutions. Smarter Technology.
            </p>
            <h1 className="font-display font-bold tracking-tight text-neutral-950 dark:text-white leading-[1.08] text-[clamp(2.25rem,4vw,3.5rem)] [text-wrap:balance]">
              Your Business Doesn&apos;t Stop When the Internet Does.
            </h1>
            <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed max-w-xl">
              Business Never Stops. One Platform. Every Business. An offline-first all-in-one Restaurant POS &amp; business management SaaS built for restaurants, cafes, and growing F&amp;B teams in Bangladesh (BDT ৳).
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="#contact"
                onClick={() =>
                  setContactForm((f) => ({
                    ...f,
                    topic: 'Book a Free Demo',
                  }))
                }
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-colors whitespace-nowrap"
              >
                Book a Free Demo
                <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href="#architecture"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white text-sm font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
              >
                Explore Features
              </a>
              <Link
                to="/walkthrough"
                className="inline-flex items-center gap-1.5 px-3 py-3 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:text-violet-700 dark:hover:text-violet-400 whitespace-nowrap"
              >
                Interactive Sample Preview
              </Link>
            </div>

            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span>14-Day Free Trial</span>
              <span aria-hidden="true">·</span>
              <span>IndexedDB Offline-First Checkout</span>
              <span aria-hidden="true">·</span>
              <span>Cloud Firestore Tenant Isolation</span>
            </div>
          </div>

          {/* Interactive Restaurant POS Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-950 text-white flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <span>Bugichugi Bistro</span>
                  <span aria-hidden="true" className="text-neutral-500">·</span>
                  <span className="text-neutral-400">Gulshan-2, Dhaka</span>
                </div>
                <div className="flex items-center gap-1 bg-neutral-800 p-0.5 rounded-md">
                  {(['POS', 'KDS', 'OFFLINE'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setPreviewTab(tab)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                        previewTab === tab ? 'bg-violet-600 text-white' : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      {tab === 'POS' ? 'Counter' : tab === 'KDS' ? 'Kitchen' : 'Offline Sync'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-5 space-y-4">
                {previewTab === 'POS' && (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      {[
                        { label: 'Chicken Burger', price: '৳320', cat: 'Burgers' },
                        { label: 'Kacchi Biryani', price: '৳480', cat: 'Biryani' },
                        { label: 'BBQ Chicken Pizza', price: '৳790', cat: 'Pizza' },
                      ].map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => setPreviewCartCount((c) => c + 1)}
                          className="text-left p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:border-violet-500 transition-colors bg-neutral-50/70 dark:bg-neutral-950"
                        >
                          <div className="text-[11px] text-neutral-500">{item.cat}</div>
                          <div className="text-sm font-semibold mt-0.5 truncate">{item.label}</div>
                          <div className="text-xs font-mono tabular-nums text-violet-700 dark:text-violet-400 mt-1">{item.price}</div>
                        </button>
                      ))}
                    </div>
                    <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-neutral-500">Table T-04 · Dine-In · Interactive Preview</div>
                        <div className="text-sm font-semibold mt-0.5 tabular-nums">
                          {previewCartCount} items selected · Subtotal {formatBDT(previewCartCount * 32000)}
                        </div>
                      </div>
                      <Link
                        to="/auth/register"
                        className="px-3.5 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 whitespace-nowrap"
                      >
                        Start Free Trial
                      </Link>
                    </div>
                  </>
                )}

                {previewTab === 'KDS' && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="font-mono font-semibold">ORD-1045 · T-04</span>
                        <span className="text-amber-600 font-medium">Pending</span>
                      </div>
                      <div className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1">
                        <div>3x Chicken Dum Biryani</div>
                        <div>2x Caramel Velvet Latte</div>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="font-mono font-semibold">ORD-1044 · T-02</span>
                        <span className="text-violet-600 dark:text-violet-400 font-medium">Preparing</span>
                      </div>
                      <div className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1">
                        <div>2x Smoky Beef Smash Burger</div>
                        <div>1x Loaded Masala Fries</div>
                      </div>
                    </div>
                  </div>
                )}

                {previewTab === 'OFFLINE' && (
                  <div className="space-y-3 text-sm">
                    <div className="flex items-center justify-between p-3 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <div className="flex items-center gap-2.5">
                        <WifiOff className="w-4 h-4 text-violet-600" />
                        <div>
                          <div className="font-medium text-xs">IndexedDB Durable Queue</div>
                          <div className="text-xs text-neutral-500">Orders survive offline drops &amp; page reloads with UUID idempotency</div>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">Ready</span>
                    </div>
                    <div className="text-xs text-neutral-500">
                      Synchronization only marks records Synced after Cloud Firestore confirmation.
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Platform Architecture Section */}
      <section id="architecture" className="py-20 border-b border-neutral-200 dark:border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-medium text-violet-700 dark:text-violet-400">Platform Architecture</p>
            <h2 className="font-display text-3xl font-bold tracking-tight [text-wrap:balance]">
              Four Unified Layers Built for Multi-Industry Scale
            </h2>
            <p className="text-neutral-600 dark:text-neutral-300 text-sm sm:text-base leading-relaxed">
              Instead of maintaining fragmented codebases for every business type, Bugichugi POS runs on one shared SaaS core governed by a Central Super Admin.
            </p>
          </div>

          <div className="grid md:grid-cols-4 gap-4">
            {[
              { num: '01', title: 'Central Super Admin', desc: 'Approve tenants, manage 14-day trials, assign subscription tiers, and govern product entitlements.' },
              { num: '02', title: 'Common SaaS Core', desc: 'Twelve reusable services covering auth, tenant isolation, POS math, inventory, CRM, and audit trails.' },
              { num: '03', title: 'Industry Modules', desc: 'Restaurant POS is live today; nine additional vertical modules share the same core entitlement system.' },
              { num: '04', title: 'Scalable Growth', desc: 'Add branches, staff roles, and offline-resilient terminals without migrating your accounting data.' },
            ].map((layer) => (
              <div key={layer.num} className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2.5">
                <div className="font-mono text-xs text-violet-700 dark:text-violet-400 font-semibold">{layer.num}</div>
                <h3 className="font-display font-semibold text-base">{layer.title}</h3>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{layer.desc}</p>
              </div>
            ))}
          </div>

          <div className="pt-4">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-display font-semibold text-lg">Common SaaS Core Modules (12 Shared Foundations)</h3>
              <span className="text-xs text-neutral-500">Tenant-isolated · Role-verified</span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {COMMON_SAAS_CORE.map((mod) => (
                <div key={mod.name} className="p-4 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white/80 dark:bg-neutral-900/80">
                  <div className="font-medium text-sm text-neutral-950 dark:text-white">{mod.name}</div>
                  <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">{mod.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Multi-Industry Products (10 Cards) */}
      <section id="products" className="py-20 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-medium text-violet-700 dark:text-violet-400">Multi-Industry Suite</p>
              <h2 className="font-display text-3xl font-bold tracking-tight">Ten Business Products Under One Brand</h2>
              <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-300">
                01 — Restaurant POS is live and ready for production workspaces. Upcoming industry modules are architected and marked Coming Soon.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {publicProducts.map((product) => {
              const IconComp = PRODUCT_ICONS[product.id] || Layers;
              const isLive = (product.status === 'LIVE' || product.status === 'LIVE_DEMO') && product.isEnabled;
              return (
                <div
                  key={product.id}
                  className={`p-6 rounded-xl border flex flex-col justify-between gap-5 ${
                    isLive
                      ? 'border-violet-400 dark:border-violet-700 bg-white dark:bg-neutral-900'
                      : 'border-neutral-200 dark:border-neutral-800 bg-[#FAF9F7] dark:bg-neutral-950'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="inline-flex items-center gap-2.5">
                        <span className="p-2 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100">
                          <IconComp className="w-4 h-4" />
                        </span>
                        <span className="font-mono text-xs text-neutral-500">{product.indexNumber}</span>
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          isLive ? 'text-emerald-700 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {isLive ? 'Live' : 'Coming Soon'}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-display font-semibold text-lg">{product.name}</h3>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">{product.description}</p>
                    </div>

                    <div className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      {product.features.join(' · ')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                    <button
                      type="button"
                      onClick={() => setSelectedProductModal(product)}
                      className="px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
                    >
                      Learn More
                    </button>
                    {isLive && (
                      <button
                        type="button"
                        onClick={handleOpenWorkspace}
                        className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 transition-colors whitespace-nowrap ml-auto"
                      >
                        Open Restaurant POS
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Why Choose + How It Works / 6-Step Journey */}
      <section id="solutions" className="py-20 border-b border-neutral-200 dark:border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-16">
          <div className="grid lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-medium text-violet-700 dark:text-violet-400">Why Choose Bugichugi POS</p>
              <h2 className="font-display text-3xl font-bold tracking-tight [text-wrap:balance]">
                Engineered for Bangladeshi Hospitality &amp; High-Reliability Operations
              </h2>
              <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-300 leading-relaxed">
                Built around BDT minor-unit precision, local payment tracking (Cash, bKash, Nagad, Card, Bank Transfer), and resilient offline-first billing.
              </p>
            </div>
            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
              {[
                { title: 'Deterministic BDT Math', desc: 'Minor-unit paisa integer calculations eliminate rounding discrepancies across VAT, service charges, and split payments.' },
                { title: 'True IndexedDB Offline Engine', desc: 'Continue ringing orders and printing receipts when Wi-Fi drops. Queued transactions sync with Cloud Firestore idempotency.' },
                { title: 'Recipe-Level Inventory', desc: 'Every burger, biryani, or coffee sold automatically deducts exact ingredient quantities once per order.' },
                { title: 'Strict Tenant & Role Isolation', desc: 'Separate permissions for Super Admin, Owner, Manager, Cashier, and Kitchen Staff enforced by Cloud Firestore Security Rules.' },
              ].map((item) => (
                <div key={item.title} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-1.5">
                  <h3 className="font-display font-semibold text-base">{item.title}</h3>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-6 pt-6 border-t border-neutral-200 dark:border-neutral-800">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-medium text-violet-700 dark:text-violet-400">How It Works</p>
              <h2 className="font-display text-2xl font-bold tracking-tight">Six-Step Customer Journey</h2>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {JOURNEY_STEPS.map((st) => (
                <div key={st.step} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2">
                  <div className="font-mono text-xs font-semibold text-violet-700 dark:text-violet-400">{st.step}</div>
                  <h3 className="font-display font-semibold text-base">{st.title}</h3>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{st.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SaaS Pricing Section */}
      <section id="pricing" className="py-20 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-violet-700 dark:text-violet-400">Transparent SaaS Pricing</p>
              <h2 className="font-display text-3xl font-bold tracking-tight">Start With a 14-Day Free Trial</h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-300">
                {platformSettings.annualDiscountPercent > 0
                  ? `Annual billing includes a configured ${platformSettings.annualDiscountPercent}% discount.`
                  : 'Annual discount is configurable by Central Super Admin (currently displaying standard 12-month billing).'}
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 self-start">
              <button
                type="button"
                onClick={() => setBillingCycle('MONTHLY')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  billingCycle === 'MONTHLY'
                    ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('YEARLY')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  billingCycle === 'YEARLY'
                    ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Yearly {platformSettings.annualDiscountPercent > 0 ? `(-${platformSettings.annualDiscountPercent}%)` : ''}
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
            {publicPlans.map((plan) => {
              const isHighlighted = plan.id === 'growth';
              const isEnterprise = plan.id === 'enterprise';
              return (
                <div
                  key={plan.id}
                  className={`p-6 rounded-xl border flex flex-col justify-between gap-6 ${
                    isHighlighted
                      ? 'border-violet-600 dark:border-violet-500 bg-white dark:bg-neutral-900'
                      : 'border-neutral-200 dark:border-neutral-800 bg-[#FAF9F7] dark:bg-neutral-950'
                  }`}
                >
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="font-display font-bold text-lg">{plan.name}</h3>
                        {isHighlighted && <span className="text-xs font-medium text-violet-700 dark:text-violet-400">Most Popular</span>}
                      </div>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{plan.audience}</p>
                    </div>

                    <div className="font-display text-2xl font-bold font-mono tabular-nums">
                      {computePlanDisplayPrice(plan.monthlyPriceMinor)}
                    </div>

                    <ul className="space-y-2 text-sm text-neutral-700 dark:text-neutral-300">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {isEnterprise ? (
                    <button
                      type="button"
                      onClick={() => setEnterpriseModalOpen(true)}
                      className="w-full px-4 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                    >
                      Contact Enterprise Sales
                    </button>
                  ) : (
                    <Link
                      to={`/auth/register?plan=${plan.id}&cycle=${billingCycle}`}
                      className={`w-full text-center px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                        isHighlighted
                          ? 'bg-violet-600 text-white hover:bg-violet-700'
                          : 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-200'
                      }`}
                    >
                      Start 14-Day Free Trial
                    </Link>
                  )}
                </div>
              );
            })}
          </div>

          {/* Concrete Limits Comparison Table */}
          {publicPlans.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
                  <tr>
                    <th className="py-3 px-4 font-medium">Capacity &amp; Capability</th>
                    {publicPlans.map((p) => (
                      <th key={p.id} className="py-3 px-4 font-semibold text-neutral-900 dark:text-white">{p.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs sm:text-sm">
                  <tr>
                    <td className="py-3 px-4 font-medium">Branches</td>
                    {publicPlans.map((p) => <td key={p.id} className="py-3 px-4">{p.limits.branches}</td>)}
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-medium">Staff Accounts</td>
                    {publicPlans.map((p) => <td key={p.id} className="py-3 px-4">{p.limits.staff}</td>)}
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-medium">Catalog Size</td>
                    {publicPlans.map((p) => <td key={p.id} className="py-3 px-4">{p.limits.menuItems}</td>)}
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-medium">Offline Sync Engine</td>
                    {publicPlans.map((p) => <td key={p.id} className="py-3 px-4">{p.limits.offlineSync}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* About, Roadmap & FAQ */}
      <section id="about" className="py-20 border-b border-neutral-200 dark:border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-medium text-violet-700 dark:text-violet-400">About Bugichugi Studio</p>
            <h2 className="font-display text-3xl font-bold tracking-tight">Built in Bangladesh for Modern Commerce</h2>
            <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-300 leading-relaxed">
              Bugichugi Studio builds practical, resilient business software tailored to local currency (BDT ৳), mobile financial services reconciliation, and uninterrupted counter operations even during unstable network conditions.
            </p>
            <div className="pt-2 flex items-center gap-3 text-xs text-neutral-500">
              <ShieldCheck className="w-4 h-4 text-violet-600" />
              <span>Support: {platformSettings.supportEmail}</span>
            </div>
          </div>

          <div id="roadmap" className="lg:col-span-7 space-y-4">
            <p className="text-xs font-medium text-violet-700 dark:text-violet-400">Product Development Roadmap</p>
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                { phase: 'Phase 1 · Live', title: 'Restaurant POS & Super Admin', desc: 'POS terminal, Table floor plan, KDS, Recipe Inventory, Suppliers, CRM, Finance, Offline IndexedDB Sync.' },
                { phase: 'Phase 2 · Next', title: 'Retail, Grocery & Pharmacy POS', desc: 'Barcode scanning, digital weight scales, batch & expiry tracking, and VAT challan exports.' },
                { phase: 'Phase 3 · Planned', title: 'Fashion, Electronics & Salon', desc: 'Size/color matrices, IMEI warranty tracking, appointment scheduling, and stylist commissions.' },
                { phase: 'Phase 4 · Enterprise', title: 'Hotel, Wholesale & Business Suite', desc: 'Room folio billing, credit distribution ledgers, and multi-branch gateway webhooks.' },
              ].map((r) => (
                <div key={r.phase} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-1.5">
                  <div className="font-mono text-xs text-violet-700 dark:text-violet-400 font-medium">{r.phase}</div>
                  <h3 className="font-display font-semibold text-base">{r.title}</h3>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{r.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ & Contact */}
      <section id="contact" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12">
          <div className="lg:col-span-6 space-y-5">
            <div>
              <p className="text-xs font-medium text-violet-700 dark:text-violet-400">Frequently Asked Questions</p>
              <h2 className="font-display text-2xl font-bold tracking-tight mt-1">Common Questions</h2>
            </div>
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border-y border-neutral-200 dark:border-neutral-800">
              {FAQS.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q} className="py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-4 text-left font-medium text-sm sm:text-base"
                    >
                      <span>{faq.q}</span>
                      {isOpen ? <ChevronUp className="w-4 h-4 shrink-0 text-neutral-500" /> : <ChevronDown className="w-4 h-4 shrink-0 text-neutral-500" />}
                    </button>
                    {isOpen && <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-2 leading-relaxed">{faq.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-6">
            <form
              onSubmit={(e) => handleContactSubmit(e)}
              className="p-6 sm:p-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4"
            >
              <div>
                <h3 className="font-display font-bold text-xl">Book a Free Demo or Contact Sales</h3>
                <p className="text-xs text-neutral-500 mt-1">
                  Schedule a guided walkthrough for your restaurant, cafe, or multi-branch F&amp;B group in Bangladesh.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Your Name"
                  value={contactForm.name}
                  onChange={(e) => setContactForm((f) => ({ ...f, name: e.target.value }))}
                  className="px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
                />
                <input
                  type="email"
                  required
                  placeholder="Email Address"
                  value={contactForm.email}
                  onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))}
                  className="px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
                />
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  type="tel"
                  placeholder="Phone (+880...)"
                  value={contactForm.phone}
                  onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))}
                  className="px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
                />
                <input
                  type="text"
                  placeholder="Restaurant / Business Name"
                  value={contactForm.company}
                  onChange={(e) => setContactForm((f) => ({ ...f, company: e.target.value }))}
                  className="px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
                />
                <select
                  aria-label="Inquiry topic"
                  value={contactForm.topic}
                  onChange={(e) => setContactForm((f) => ({ ...f, topic: e.target.value }))}
                  className="px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm"
                >
                  <option value="Book a Free Demo">Book a Free Demo</option>
                  <option value="Sales & Onboarding">Sales &amp; Onboarding</option>
                  <option value="Multi-Branch Rollout">Multi-Branch Rollout</option>
                  <option value="Enterprise Custom Pricing">Enterprise Inquiry</option>
                </select>
              </div>
              <textarea
                required
                rows={3}
                placeholder="Share your restaurant city, branch count, and preferred callback time..."
                value={contactForm.message}
                onChange={(e) => setContactForm((f) => ({ ...f, message: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
              {contactStatus.type !== 'idle' && contactStatus.text && (
                <div
                  className={`text-xs p-3 rounded-lg ${
                    contactStatus.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                  }`}
                >
                  {contactStatus.text}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={contactStatus.type === 'submitting'}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-colors"
                >
                  {contactStatus.type === 'submitting' ? 'Sending...' : 'Request Free Demo / Send'}
                </button>
                <Link
                  to="/walkthrough"
                  className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline"
                >
                  Or try the Interactive Sample Preview →
                </Link>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <BrandLogo showSubtext compact />
            <p className="text-xs text-neutral-500">
              Business Never Stops. One Platform. Every Business. · Bugichugi Digital (Bugichugi Studio) · © {new Date().getFullYear()}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-neutral-600 dark:text-neutral-400">
            <a href="#products" className="hover:text-neutral-950 dark:hover:text-white">Products</a>
            <a href="#pricing" className="hover:text-neutral-950 dark:hover:text-white">Pricing</a>
            <Link to="/walkthrough" className="hover:text-neutral-950 dark:hover:text-white">Sample Preview</Link>
            <Link to="/auth/login" className="hover:text-neutral-950 dark:hover:text-white">Login</Link>
            <Link to="/auth/register" className="hover:text-neutral-950 dark:hover:text-white">
              Start Free Trial
            </Link>
            <a href="#contact" className="hover:text-neutral-950 dark:hover:text-white">
              Book a Free Demo
            </a>
            <a href={`mailto:${platformSettings.supportEmail}`} className="inline-flex items-center gap-1 hover:text-neutral-950 dark:hover:text-white">
              <Mail className="w-3.5 h-3.5" />
              {platformSettings.supportEmail}
            </a>
          </div>
        </div>
      </footer>

      {/* Product Learn More Modal */}
      {selectedProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-mono text-xs text-violet-700 dark:text-violet-400">
                  {selectedProductModal.indexNumber} · {(selectedProductModal.status === 'LIVE' || selectedProductModal.status === 'LIVE_DEMO') ? 'Live Product' : 'Coming Soon'}
                </div>
                <h3 className="font-display text-xl font-bold mt-1">{selectedProductModal.name}</h3>
                <p className="text-sm text-neutral-500 mt-0.5">{selectedProductModal.tagline}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductModal(null)}
                className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">{selectedProductModal.description}</p>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-neutral-500">Included Capabilities</div>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-sm">
                {selectedProductModal.features.map((f) => (
                  <span key={f} className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-violet-600" />
                    {f}
                  </span>
                ))}
              </div>
            </div>
            <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <div className="text-xs font-semibold text-neutral-500">Modular Architecture &amp; Roadmap</div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400">
                Built on the Bugichugi Common SaaS Core ({selectedProductModal.plannedCapabilities.join(', ')}).
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedProductModal(null)}
                className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium"
              >
                Close
              </button>
              {(selectedProductModal.status === 'LIVE' || selectedProductModal.status === 'LIVE_DEMO') && selectedProductModal.isEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProductModal(null);
                    handleOpenWorkspace();
                  }}
                  className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold"
                >
                  Open Restaurant POS
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Enterprise Contact Modal */}
      {enterpriseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              await handleContactSubmit(e, 'Enterprise Custom Pricing');
              setEnterpriseModalOpen(false);
            }}
            className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Enterprise Custom Plan Inquiry</h3>
              <button type="button" onClick={() => setEnterpriseModalOpen(false)} className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-neutral-500">
              Request multi-branch deployment, custom integrations, or dedicated SLA support from Bugichugi Studio.
            </p>
            <input
              type="text"
              required
              placeholder="Contact Name"
              value={contactForm.name}
              onChange={(e) => setContactForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
            />
            <input
              type="email"
              required
              placeholder="Business Email"
              value={contactForm.email}
              onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
            />
            <input
              type="text"
              required
              placeholder="Company / Group Name"
              value={contactForm.company}
              onChange={(e) => setContactForm((f) => ({ ...f, company: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
            />
            <textarea
              required
              rows={3}
              placeholder="Number of branches, required industry modules, and timeline..."
              value={contactForm.message}
              onChange={(e) => setContactForm((f) => ({ ...f, message: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEnterpriseModalOpen(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold">
                Submit Enterprise Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
