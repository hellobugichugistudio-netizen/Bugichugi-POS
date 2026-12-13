export interface CommercialPreviewPlan {
  id: 'starter' | 'grow' | 'growth-plus' | 'enterprise';
  name: string;
  targetAudience: string;
  monthlyPriceLabel: string;
  monthlySubLabel: string;
  annualPriceLabel: string;
  annualNote: string;
  branchesLimit: string;
  staffLimit: string;
  aiCreditsLabel: string;
  supportLevel: string;
  statusLabel: string;
  highlighted?: boolean;
  ctaLabel: string;
  ctaTo: string;
  features: string[];
}

/**
 * Single centralized commercial pricing preview configuration.
 * These are proposed commercial tiers & entitlements for public evaluation
 * and remain clearly labeled as Commercial Preview until live billing activation.
 * Active workspace billing continues to rely on DEFAULT_SUBSCRIPTION_PLANS in platformDefaults.ts.
 */
export const COMMERCIAL_PREVIEW_PLANS: CommercialPreviewPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    targetAudience: 'For single-counter outlets getting organized',
    monthlyPriceLabel: 'Free (৳0)',
    monthlySubLabel: 'Proposed free tier',
    annualPriceLabel: 'Free (৳0)',
    annualNote: 'Zero recurring platform fee in proposed launch tier',
    branchesLimit: '1 Branch',
    staffLimit: 'Up to 3 Staff',
    aiCreditsLabel: 'Preview access when AI launches',
    supportLevel: 'Email & Help Center',
    statusLabel: 'Commercial Preview',
    ctaLabel: 'Start 14-Day Trial Workspace',
    ctaTo: '/auth/register?previewPlan=starter',
    features: [
      'POS Terminal & Billing',
      'IndexedDB Offline Order Queue',
      'Basic Menu & Category Setup',
      'Daily Sales Summary',
    ],
  },
  {
    id: 'grow',
    name: 'Grow',
    targetAudience: 'For growing restaurants & active kitchens',
    monthlyPriceLabel: '৳499',
    monthlySubLabel: '/month (Proposed)',
    annualPriceLabel: '৳3,990',
    annualNote: 'Proposed annual billing option (pending activation)',
    branchesLimit: '1–2 Branches',
    staffLimit: 'Up to 12 Staff',
    aiCreditsLabel: 'Standard monthly AI allowance (Coming Soon)',
    supportLevel: 'Priority Email Support',
    statusLabel: 'Popular Preview',
    highlighted: true,
    ctaLabel: 'Start 14-Day Trial Workspace',
    ctaTo: '/auth/register?previewPlan=grow',
    features: [
      'Everything in Starter',
      'Recipe Costing & Inventory Deduction',
      'Kitchen Display System (KDS)',
      'Customer CRM & Supplier Ledgers',
      'Expense & Profit Tracking',
    ],
  },
  {
    id: 'growth-plus',
    name: 'Growth+',
    targetAudience: 'For scaling multi-branch teams & central kitchens',
    monthlyPriceLabel: '৳999',
    monthlySubLabel: '/month (Proposed)',
    annualPriceLabel: '৳7,990',
    annualNote: 'Proposed annual billing option (pending activation)',
    branchesLimit: 'Up to 5 Branches',
    staffLimit: 'Up to 40 Staff',
    aiCreditsLabel: 'Expanded AI forecasting & summary allowance (Coming Soon)',
    supportLevel: 'Dedicated Onboarding & Priority Support',
    statusLabel: 'Commercial Preview',
    ctaLabel: 'Start 14-Day Trial Workspace',
    ctaTo: '/auth/register?previewPlan=growth-plus',
    features: [
      'Everything in Grow',
      'Multi-Branch Operations Controls',
      'Role-Based Access & Staff Attendance',
      'Historical Cost Snapshot Analytics',
      'AI Profit & Demand Insights (Roadmap)',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    targetAudience: 'For chains, franchises & multi-industry deployments',
    monthlyPriceLabel: 'Custom',
    monthlySubLabel: 'Tailored rollout',
    annualPriceLabel: 'Custom',
    annualNote: 'Contracted per branch count & module scope',
    branchesLimit: 'Unlimited Branches',
    staffLimit: 'Custom RBAC Governance',
    aiCreditsLabel: 'Dedicated AI & custom reporting SLA (Roadmap)',
    supportLevel: 'Dedicated Account Architect',
    statusLabel: 'Custom Inquiry',
    ctaLabel: 'Contact Sales',
    ctaTo: '/demo#book-demo',
    features: [
      'Custom Branch & Terminal Provisioning',
      'Cross-Industry Module Entitlements',
      'Central Super Admin Oversight',
      'Custom Workflow & Migration Support',
    ],
  },
];

