import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSINESS_CAPABILITIES,
  BUSINESS_TEMPLATES,
  resolveBusinessTemplate,
  type BusinessCapabilityId,
  type BusinessTemplateId,
} from '../src/types/businessTemplates';

test('provides reusable templates for common business models', () => {
  const expected: BusinessTemplateId[] = [
    'GENERAL', 'RETAIL', 'GROCERY', 'FASHION', 'ELECTRONICS',
    'WHOLESALE', 'RESTAURANT', 'SERVICE', 'ECOMMERCE', 'DISTRIBUTION',
  ];
  for (const id of expected) assert.equal(BUSINESS_TEMPLATES[id].id, id);
});

test('does not activate planned capabilities from a template', () => {
  const result = resolveBusinessTemplate('FASHION');
  assert.ok(result.enabledCapabilities.includes('product_service_catalog'));
  assert.ok(result.unavailableCapabilities.includes('product_variants'));
  assert.ok(!result.enabledCapabilities.includes('product_variants'));
});

test('resolves dependencies for explicitly requested capabilities', () => {
  const result = resolveBusinessTemplate('ELECTRONICS', [], ['warranty']);
  assert.ok(result.unavailableCapabilities.includes('warranty'));
  assert.ok(result.unavailableCapabilities.includes('serial_tracking'));
  assert.ok(result.unavailableCapabilities.includes('stock_ledger'));
});

test('preserves existing legacy module identifiers without silently rewriting them', () => {
  const legacy = ['billing', 'customers', 'restaurant-kitchen'];
  const result = resolveBusinessTemplate('GENERAL', legacy);
  assert.deepEqual(result.legacyEnabledModules, legacy);
});

test('every declared dependency references a registered capability', () => {
  for (const capability of Object.values(BUSINESS_CAPABILITIES)) {
    for (const dependency of capability.requires) {
      assert.ok(Object.hasOwn(BUSINESS_CAPABILITIES, dependency), `Unknown dependency: ${dependency}`);
    }
  }
});

test('rejects unknown template IDs at runtime', () => {
  assert.throws(
    () => resolveBusinessTemplate('UNKNOWN' as BusinessTemplateId),
    /supported business template/i,
  );
});

test('template recommendations contain only registered capabilities', () => {
  for (const template of Object.values(BUSINESS_TEMPLATES)) {
    for (const id of template.recommendedCapabilities as BusinessCapabilityId[]) {
      assert.ok(Object.hasOwn(BUSINESS_CAPABILITIES, id));
    }
  }
});

test('all business templates keep every planned capability unavailable', () => {
  for (const templateId of Object.keys(BUSINESS_TEMPLATES) as BusinessTemplateId[]) {
    const result = resolveBusinessTemplate(templateId);
    const planned = result.template.recommendedCapabilities.filter(
      (id) => BUSINESS_CAPABILITIES[id].readiness === 'planned',
    );
    for (const capabilityId of planned) {
      assert.ok(result.unavailableCapabilities.includes(capabilityId), `${templateId} should mark ${capabilityId} as planned`);
      assert.ok(!result.enabledCapabilities.includes(capabilityId), `${templateId} must not enable ${capabilityId}`);
    }
    for (const capabilityId of result.enabledCapabilities) {
      assert.equal(BUSINESS_CAPABILITIES[capabilityId].readiness, 'available');
    }
  }
});
