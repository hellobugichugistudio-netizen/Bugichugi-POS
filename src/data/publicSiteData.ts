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
    ctaLabel: 'Discuss Starter Plan',
    ctaTo: '/demo#book-demo',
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
    ctaLabel: 'Discuss Grow Plan',
    ctaTo: '/demo#book-demo',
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
    ctaLabel: 'Discuss Growth+ Plan',
    ctaTo: '/demo#book-demo',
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
    targetAudience: 'For restaurant groups, franchises & complex multi-branch operations',
    monthlyPriceLabel: 'Custom',
    monthlySubLabel: 'Tailored rollout',
    annualPriceLabel: 'Custom',
    annualNote: 'Contracted per branch count & module scope',
    branchesLimit: 'Unlimited Branches',
    staffLimit: 'Custom RBAC Governance',
    aiCreditsLabel: 'Dedicated AI & custom reporting SLA (Roadmap)',
    supportLevel: 'Dedicated Account Architect',
    statusLabel: 'Custom Inquiry',
    ctaLabel: 'Discuss Enterprise Plan',
    ctaTo: '/demo#book-demo',
    features: [
      'Custom Branch & Terminal Provisioning',
      'Custom rollout planning for currently available modules',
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
    capability: 'AI Features (Not Yet Available)',
    values: { starter: 'Coming Soon', grow: 'Coming Soon', 'growth-plus': 'Coming Soon', enterprise: 'Roadmap' },
  },
  {
    capability: 'Customer Support',
    values: { starter: 'Help Center & Email', grow: 'Priority Email', 'growth-plus': 'Priority Onboarding', enterprise: 'Dedicated Architect' },
  },
];

export const BUSINESS_CHALLENGES = [
  { number: '01', title: 'Scattered Business Tools', problem: 'Sales, products, services and records can become difficult to manage across disconnected systems.', resolution: 'Bring supported day-to-day workflows into one business workspace.' },
  { number: '02', title: 'Limited Operational Visibility', problem: 'Owners need a clearer view of business activity to make confident decisions.', resolution: 'Build a more organized record of the activity your workspace supports.' },
  { number: '03', title: 'Rising Software Costs', problem: 'Businesses should not need to commit to expensive packages before understanding what they need.', resolution: 'Start free and consider an upgrade only when additional capabilities are required.' },
  { number: '04', title: 'Connectivity Interruptions', problem: 'Network interruptions can disrupt workflows that depend on constant connectivity.', resolution: 'Selected POS workflows are designed with offline-first support and clear sync boundaries.' },
];

export const CORE_BENEFITS = [
  { code: 'B-01', title: 'POS & Sales Workflows', desc: 'Manage supported counter sales and billing workflows from a single workspace.' },
  { code: 'B-02', title: 'Flexible Product & Service Catalog', desc: 'Set up business profiles, categories and product or service catalog items using the available setup tools.' },
  { code: 'B-03', title: 'Business Records & Visibility', desc: 'Keep supported operational records organized to make everyday activity easier to review.' },
  { code: 'B-04', title: 'Selected Offline-First Workflows', desc: 'Some POS data and actions can remain available locally during connectivity interruptions; cloud-dependent actions still require a connection.' },
  { code: 'B-05', title: 'Business-Level Access Controls', desc: 'Authenticated workspace access and tenant-scoped data rules help protect business information.' },
  { code: 'B-06', title: 'AI-Powered Direction', desc: 'AI assistance and business intelligence are part of the product direction; these capabilities are not yet available as live features.' },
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
    headline: 'Restaurant POS workflows for restaurants, cafes, cloud kitchens, and fast-casual brands.',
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
    availability: 'Available in supported restaurant POS workflows',
    subtitle: 'Counter billing and order workflows for supported restaurant setups.',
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
    availability: 'Available for supported restaurant workflows',
    subtitle: 'Recipe-linked inventory and stock visibility for supported restaurant setups.',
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
    availability: 'Availability varies by workflow',
    subtitle: 'Coordinate supported table, kitchen, staff access and operational workflows.',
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
    availability: 'Manual payment recording; gateway automation unavailable',
    subtitle: 'Customer records and manual tender tracking for supported workflows.',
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
    availability: 'Selected offline workflows only',
    subtitle: 'Local persistence and queue support with explicit cloud-sync boundaries.',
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
    availability: 'Coming Soon / Planned',
    subtitle: 'AI assistants and intelligence features are not live yet.',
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
  { q: 'What is BUGICHUGI POS?', a: 'BUGICHUGI POS is a business POS and management platform developed by BUGICHUGI DIGITAL. It brings supported business workflows into one workspace, with additional capabilities being developed progressively.' },
  { q: 'Can I start using BUGICHUGI POS for free?', a: 'Yes. The product follows a free-to-start approach. Start with the currently available workspace capabilities; any paid package, price or usage limit will be communicated clearly before it applies.' },
  { q: 'Does BUGICHUGI POS work without an internet connection?', a: 'Selected POS data and workflows have offline-first support. Cloud-dependent actions, cross-device updates and payment verification still require connectivity. Check sync status before assuming an offline action is complete across devices.' },
  { q: 'Which business types are supported?', a: 'The platform is being developed for flexible business use, but not every industry workflow is fully integrated or available today. Restaurant-oriented POS workflows exist; other business types and specialized workflows may require further development. Contact us to confirm your specific requirements.' },
  { q: 'Are AI features available right now?', a: 'AI is a key part of the product direction, but conversational assistance, automated business summaries and predictive recommendations are not yet available as live features. They will be clearly identified as they become available.' },
  { q: 'Are bKash, Nagad, and card payments processed automatically?', a: 'Do not assume that a payment provider is connected. Payment records may be entered manually in supported workflows; automated provider verification and gateway processing are not advertised as available.' },
  { q: 'How does pricing work?', a: 'BUGICHUGI POS is free to get started. Public paid plan prices and entitlements have not been finalized, so no unapproved monthly or annual prices are displayed. Any future upgrade terms will be shown before activation.' },
  { q: 'Can I use product and service catalogs?', a: 'Business setup and catalog foundations are available, including product and service-oriented catalog configuration. These foundations are still being integrated with all operational POS and invoicing workflows.' },
];