export const COMMERCIAL_COMPARISON_ROWS: Array<{
  capability: string;
  values: Record<CommercialPreviewPlan['id'], string>;
}> = [
  {
    capability: 'Branches Included',
    values: { starter: '1 Branch', grow: '1–2 Branches', 'growth-plus': 'Up to 5 Branches', enterprise: 'Unlimited' },
  },
  {
    capability: 'Staff Accounts',
    values: { starter: 'Up to 3', grow: 'Up to 12', 'growth-plus': 'Up to 40', enterprise: 'Custom' },
  },
  {
    capability: 'Offline-First IndexedDB Queue',
    values: { starter: 'Included', grow: 'Included', 'growth-plus': 'Included', enterprise: 'Included' },
  },
  {
    capability: 'Kitchen Display & Table Floor Plan',
    values: { starter: 'Basic Counter', grow: 'Full KDS & Tables', 'growth-plus': 'Multi-Station KDS', enterprise: 'Custom Stations' },
  },
  {
    capability: 'Recipe Inventory & Cost Snapshots',
    values: { starter: 'Catalog Only', grow: 'Recipe Deduction & Costing', 'growth-plus': 'Full Cost & Variance', enterprise: 'Enterprise Ledgers' },
  },
  {
    capability: 'AI Intelligence Allowance (Coming Soon)',
    values: { starter: 'Preview', grow: 'Standard Credits', 'growth-plus': 'High Volume Credits', enterprise: 'Dedicated SLA' },
  },
  {
    capability: 'Customer Support',
    values: { starter: 'Help Center & Email', grow: 'Priority Email', 'growth-plus': 'Priority Onboarding', enterprise: 'Dedicated Architect' },
  },
];

export const BUSINESS_CHALLENGES = [
  {
    number: '01',
    title: 'Disconnection When Wi-Fi Drops',
    problem: 'Traditional browser POS tools freeze mid-rush whenever broadband or mobile data flickers.',
    resolution: 'IndexedDB caches catalogs locally and queues bills with UUID idempotency until Cloud Firestore confirms.',
  },
  {
    number: '02',
    title: 'Fragmented Tools & Spreadsheets',
    problem: 'Owners juggle separate apps for counter billing, kitchen tickets, supplier bills, and end-of-day profit.',
    resolution: 'Menu, KDS, recipes, expenses, CRM, and BDT minor-unit ledgers operate inside one unified system.',
  },
  {
    number: '03',
    title: 'Blind Spots in Ingredient Costs',
    problem: 'Changing ingredient prices quietly erode margins when dish costs are only guessed in spreadsheets.',
    resolution: 'Recipe costing computes deterministic historical order cost snapshots at the moment of sale.',
  },
  {
    number: '04',
    title: 'Multi-Branch & Role Ambiguity',
    problem: 'Sharing a single login across cashiers, kitchen cooks, and managers leads to costly errors and leaks.',
    resolution: 'Tenant-isolated RBAC separates Owner, Manager, Cashier, and Kitchen Staff permissions at database rule level.',
  },
];

