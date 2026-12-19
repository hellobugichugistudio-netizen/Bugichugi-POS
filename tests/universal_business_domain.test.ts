import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptLegacyRestaurantProduct,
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

test('rejects invalid currency and missing owner membership', () => {
  const invalid = { ...profile, currency: 'EUR', memberUids: [] } as unknown as BusinessProfile;
  const result = validateBusinessProfile(invalid);
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 2);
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
