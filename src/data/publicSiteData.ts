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
  { number: '01', title: 'Scattered Business Information', problem: 'Business details, products, services, and team information often live in separate tools and spreadsheets.', resolution: 'Bring your business profile, product and service catalog, and team access into one organized workspace.' },
  { number: '02', title: 'Manual Catalog Management', problem: 'Updating item names, categories, prices, and details across disconnected records takes time.', resolution: 'Maintain a structured catalog for products, services, or a combination of both.' },
  { number: '03', title: 'Limited Team Visibility', problem: 'Shared logins make it difficult to manage responsibilities and control access as a business grows.', resolution: 'Invite team members to a shared workspace with role-based access.' },
  { number: '04', title: 'Interrupted Operations', problem: 'Connectivity issues can disrupt supported point-of-sale workflows and delay synchronization.', resolution: 'Supported POS workflows can queue eligible activity locally and synchronize when connectivity returns.' },
];

export const CORE_BENEFITS = [
  { code: 'B-01', title: 'Flexible Business Setup', desc: 'Create a workspace with your own business name and category, then choose whether you manage products, services, or both.' },
  { code: 'B-02', title: 'Universal Product & Service Catalog', desc: 'Organize items with categories, prices, optional costs, units, stock details, and business-specific custom fields.' },
  { code: 'B-03', title: 'Team & Access Management', desc: 'Invite team members and assign workspace roles instead of sharing one login.' },
  { code: 'B-04', title: 'Customer & Supplier Records', desc: 'Keep key business relationships and operational records organized in your workspace.' },
  { code: 'B-05', title: 'Supported Offline POS Workflows', desc: 'Eligible POS counter activity can be queued locally during connectivity interruptions and synchronized when the connection returns.' },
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
  status: 'Business Fit';
  headline: string;
  description: string;
  capabilities: string[];
}

export const INDUSTRY_SOLUTIONS: IndustrySolutionItem[] = [
  { index: '01', slug: 'product-businesses', name: 'Product-Based Businesses', status: 'Business Fit', headline: 'Organize physical or digital products in a structured catalog.', description: 'Create categories, maintain item details and prices, and optionally record cost and stock information. Specialized checkout and inventory workflows depend on module availability.', capabilities: ['Product catalog', 'Categories & pricing', 'Optional cost details', 'Optional stock fields'] },
  { index: '02', slug: 'service-businesses', name: 'Service Businesses', status: 'Business Fit', headline: 'Set up services, units, prices, and custom business details.', description: 'Build a service catalog for studios, agencies, consultants, repair teams, and other service providers. Appointment scheduling and service-specific billing are not represented as active features.', capabilities: ['Service catalog', 'Custom service fields', 'Pricing & units', 'Team access'] },
  { index: '03', slug: 'retail-trading', name: 'Retail & Trading', status: 'Business Fit', headline: 'Keep products, categories, suppliers, and customer records organized.', description: 'Use the flexible business profile and catalog foundation for shops and trading businesses. Industry-specific POS, barcode, and advanced stock workflows require separate availability confirmation.', capabilities: ['Custom business category', 'Product catalog', 'Supplier records', 'Customer records'] },
  { index: '04', slug: 'hybrid-businesses', name: 'Hybrid Businesses', status: 'Business Fit', headline: 'Manage products and services together in one workspace.', description: 'Choose a hybrid business model when your operation sells goods and services, then maintain both kinds of catalog entries.', capabilities: ['Products & services', 'Shared workspace', 'Custom categories', 'Role-based access'] },
  { index: '05', slug: 'growing-teams', name: 'Growing Teams', status: 'Business Fit', headline: 'Give your team a shared place to work with role-based access.', description: 'Invite team members to the workspace and assign access according to their responsibilities. Additional workflows can be enabled as the platform expands.', capabilities: ['Staff invitations', 'Workspace roles', 'Shared business records', 'Operational visibility'] },
];