export const CORE_BENEFITS = [
  {
    code: 'B-01',
    title: 'Offline-First Resilience',
    desc: 'Take dine-in, takeaway, and delivery bills seamlessly during internet outages with durable local persistence and automatic conflict-safe sync.',
  },
  {
    code: 'B-02',
    title: 'Deterministic Billing & Math',
    desc: 'Minor-unit BDT (paisa integer) calculations ensure zero floating-point drift across VAT, service charges, discounts, and split tenders.',
  },
  {
    code: 'B-03',
    title: 'Recipe-Level Inventory',
    desc: 'Link ingredient BOM units directly to menu items so every paid or kitchen-submitted order updates stock once without duplicate deductions.',
  },
  {
    code: 'B-04',
    title: 'Real-Time Kitchen Coordination',
    desc: 'Route tickets instantaneously from the counter to the Kitchen Display System with PENDING, PREPARING, READY, and SERVED tracking.',
  },
  {
    code: 'B-05',
    title: 'Role & Tenant Security',
    desc: 'Every business operates inside strict Cloud Firestore tenant boundaries verified through authenticated Firebase sessions and security rules.',
  },
  {
    code: 'B-06',
    title: 'Built for AI Readiness',
    desc: 'Verified historical recipe cost snapshots and clean order ledgers lay the trusted data foundation for upcoming AI Business Intelligence.',
  },
];

export const AI_CAPABILITY_MODULES = [
  {
    id: 'ask-business',
    layer: 'Layer 01 — AI Assistant',
    title: 'Ask Your Business',
    status: 'Coming Soon',
    summary: 'Natural-language answers grounded strictly in your verified sales ledger, ingredient movements, and expense records.',
    examplePrompt: 'Which menu items generated the highest gross margin this week while keeping ingredient costs steady?',
  },
  {
    id: 'daily-summary',
    layer: 'Layer 01 — AI Assistant',
    title: 'AI Daily Business Summary',
    status: 'Coming Soon',
    summary: 'End-of-shift executive digest summarizing net sales, payment mix variance, top dishes, and low-stock ingredients.',
    examplePrompt: 'Prepare tonight’s closing summary across Dine-In, Takeaway, Cash, and bKash settlements.',
  },
  {
    id: 'sales-insights',
    layer: 'Layer 02 — AI Intelligence',
    title: 'AI Sales Insights',
    status: 'Coming Soon',
    summary: 'Detect peak service windows, slow-moving categories, and channel mix shifts across days of the week.',
    examplePrompt: 'Compare Friday evening table turnover against weekday lunch rushes.',
  },
  {
    id: 'stock-prediction',
    layer: 'Layer 02 — AI Intelligence',
    title: 'AI Stock Prediction',
    status: 'Coming Soon',
    summary: 'Estimate days-of-cover remaining for key raw ingredients from recent recipe deduction velocity.',
    examplePrompt: 'Highlight perishable proteins likely to hit minimum threshold before weekend prep.',
  },
  {
    id: 'profit-intelligence',
    layer: 'Layer 02 — AI Intelligence',
    title: 'AI Profit Intelligence',
    status: 'Coming Soon',
    summary: 'Analyze historical cost snapshots alongside supplier cost changes to surface margin compression early.',
    examplePrompt: 'Flag dishes whose recipe cost ratio crossed 38% after this month’s supplier receipts.',
  },
  {
    id: 'customer-insights',
    layer: 'Layer 02 — AI Intelligence',
    title: 'AI Customer Insights',
    status: 'Coming Soon',
    summary: 'Segment repeat guests, average ticket values, and visit cadence without exporting spreadsheets.',
    examplePrompt: 'Identify VIP guests who haven’t visited in the past 30 days.',
  },
  {
    id: 'business-forecasting',
    layer: 'Layer 03 — AI Automation',
    title: 'AI Business Forecasting',
    status: 'Roadmap',
    summary: 'Multi-week demand projections helping operators plan kitchen staffing and supplier purchase orders.',
    examplePrompt: 'Project next week’s prep volume based on historical seasonal orders.',
  },
  {
    id: 'ai-recommendations',
    layer: 'Layer 03 — AI Automation',
    title: 'AI Recommendations',
    status: 'Roadmap',
    summary: 'Actionable draft suggestions for purchase reorders, combo pricing, and waste reduction for owner approval.',
    examplePrompt: 'Draft a restock purchase list for ingredients below 3 days of projected usage.',
  },
];

