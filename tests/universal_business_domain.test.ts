import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptLegacyRestaurantProduct,
  formatMinorCurrency,
  getCurrencyFractionDigits,
  isSupportedCurrency,
  toMinorCurrencyUnits,
  validateBusinessProfile,
  validateCatalogItem,
  type BusinessProfile,
  type UniversalCatalogItem,
} from '../src/types/universalBusiness';

const profile: BusinessProfile = {
  id: 'primary',
  tenantId: 'tenant-a',
  ownerUid: 'owner-a',
  memberUids: ['owner-a'],
  name: 'Studio Services',
  categoryId: null,
  customCategoryName: 'Creative Services',
  businessModel: 'SERVICE',
  currency: 'BDT',
  timezone: 'Asia/Dhaka',
  vatRateBps: 0,
  serviceChargeBps: 0,
  enabledModules: ['billing', 'customers'],
};

const item: UniversalCatalogItem = {
  id: 'service-1',
  tenantId: 'tenant-a',
  ownerUid: 'owner-a',
  memberUids: ['owner-a'],
  kind: 'SERVICE',
  categoryId: null,
  name: 'Website Design',
  description: '',
  sku: '',
  unit: 'project',
  sellingPriceMinor: 250000,
  costPriceMinor: null,
  trackStock: false,
  currentStock: null,
  customAttributes: {},
  isActive: true,
};

test('accepts a custom service business without a predefined category', () => {
  assert.equal(validateBusinessProfile(profile).valid, true);
});

test('accepts supported international ISO currencies and rejects invalid codes', () => {
  assert.equal(validateBusinessProfile({ ...profile, currency: 'EUR' }).valid, true);
  assert.equal(validateBusinessProfile({ ...profile, currency: 'JPY' }).valid, true);
  assert.equal(validateBusinessProfile({ ...profile, currency: 'BHD' }).valid, true);
  assert.equal(validateBusinessProfile({ ...profile, currency: 'EURO' }).valid, false);
  assert.equal(isSupportedCurrency('EUR'), true);
  assert.equal(isSupportedCurrency('bad'), false);
});

test('requires owner membership in the business profile', () => {
  const result = validateBusinessProfile({ ...profile, memberUids: [] });
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 1);
});

test('stores and formats currency using ISO minor-unit precision', () => {
  assert.equal(getCurrencyFractionDigits('JPY'), 0);
  assert.equal(getCurrencyFractionDigits('BDT'), 2);
  assert.equal(getCurrencyFractionDigits('BHD'), 3);
  assert.equal(toMinorCurrencyUnits(125, 'JPY'), 125);
  assert.equal(toMinorCurrencyUnits(12.34, 'BDT'), 1234);
  assert.equal(toMinorCurrencyUnits(1.234, 'BHD'), 1234);
  assert.match(formatMinorCurrency(1234, 'BHD', 'en'), /1[.,]234/);
});

test('accepts service catalog entries without stock', () => {
  assert.equal(validateCatalogItem(item).valid, true);
});

test('rejects stock tracking on a service', () => {
  const result = validateCatalogItem({ ...item, trackStock: true });
  assert.equal(result.valid, false);
});

test('rejects fractional minor-unit prices', () => {
  const result = validateCatalogItem({ ...item, sellingPriceMinor: 100.5 });
  assert.equal(result.valid, false);
});

test('adapts a legacy restaurant menu item without deleting its source data', () => {
  const adapted = adaptLegacyRestaurantProduct({
    id: 'menu-1',
    tenantId: 'tenant-a',
    categoryId: 'food',
    name: 'Burger',
    description: 'Classic burger',
    sku: 'BRG-01',
    regularPriceMinor: 30000,
    sellingPriceMinor: 28000,
    costPriceMinor: 12000,
    isAvailable: true,
    isArchived: false,
  }, 'owner-a');
  assert.equal(adapted.kind, 'PRODUCT');
  assert.equal(adapted.sellingPriceMinor, 28000);
  assert.equal(adapted.customAttributes.source, 'RESTAURANT_MENU_PRODUCT');
});
