/**
 * Business templates are configuration presets over a shared domain.
 * Readiness is explicit: planned capabilities are never activated by a template.
 */
export type BusinessTemplateId =
  | 'GENERAL'
  | 'RETAIL'
  | 'GROCERY'
  | 'FASHION'
  | 'ELECTRONICS'
  | 'WHOLESALE'
  | 'RESTAURANT'
  | 'SERVICE'
  | 'ECOMMERCE'
  | 'DISTRIBUTION';

export type BusinessCapabilityId =
  | 'business_profile'
  | 'product_service_catalog'
  | 'customers'
  | 'suppliers'
  | 'basic_billing'
  | 'staff_access'
  | 'basic_reporting'
  | 'stock_ledger'
  | 'purchase_orders'
  | 'sales_orders'
  | 'barcode'
  | 'product_variants'
  | 'serial_tracking'
  | 'warranty'
  | 'batch_expiry'
  | 'table_service'
  | 'kitchen_display'
  | 'recipe_costing'
  | 'service_booking'
  | 'job_cards'
  | 'delivery_fulfillment'
  | 'multi_warehouse'
  | 'online_store_sync';

export type CapabilityReadiness = 'available' | 'planned';

export interface CapabilityDefinition {
  id: BusinessCapabilityId;
  label: string;
  readiness: CapabilityReadiness;
  requires: BusinessCapabilityId[];
}

export interface BusinessTemplateDefinition {
  id: BusinessTemplateId;
  label: string;
  description: string;
  businessModel: 'PRODUCT' | 'SERVICE' | 'HYBRID';
  recommendedCapabilities: BusinessCapabilityId[];
}

export interface ResolvedBusinessTemplate {
  template: BusinessTemplateDefinition;
  enabledCapabilities: BusinessCapabilityId[];
  unavailableCapabilities: BusinessCapabilityId[];
  legacyEnabledModules: string[];
}

const capability = (
  id: BusinessCapabilityId,
  label: string,
  readiness: CapabilityReadiness,
  requires: BusinessCapabilityId[] = [],
): CapabilityDefinition => ({ id, label, readiness, requires });

export const BUSINESS_CAPABILITIES: Record<BusinessCapabilityId, CapabilityDefinition> = {
  business_profile: capability('business_profile', 'Business profile', 'available'),
  product_service_catalog: capability('product_service_catalog', 'Product and service catalog', 'available'),
  customers: capability('customers', 'Customer records', 'available'),
  suppliers: capability('suppliers', 'Supplier records', 'planned'),
  basic_billing: capability('basic_billing', 'Basic billing', 'planned', ['product_service_catalog']),
  staff_access: capability('staff_access', 'Staff access', 'available'),
  basic_reporting: capability('basic_reporting', 'Basic reporting', 'planned'),
  stock_ledger: capability('stock_ledger', 'Inventory movement ledger', 'planned', ['product_service_catalog']),
  purchase_orders: capability('purchase_orders', 'Purchase orders', 'planned', ['suppliers', 'stock_ledger']),
  sales_orders: capability('sales_orders', 'Sales orders', 'planned', ['product_service_catalog', 'customers']),
  barcode: capability('barcode', 'Barcode scanning', 'planned', ['product_service_catalog']),
  product_variants: capability('product_variants', 'Product variants', 'planned', ['product_service_catalog']),
  serial_tracking: capability('serial_tracking', 'Serial or IMEI tracking', 'planned', ['stock_ledger']),
  warranty: capability('warranty', 'Warranty management', 'planned', ['serial_tracking']),
  batch_expiry: capability('batch_expiry', 'Batch and expiry tracking', 'planned', ['stock_ledger']),
  table_service: capability('table_service', 'Table service', 'planned', ['sales_orders']),
  kitchen_display: capability('kitchen_display', 'Kitchen display', 'planned', ['table_service']),
  recipe_costing: capability('recipe_costing', 'Recipe costing', 'planned', ['stock_ledger']),
  service_booking: capability('service_booking', 'Service booking', 'planned', ['customers']),
  job_cards: capability('job_cards', 'Job cards and work orders', 'planned', ['service_booking']),
  delivery_fulfillment: capability('delivery_fulfillment', 'Delivery and fulfillment', 'planned', ['sales_orders']),
  multi_warehouse: capability('multi_warehouse', 'Multi-warehouse operations', 'planned', ['stock_ledger']),
  online_store_sync: capability('online_store_sync', 'Online store synchronization', 'planned', ['product_service_catalog', 'stock_ledger']),
};

const shared = [
  'business_profile',
  'product_service_catalog',
  'customers',
  'staff_access',
] as const satisfies readonly BusinessCapabilityId[];