export interface IndustrySolutionItem {
  index: string;
  slug: string;
  name: string;
  status: 'Current Focus' | 'Expansion Roadmap' | 'Future Expansion';
  headline: string;
  description: string;
  capabilities: string[];
}

export const INDUSTRY_SOLUTIONS: IndustrySolutionItem[] = [
  {
    index: '01',
    slug: 'restaurant',
    name: 'Restaurant & Food Business',
    status: 'Current Focus',
    headline: 'Live, battle-tested POS for restaurants, cafes, cloud kitchens, and fast-casual brands.',
    description:
      'Complete operational workflow covering fast counter billing, interactive table floor plans, real-time Kitchen Display, recipe BOM deduction, supplier purchasing, and IndexedDB offline resilience.',
    capabilities: [
      'Dine-In, Takeaway & Delivery Modes',
      'Table Status & Guest Count Tracking',
      'Kitchen Display System (KDS)',
      'Recipe Costing & Auto Stock Deduction',
      'Cash, bKash, Nagad, Card & Bank Reconciliation',
      'Offline-First Queue with UUID Idempotency',
    ],
  },
  {
    index: '02',
    slug: 'retail-grocery',
    name: 'Retail & Grocery',
    status: 'Expansion Roadmap',
    headline: 'High-speed barcode lanes and perishable weight management built on the shared SaaS core.',
    description:
      'Planned expansion adapting the core POS, supplier ledger, and offline engine for general retail stores, mini-marts, and neighborhood supermarkets.',
    capabilities: [
      'Barcode Scanner Checkout',
      'Weighted Scale Product Support',
      'SKU Variation & Label Printing',
      'Multi-Counter Shift Reconciliation',
    ],
  },
  {
    index: '03',
    slug: 'pharmacy',
    name: 'Pharmacy',
    status: 'Expansion Roadmap',
    headline: 'Batch-tracked dispensing, expiry visibility, and supplier compliance workflows.',
    description:
      'Designed in our modular roadmap for pharmacies and healthcare outlets needing strict expiry monitoring, generic alternatives, and batch audit trails.',
    capabilities: [
      'Batch & Expiry Date Alerts',
      'Generic Substitute Lookup',
      'Supplier Return & Credit Notes',
      'Controlled Stock Audit Logs',
    ],
  },
  {
    index: '04',
    slug: 'wholesale',
    name: 'Wholesale & Distribution',
    status: 'Expansion Roadmap',
    headline: 'Bulk order billing, dealer pricing tiers, and warehouse movement control.',
    description:
      'Built for distributors and wholesale traders needing structured B2B invoicing, dealer price lists, and receivables tracking across warehouses.',
    capabilities: [
      'Tiered Dealer Pricing Lists',
      'Bulk Case & Unit Conversions',
      'Credit Sales & Receivables Aging',
      'Challan & Dispatch Summaries',
    ],
  },
  {
    index: '05',
    slug: 'service',
    name: 'Service Businesses',
    status: 'Future Expansion',
    headline: 'Scheduling, client invoicing, and team management for salons, clinics, and studios.',
    description:
      'Future module extending the Bugichugi Common SaaS Core into appointment calendars, service packages, technician commissions, and recurring billing.',
    capabilities: [
      'Appointment & Slot Scheduling',
      'Service Packages & Retainers',
      'Staff Commission Tracking',
      'Unified Client History CRM',
    ],
  },
];