export const FEATURE_CATEGORIES = [
  { code: 'A', title: 'Business Profile & Setup', subtitle: 'Start with a workspace that reflects your business.', items: ['Business name and custom business category', 'Product, service, or hybrid business model', 'Configurable currency and tax defaults', 'Business profile and workspace settings'] },
  { code: 'B', title: 'Products & Services Catalog', subtitle: 'Organize the items your business offers.', items: ['Create product and service entries', 'Organize items with custom categories', 'Record selling price, optional cost, and unit', 'Optional stock tracking for product items', 'Add business-specific custom fields'] },
  { code: 'C', title: 'Team & Workspace Access', subtitle: 'Bring your people into one shared workspace.', items: ['Invite staff using their email address', 'Google Sign-In for invited team members', 'Role-based workspace permissions', 'Manage active staff and pending invitations'] },
  { code: 'D', title: 'Customer & Supplier Records', subtitle: 'Keep important business relationships organized.', items: ['Customer records and CRM workspace', 'Supplier directory and purchasing records', 'Operational notes and business records', 'Workspace-scoped access to business information'] },
  { code: 'E', title: 'POS & Operational Workflows', subtitle: 'Use the operational modules available to your workspace.', items: ['POS counter and order management where enabled', 'Supported offline order queue and synchronization', 'Inventory and stock tools for configured workflows', 'Manual payment recording and reconciliation', 'Industry-specific tools may require separate onboarding'] },
];

export const FAQ_ITEMS = [
  { q: 'What is BUGICHUGI POS?', a: 'BUGICHUGI POS is a business management platform by BUGICHUGI DIGITAL. It provides a flexible business profile, product and service catalog, team access, and operational tools. Some specialized POS workflows are industry-specific and may not be enabled for every business.' },
  { q: 'Can I use it for a business outside the restaurant industry?', a: 'Yes. You can create a custom business category and choose a product, service, or hybrid business model. The universal profile and catalog support different business types. Specialized billing, inventory, or industry workflows are enabled separately and are not all available for every business yet.' },
  { q: 'Can I manage both products and services?', a: 'Yes. During initial setup, choose Products, Services, or Both. You can create catalog entries with categories, prices, optional costs, units, and custom fields. The universal catalog is currently managed separately from the legacy POS counter and invoice workflows.' },
  { q: 'Does BUGICHUGI POS work without an internet connection?', a: 'Eligible POS counter workflows can use locally cached data and queue supported activity in the browser while offline. Some features, including cloud confirmation and multi-user updates, require a connection. Offline availability should not be assumed for every workspace module.' },
  { q: 'Are bKash, Nagad, and card payments processed automatically?', a: 'No. Cash, bKash, Nagad, card, and bank transfer entries are currently recorded as manual payment and reconciliation records. Automated third-party payment gateway processing is not currently enabled.' },
  { q: 'How is workspace data access controlled?', a: 'Users sign in with verified Google Sign-In. Server-side authorization checks workspace membership and role permissions, and business records are scoped to the relevant workspace. We do not describe Cloudflare D1 as having database-native security rules.' },
  { q: 'What does the free trial include?', a: 'New signups currently start with a 14-day trial workspace. Paid subscription plans, final pricing, and online self-serve billing have not been activated. We will publish confirmed plan details when they are ready.' },
  { q: 'Can staff members sign in using their own accounts?', a: 'Yes. Owners and authorized managers can create staff invitations. Invitees must sign in with the same verified Google email address that received the invitation. Automatic invitation email delivery is not currently enabled, so the invitee may need to be notified separately.' },
  { q: 'Can I change my business currency or business model later?', a: 'Currency and business model are locked after the initial business profile is saved to protect historical amounts and catalog consistency. Please confirm these settings before completing setup.' },
  { q: 'What devices can I use?', a: 'BUGICHUGI POS is a browser-based web application designed for modern desktop and tablet browsers. Supported hardware and printer behavior can vary by browser and device.' },
  { q: 'How can I request a walkthrough or ask for support?', a: 'Visit the Product Demo page to inspect the available interactive preview, or submit the support form to contact BUGICHUGI DIGITAL.' },
];
;
];