export const BUSINESS_TEMPLATES: Record<BusinessTemplateId, BusinessTemplateDefinition> = {
  GENERAL: {
    id: 'GENERAL',
    label: 'General Business',
    description: 'A flexible starting point for businesses that do not fit a predefined template.',
    businessModel: 'HYBRID',
    recommendedCapabilities: [...shared],
  },
  RETAIL: {
    id: 'RETAIL',
    label: 'Retail Store',
    description: 'Product sales with optional barcode, variants, and stock control.',
    businessModel: 'PRODUCT',
    recommendedCapabilities: [...shared, 'basic_billing', 'stock_ledger', 'barcode', 'sales_orders'],
  },
  GROCERY: {
    id: 'GROCERY',
    label: 'Grocery and Convenience',
    description: 'Fast-moving product catalog with optional batch and expiry controls.',
    businessModel: 'PRODUCT',
    recommendedCapabilities: [...shared, 'basic_billing', 'stock_ledger', 'barcode', 'batch_expiry'],
  },
  FASHION: {
    id: 'FASHION',
    label: 'Fashion and Apparel',
    description: 'Apparel catalog with size and color variants as a planned capability.',
    businessModel: 'PRODUCT',
    recommendedCapabilities: [...shared, 'basic_billing', 'stock_ledger', 'product_variants', 'sales_orders'],
  },
  ELECTRONICS: {
    id: 'ELECTRONICS',
    label: 'Electronics',
    description: 'Product sales with serial number and warranty workflows planned.',
    businessModel: 'PRODUCT',
    recommendedCapabilities: [...shared, 'basic_billing', 'stock_ledger', 'serial_tracking', 'warranty'],
  },
  WHOLESALE: {
    id: 'WHOLESALE',
    label: 'Wholesale and Trading',
    description: 'Bulk and trade sales with purchasing and stock workflows planned.',
    businessModel: 'PRODUCT',
    recommendedCapabilities: [...shared, 'basic_billing', 'stock_ledger', 'purchase_orders', 'sales_orders', 'multi_warehouse'],
  },
  RESTAURANT: {
    id: 'RESTAURANT',
    label: 'Restaurant and Cafe',
    description: 'A specialized hospitality preset; table, kitchen, and recipe workflows remain separately gated.',
    businessModel: 'HYBRID',
    recommendedCapabilities: [...shared, 'basic_billing', 'stock_ledger', 'table_service', 'kitchen_display', 'recipe_costing'],
  },
  SERVICE: {
    id: 'SERVICE',
    label: 'Service Business',
    description: 'Service-first operations with booking and job management planned.',
    businessModel: 'SERVICE',
    recommendedCapabilities: [...shared, 'basic_billing', 'service_booking', 'job_cards', 'sales_orders'],
  },
  ECOMMERCE: {
    id: 'ECOMMERCE',
    label: 'E-commerce',
    description: 'Catalog and order management with online synchronization and fulfillment planned.',
    businessModel: 'PRODUCT',
    recommendedCapabilities: [...shared, 'stock_ledger', 'sales_orders', 'delivery_fulfillment', 'online_store_sync'],
  },
  DISTRIBUTION: {
    id: 'DISTRIBUTION',
    label: 'Distribution',
    description: 'Supplier, purchasing, stock, and multi-warehouse workflows planned.',
    businessModel: 'PRODUCT',
    recommendedCapabilities: [...shared, 'stock_ledger', 'purchase_orders', 'sales_orders', 'multi_warehouse'],
  },
};

function collectDependencies(
  id: BusinessCapabilityId,
  collected: Set<BusinessCapabilityId>,
): void {
  if (collected.has(id)) return;
  collected.add(id);
  for (const dependency of BUSINESS_CAPABILITIES[id].requires) {
    collectDependencies(dependency, collected);
  }
}

/**
 * Resolves a preset without activating unfinished features.
 * Existing enabledModules are retained verbatim for backwards compatibility.
 */
export function resolveBusinessTemplate(
  templateId: BusinessTemplateId,
  legacyEnabledModules: string[] = [],
  explicitlyRequested: BusinessCapabilityId[] = [],
): ResolvedBusinessTemplate {
  const template = BUSINESS_TEMPLATES[templateId];
  if (!template) throw new Error('Choose a supported business template.');

  const requested = new Set<BusinessCapabilityId>([
    ...template.recommendedCapabilities,
    ...explicitlyRequested,
  ]);
  const withDependencies = new Set<BusinessCapabilityId>();
  for (const id of requested) collectDependencies(id, withDependencies);

  const enabledCapabilities: BusinessCapabilityId[] = [];
  const unavailableCapabilities: BusinessCapabilityId[] = [];
  for (const id of withDependencies) {
    if (BUSINESS_CAPABILITIES[id].readiness === 'available') enabledCapabilities.push(id);
    else unavailableCapabilities.push(id);
  }

  return {
    template,
    enabledCapabilities,
    unavailableCapabilities,
    legacyEnabledModules: [...new Set(legacyEnabledModules)],
  };
}