export const FEATURE_CATEGORIES = [
  {
    code: 'A',
    title: 'POS & Billing',
    subtitle: 'Built for counter speed, BDT accuracy, and flexible order workflows.',
    items: [
      'Fast counter product grid with category filters & SKU lookup',
      'Dine-In table assignment, Takeaway, and Delivery workflows',
      'Item variations (size/portion) and modifier add-ons',
      'Item-level and bill-level discount controls',
      'Configurable VAT (bps) and Dine-In service charge rules',
      '80mm thermal-ready printable customer receipts & kitchen dockets',
    ],
  },
  {
    code: 'B',
    title: 'Inventory & Stock Control',
    subtitle: 'Deterministic recipe deductions and real ingredient visibility.',
    items: [
      'Central ingredient catalog with unit normalization (g/kg, ml/L, pcs)',
      'Recipe BOM mapping directly inside menu items',
      'Automatic stock deduction on order creation with duplicate prevention',
      'Low-stock threshold warnings across operational dashboards',
      'Supplier directory & Purchase Order receiving receipts',
      'Historical cost snapshot capture per sold item',
    ],
  },
  {
    code: 'C',
    title: 'Business & Operations Management',
    subtitle: 'Coordinate tables, kitchen prep, staff access, and daily expenses.',
    items: [
      'Visual Table Management (Available, Occupied, Bill Pending, Reserved)',
      'Live Kitchen Display System (Pending, Preparing, Ready, Served)',
      'Staff onboarding & Role-Based Access (Owner, Manager, Cashier, Kitchen)',
      'Expense ledger for ingredients, rent, utilities, salaries & marketing',
      'Multi-workspace switching for owners operating multiple outlets',
      'Comprehensive operational audit log trails',
    ],
  },
  {
    code: 'D',
    title: 'Customer & Payment Management',
    subtitle: 'Honest settlement tracking tailored to local Bangladesh commerce.',
    items: [
      'Customer CRM directory with New, Regular, and VIP segments',
      'Loyalty points tracking synced on verified order settlements',
      'Split and multi-method tender recording (Cash, bKash, Nagad, Card, Bank)',
      'Server-backed Payment Ledger entries with idempotency protection',
      'Manual counter reconciliation status tracking (no fake gateway claims)',
      'Due / Open Order settlement workflow from POS Counter',
    ],
  },
  {
    code: 'E',
    title: 'Offline-First Technology',
    subtitle: 'Your Business Doesn’t Stop When the Internet Does.',
    items: [
      'Local IndexedDB caching for menus, categories, tables, and settings',
      'Durable offline order queue surviving browser reloads and outages',
      'Client UUID idempotency keys preventing duplicate cloud orders',
      'Honest online/offline status indicators and pending sync queue screen',
      'Automatic replay and reconciliation once Cloud Firestore reconnects',
      'Clear server-validation guarantees for payments & multi-user updates',
    ],
  },
  {
    code: 'F',
    title: 'AI & Business Intelligence',
    subtitle: 'Financial data foundation active today; AI assistants on our roadmap.',
    items: [
      'Deterministic historical recipe cost foundation already active in POS',
      'Ask Your Business natural-language assistant (Coming Soon)',
      'AI Daily Business Summary & shift closing briefs (Coming Soon)',
      'AI Sales Insights & peak-hour pattern detection (Coming Soon)',
      'AI Stock Prediction & reorder velocity alerts (Coming Soon)',
      'AI Profit Intelligence & margin compression monitoring (Coming Soon)',
    ],
  },
];

