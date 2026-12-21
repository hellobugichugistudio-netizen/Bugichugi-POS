import type { BusinessTemplateId } from './businessTemplates';

export type BusinessModel = 'PRODUCT' | 'SERVICE' | 'HYBRID';
export type CatalogItemKind = 'PRODUCT' | 'SERVICE';
export type CustomFieldType = 'TEXT' | 'NUMBER' | 'BOOLEAN' | 'DATE' | 'SELECT';

export interface BusinessProfile {
  id: string;
  tenantId: string;
  ownerUid: string;
  memberUids: string[];
  name: string;
  categoryId: string | null;
  customCategoryName: string;
  /** Optional for legacy profiles created before business templates existed. */
  templateId?: BusinessTemplateId;
  businessModel: BusinessModel;
  currency: string;
  timezone: string;
  vatRateBps: number;
  serviceChargeBps: number;
  enabledModules: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BusinessCategory {
  id: string;
  tenantId: string;
  ownerUid: string;
  memberUids: string[];
  name: string;
  description: string;
  isCustom: boolean;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UniversalCatalogCategory {
  id: string;
  tenantId: string;
  ownerUid: string;
  memberUids: string[];
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UniversalCatalogItem {
  id: string;
  tenantId: string;
  ownerUid: string;
  memberUids: string[];
  kind: CatalogItemKind;
  categoryId: string | null;
  name: string;
  description: string;
  sku: string;
  unit: string;
  sellingPriceMinor: number;
  costPriceMinor: number | null;
  trackStock: boolean;
  currentStock: number | null;
  lowStockThreshold?: number | null;
  customAttributes: Record<string, string | number | boolean | null>;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomFieldDefinition {
  id: string;
  tenantId: string;
  ownerUid: string;
  memberUids: string[];
  entity: 'BUSINESS' | 'CATALOG_ITEM' | 'CUSTOMER' | 'SUPPLIER';
  label: string;
  fieldType: CustomFieldType;
  required: boolean;
  options: string[];
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LegacyRestaurantProduct {
  id: string;
  tenantId: string;
  categoryId: string;
  name: string;
  description: string;
  sku: string;
  regularPriceMinor: number;
  sellingPriceMinor: number;
  costPriceMinor: number;
  isAvailable: boolean;
  isArchived: boolean;
}

export interface DomainValidationResult {
  valid: boolean;
  errors: string[];
}

const MAX_NAME = 140;
const MAX_DESCRIPTION = 600;

export function validateBusinessProfile(value: BusinessProfile): DomainValidationResult {
  const errors: string[] = [];
  if (value.id !== 'primary' || !value.tenantId || !value.ownerUid) errors.push('Business profile identity must use the primary document and include tenant and owner IDs.');
  if (!value.name?.trim() || value.name.trim().length > MAX_NAME) errors.push('Business name must be between 1 and 140 characters.');
  if (!['PRODUCT', 'SERVICE', 'HYBRID'].includes(value.businessModel)) errors.push('Choose a valid business model.');
  if (!/^[A-Z]{3}$/.test(value.currency) || !isSupportedCurrency(value.currency)) errors.push('Currency must be a supported three-letter ISO 4217 code.');
  if (!value.timezone?.trim() || value.timezone.length > 80) errors.push('A valid timezone is required.');
  if (!Number.isInteger(value.vatRateBps) || value.vatRateBps < 0 || value.vatRateBps > 30000) errors.push('VAT must be between 0 and 30000 basis points.');
  if (!Number.isInteger(value.serviceChargeBps) || value.serviceChargeBps < 0 || value.serviceChargeBps > 30000) errors.push('Service charge must be between 0 and 30000 basis points.');
  if (!Array.isArray(value.memberUids) || !value.memberUids.includes(value.ownerUid)) errors.push('The owner must be included in business membership.');
  if (!Array.isArray(value.enabledModules) || value.enabledModules.length > 40) errors.push('Business modules are invalid.');
  return { valid: errors.length === 0, errors };
}

export function validateCatalogItem(value: UniversalCatalogItem): DomainValidationResult {
  const errors: string[] = [];
  if (!value.id || !value.tenantId || !value.ownerUid) errors.push('Catalog item identity is required.');
  if (!['PRODUCT', 'SERVICE'].includes(value.kind)) errors.push('Catalog item must be a product or service.');
  if (!value.name?.trim() || value.name.trim().length > MAX_NAME) errors.push('Item name must be between 1 and 140 characters.');
  if ((value.description ?? '').length > MAX_DESCRIPTION) errors.push('Description is too long.');
  if (!Number.isSafeInteger(value.sellingPriceMinor) || value.sellingPriceMinor < 0) errors.push('Selling price must be a non-negative integer in minor currency units.');
  if (value.costPriceMinor !== null && (!Number.isSafeInteger(value.costPriceMinor) || value.costPriceMinor < 0)) errors.push('Cost price must be null or a non-negative integer in minor currency units.');
  if (value.kind === 'SERVICE' && value.trackStock) errors.push('Services cannot be stock-tracked.');
  if (value.kind === 'SERVICE' && value.currentStock !== null) errors.push('Services cannot have a stock balance.');
  if (value.kind === 'PRODUCT' && value.trackStock && (value.currentStock === null || !Number.isFinite(value.currentStock) || value.currentStock < 0)) errors.push('Stock-tracked products need a non-negative stock balance.');
  if (value.kind === 'PRODUCT' && value.trackStock && value.lowStockThreshold !== undefined && value.lowStockThreshold !== null && (!Number.isFinite(value.lowStockThreshold) || value.lowStockThreshold < 0)) errors.push('Low-stock threshold must be a non-negative number.');
  if (!Array.isArray(value.memberUids) || !value.memberUids.includes(value.ownerUid)) errors.push('The owner must be included in item membership.');
  return { valid: errors.length === 0, errors };
}

/** Compatibility adapter: legacy restaurant menu items remain readable as generic products. */
export function adaptLegacyRestaurantProduct(product: LegacyRestaurantProduct, ownerUid: string): UniversalCatalogItem {
  return {
    id: product.id,
    tenantId: product.tenantId,
    ownerUid,
    memberUids: [ownerUid],
    kind: 'PRODUCT',
    categoryId: product.categoryId || null,
    name: product.name,
    description: product.description ?? '',
    sku: product.sku ?? '',
    unit: 'piece',
    sellingPriceMinor: product.sellingPriceMinor,
    costPriceMinor: Number.isSafeInteger(product.costPriceMinor) ? product.costPriceMinor : null,
    trackStock: false,
    currentStock: null,
    customAttributes: {
      legacyRegularPriceMinor: product.regularPriceMinor,
      legacyIsAvailable: product.isAvailable,
      legacyIsArchived: product.isArchived,
      source: 'RESTAURANT_MENU_PRODUCT',
    },
    isActive: product.isAvailable && !product.isArchived,
  };
}


/** Returns the ISO currency's minor-unit precision (for example JPY=0, BDT=2, BHD=3). */
export function getCurrencyFractionDigits(currency: string): number {
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Enter a three-letter ISO 4217 currency code.');
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    throw new Error('This browser does not support the selected currency code.');
  }
}

export function isSupportedCurrency(currency: string): boolean {
  try { getCurrencyFractionDigits(currency); return true; } catch { return false; }
}

export function toMinorCurrencyUnits(amount: number, currency: string): number {
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Amount must be a non-negative number.');
  const minor = Math.round(amount * (10 ** getCurrencyFractionDigits(currency)));
  if (!Number.isSafeInteger(minor)) throw new Error('Amount is too large to store safely.');
  return minor;
}

export function formatMinorCurrency(amountMinor: number, currency: string, locale?: string): string {
  if (!Number.isSafeInteger(amountMinor)) throw new Error('Minor-unit amount must be a safe integer.');
  const amount = amountMinor / (10 ** getCurrencyFractionDigits(currency));
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
}