export const FAQ_ITEMS = [
  {
    q: 'What is BUGICHUGI POS?',
    a: 'BUGICHUGI POS is an offline-first all-in-one business POS and management SaaS developed by BUGICHUGI DIGITAL (Bugichugi Studio). Today, Restaurant POS is our live operational product, engineered on a multi-industry SaaS core designed to expand across retail, grocery, pharmacy, wholesale, and service businesses.',
  },
  {
    q: 'Does it really work when my restaurant internet disconnects?',
    a: 'Yes. Menu items, categories, tables, tax settings, and customer snapshots are cached locally in IndexedDB. Cashiers can create orders, compute BDT totals, print receipts, and queue payments offline. Once connectivity returns, queued transactions synchronize to Cloud Firestore using UUID idempotency keys so orders are never duplicated. Features requiring multi-device synchronization or cloud settlement confirmation queue safely until back online.',
  },
  {
    q: 'Which business types are live today vs. on the roadmap?',
    a: 'Restaurant & Food Business (dine-in, takeaway, delivery, table management, Kitchen Display, recipe costing, and inventory) is fully live today. Retail & Grocery, Pharmacy, Wholesale & Distribution, and Service Businesses are planned expansion modules sharing our Common SaaS Core and are transparently marked as Expansion Roadmap or Future Expansion.',
  },
  {
    q: 'Are bKash, Nagad, and Card payments processed through live payment gateways?',
    a: 'Currently, Cash, bKash, Nagad, Card, and Bank Transfer are logged as manual counter payment records for accurate drawer and statement reconciliation. Automated third-party gateway webhooks are only enabled when merchant gateway credentials and approvals are configured.',
  },
  {
    q: 'Are the AI features (Ask Your Business, Profit Intelligence) active right now?',
    a: 'Right now, our deterministic historical recipe costing engine is live—capturing verified ingredient-level cost snapshots at the time of each sale so future AI metrics are grounded in real accounting data. The conversational AI assistant, automated daily summaries, and predictive AI forecasting modules are in development and labeled Coming Soon.',
  },
  {
    q: 'How is tenant data isolated and secured?',
    a: 'Authentication runs via verified Google Sign-In with Firebase Authentication. Every business record—menus, orders, inventory, staff, and expenses—is scoped to its tenantId and protected by Cloud Firestore Security Rules validating user roles (Super Admin, Owner, Manager, Cashier, Kitchen Staff).',
  },
  {
    q: 'Why do public pricing cards say Commercial Preview?',
    a: 'The Starter (Free ৳0), Grow (৳499/mo), Growth+ (৳999/mo), and Enterprise tiers reflect our proposed 2026 commercial pricing structure (including proposed annual rates of ৳3,990/yr and ৳7,990/yr). Because live self-serve payment checkout is not enabled yet, public pricing is clearly marked as Commercial Preview while new signups start inside a 14-day trial workspace.',
  },
  {
    q: 'How does recipe inventory deduction prevent mistakes?',
    a: 'Menu items link directly to ingredient units (with validated g/kg and ml/L conversions). Orders deduct stock through atomic Firestore transactions guarded by stockDeducted flags and clientUuid idempotency—preventing double deductions even if an offline queue retries.',
  },
  {
    q: 'Can staff use separate accounts with limited permissions?',
    a: 'Yes. Owners can invite Managers, Cashiers, and Kitchen Staff by email inside Staff Management. Cashiers access counter billing and tables, Kitchen Staff focus on the Kitchen Display, and sensitive financial or payment configuration routes enforce strict role checks.',
  },
  {
    q: 'Does BUGICHUGI POS support Bangladeshi Taka (BDT ৳) and local VAT rules?',
    a: 'Yes. All currency math is stored and calculated in integer minor units (paisa) formatted in BDT (৳), with configurable VAT and service charge rates measured in basis points so totals never suffer from rounding drift.',
  },
  {
    q: 'What hardware do I need to run BUGICHUGI POS?',
    a: 'Because BUGICHUGI POS is a browser-based web application with IndexedDB persistence, it runs on modern desktops, laptops, POS touch terminals, and tablets using Chrome or Chromium-based browsers, alongside standard 80mm thermal receipt printers via browser print.',
  },
  {
    q: 'How can I book a guided walkthrough or ask about multi-branch rollouts?',
    a: 'Visit the Product Demo page to inspect interactive modules and open the read-only Sample Walkthrough, or submit the Book a Demo / Contact Support form—all inquiries persist directly for review by Bugichugi Digital support (hello.bugichugistudio@gmail.com).',
  },
];
