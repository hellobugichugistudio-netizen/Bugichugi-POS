import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRecipeCost,
  computeRecipeVersion,
  convertRecipeQuantityToIngredientUnit,
  evaluateProductRecipeCost,
  getCompatibleUnits,
  reconcileOfflineCostSnapshot,
  roundHalfUpMinor,
  roundIngredientQuantity,
} from '../src/services/recipeCosting';
import type { Ingredient, MenuProduct } from '../src/types/domain';

function makeIngredient(overrides: Partial<Ingredient> & { id: string; name: string; unit: string }): Ingredient {
  return {
    tenantId: 'tenant_test',
    currentStock: 100,
    minStockLevel: 5,
    costPerUnitMinor: 10000,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeProduct(overrides: Partial<MenuProduct> = {}): MenuProduct {
  return {
    id: 'prod_burger',
    tenantId: 'tenant_test',
    categoryId: 'cat_mains',
    name: 'Signature Chicken Burger',
    description: 'Chargrilled chicken burger',
    sku: 'BRG-001',
    regularPriceMinor: 35000,
    sellingPriceMinor: 35000,
    costPriceMinor: 12000,
    isAvailable: true,
    isArchived: false,
    variations: [],
    addons: [],
    recipe: [],
    ...overrides,
  };
}

describe('Recipe Costing Service — Unit Conversions & Precision', () => {
  it('converts mass, volume, count, and packaging units accurately with controlled precision', () => {
    const gToKg = convertRecipeQuantityToIngredientUnit(180, 'g', 'kg');
    assert.equal(gToKg.ok, true);
    assert.equal(gToKg.convertedQuantity, 0.18);
    assert.equal(gToKg.fromCanonical, 'g');
    assert.equal(gToKg.toCanonical, 'kg');

    const mgToKg = convertRecipeQuantityToIngredientUnit(500, 'mg', 'kg');
    assert.equal(mgToKg.ok, true);
    assert.equal(mgToKg.convertedQuantity, 0.0005);

    const kgToG = convertRecipeQuantityToIngredientUnit(0.25, 'kilograms', 'gram');
    assert.equal(kgToG.ok, true);
    assert.equal(kgToG.convertedQuantity, 250);

    const mlToL = convertRecipeQuantityToIngredientUnit(250, 'millilitres', 'litre');
    assert.equal(mlToL.ok, true);
    assert.equal(mlToL.convertedQuantity, 0.25);

    const dozenToPcs = convertRecipeQuantityToIngredientUnit(0.5, 'dozen', 'pcs');
    assert.equal(dozenToPcs.ok, true);
    assert.equal(dozenToPcs.convertedQuantity, 6);

    const packToPack = convertRecipeQuantityToIngredientUnit(2, 'packets', 'pack');
    assert.equal(packToPack.ok, true);
    assert.equal(packToPack.convertedQuantity, 2);

    // Controlled quantity precision eliminates IEEE 754 binary drift
    assert.equal(roundIngredientQuantity(0.1 + 0.2), 0.3);
    assert.equal(roundHalfUpMinor(12.5), 13);
    assert.equal(roundHalfUpMinor(12.49), 12);
    assert.equal(roundHalfUpMinor(-12.5), -13);

    assert.deepEqual(getCompatibleUnits('g'), ['mg', 'g', 'kg']);
    assert.deepEqual(getCompatibleUnits('L'), ['ml', 'l']);
    assert.deepEqual(getCompatibleUnits('pcs'), ['pcs', 'dozen']);
    assert.deepEqual(getCompatibleUnits('bottle'), ['bottle']);
  });

  it('rejects invalid units, incompatible dimensions, packaging mismatches, and non-positive quantities', () => {
    const badUnit = convertRecipeQuantityToIngredientUnit(10, 'tablespoon', 'kg');
    assert.equal(badUnit.ok, false);
    assert.equal(badUnit.errorCode, 'INVALID_UNIT');

    const incompatibleMassVol = convertRecipeQuantityToIngredientUnit(200, 'g', 'ml');
    assert.equal(incompatibleMassVol.ok, false);
    assert.equal(incompatibleMassVol.errorCode, 'INCOMPATIBLE_UNIT');

    const incompatiblePack = convertRecipeQuantityToIngredientUnit(1, 'pack', 'bottle');
    assert.equal(incompatiblePack.ok, false);
    assert.equal(incompatiblePack.errorCode, 'INCOMPATIBLE_UNIT');

    const zeroQty = convertRecipeQuantityToIngredientUnit(0, 'g', 'kg');
    assert.equal(zeroQty.ok, false);
    assert.equal(zeroQty.errorCode, 'INVALID_QUANTITY');

    const negativeQty = convertRecipeQuantityToIngredientUnit(-5, 'pcs', 'pcs');
    assert.equal(negativeQty.ok, false);
    assert.equal(negativeQty.errorCode, 'INVALID_QUANTITY');

    const nanQty = convertRecipeQuantityToIngredientUnit(Number.NaN, 'g', 'kg');
    assert.equal(nanQty.ok, false);
    assert.equal(nanQty.errorCode, 'INVALID_QUANTITY');
  });
});

describe('Recipe Costing Service — Multi-Ingredient BOM, Missing Data & Completeness', () => {
  it('calculates deterministic multi-ingredient recipe costs, breakdown lines, and matching stock deductions', () => {
    const ingredients: Ingredient[] = [
      makeIngredient({ id: 'ing_chicken', name: 'Chicken Fillet', unit: 'kg', costPerUnitMinor: 48000 }), // ৳480/kg
      makeIngredient({ id: 'ing_bun', name: 'Brioche Bun', unit: 'pcs', costPerUnitMinor: 2500 }), // ৳25/pcs
      makeIngredient({ id: 'ing_sauce', name: 'Garlic Mayo', unit: 'l', costPerUnitMinor: 60000 }), // ৳600/L
      makeIngredient({ id: 'ing_spice', name: 'Pepper Blend', unit: 'g', costPerUnitMinor: 200 }), // ৳2/g
    ];

    const product = makeProduct({
      recipe: [
        { ingredientId: 'ing_chicken', ingredientName: 'Chicken Fillet', unit: 'g', quantity: 180 }, // 0.18 * 48000 = 8640
        { ingredientId: 'ing_bun', ingredientName: 'Brioche Bun', unit: 'pcs', quantity: 1 }, // 1 * 2500 = 2500
        { ingredientId: 'ing_sauce', ingredientName: 'Garlic Mayo', unit: 'ml', quantity: 25 }, // 0.025 * 60000 = 1500
        { ingredientId: 'ing_spice', ingredientName: 'Pepper Blend', unit: 'mg', quantity: 500 }, // 0.5g * 200 = 100
      ],
    });

    const evalRes = evaluateProductRecipeCost(product, ingredients, {
      quantity: 3,
      currency: 'BDT',
      calculatedAt: '2026-06-01T10:00:00.000Z',
      source: 'SERVER_TRANSACTION',
      tenantId: 'tenant_test',
    });

    // Per-unit = 8640 + 2500 + 1500 + 100 = 12740 minor (৳127.40)
    // Order qty 3 = 38220 minor (৳382.20)
    assert.equal(evalRes.snapshot.method, 'RECIPE_BOM');
    assert.equal(evalRes.snapshot.status, 'VERIFIED');
    assert.equal(evalRes.snapshot.completenessRatio, 1);
    assert.equal(evalRes.snapshot.verifiedComponentCount, 4);
    assert.equal(evalRes.snapshot.totalComponentCount, 4);
    assert.equal(evalRes.snapshot.unitCostMinor, 12740);
    assert.equal(evalRes.snapshot.totalCostMinor, 38220);
    assert.equal(evalRes.snapshot.currency, 'BDT');
    assert.equal(evalRes.snapshot.warnings.length, 0);
    assert.equal(evalRes.snapshot.ingredientBreakdown.length, 4);
    assert.equal(evalRes.snapshot.ingredientBreakdown[0].lineCostMinor, 8640);
    assert.equal(evalRes.snapshot.ingredientBreakdown[0].convertedQuantity, 0.18);

    // Stock deductions strictly align to converted ingredient units * qty
    assert.deepEqual(evalRes.stockDeductions, [
      { ingredientId: 'ing_chicken', ingredientName: 'Chicken Fillet', ingredientUnit: 'kg', unitQuantity: 0.18, totalQuantity: 0.54 },
      { ingredientId: 'ing_bun', ingredientName: 'Brioche Bun', ingredientUnit: 'pcs', unitQuantity: 1, totalQuantity: 3 },
      { ingredientId: 'ing_sauce', ingredientName: 'Garlic Mayo', ingredientUnit: 'l', unitQuantity: 0.025, totalQuantity: 0.075 },
      { ingredientId: 'ing_spice', ingredientName: 'Pepper Blend', ingredientUnit: 'g', unitQuantity: 0.5, totalQuantity: 1.5 },
    ]);
  });

  it('detects missing ingredients, missing/zero costs, and unit errors without fabricating VERIFIED status', () => {
    const ingredients: Ingredient[] = [
      makeIngredient({ id: 'ing_chicken', name: 'Chicken Fillet', unit: 'kg', costPerUnitMinor: 48000 }),
      makeIngredient({ id: 'ing_salt', name: 'Sea Salt', unit: 'kg', costPerUnitMinor: 0 }), // MISSING_COST
      makeIngredient({ id: 'ing_milk', name: 'Milk', unit: 'l', costPerUnitMinor: 9000 }), // incompatible unit below
    ];

    const product = makeProduct({
      recipe: [
        { ingredientId: 'ing_chicken', unit: 'g', quantity: 100 }, // verified: 4800
        { ingredientId: 'ing_salt', unit: 'g', quantity: 5 }, // MISSING_COST, stock deduction STILL 0.005 kg!
        { ingredientId: 'ing_deleted', ingredientName: 'Truffle Oil', unit: 'ml', quantity: 10 }, // MISSING_INGREDIENT
        { ingredientId: 'ing_milk', unit: 'g', quantity: 50 }, // INCOMPATIBLE_UNIT
      ],
    });

    const evalRes = evaluateProductRecipeCost(product, ingredients, { quantity: 2, tenantId: 'tenant_test' });
    const snap = evalRes.snapshot;

    assert.equal(snap.status, 'PARTIAL');
    assert.equal(snap.method, 'RECIPE_BOM');
    assert.equal(snap.verifiedComponentCount, 1);
    assert.equal(snap.totalComponentCount, 4);
    assert.equal(snap.completenessRatio, 0.25);
    assert.equal(snap.unitCostMinor, 4800);
    assert.equal(snap.totalCostMinor, 9600);
    assert.equal(snap.warnings.length, 3);

    assert.equal(snap.ingredientBreakdown[0].status, 'VERIFIED');
    assert.equal(snap.ingredientBreakdown[1].status, 'MISSING_COST');
    assert.equal(snap.ingredientBreakdown[2].status, 'MISSING_INGREDIENT');
    assert.equal(snap.ingredientBreakdown[3].status, 'INCOMPATIBLE_UNIT');

    // Valid unit-converted stock deduction happens for Chicken and Sea Salt (despite missing cost),
    // while deleted/incompatible lines are safely excluded from stock mutations.
    assert.deepEqual(
      evalRes.stockDeductions.map((d) => ({ id: d.ingredientId, qty: d.totalQuantity })),
      [
        { id: 'ing_chicken', qty: 0.2 },
        { id: 'ing_salt', qty: 0.01 },
      ]
    );
  });

  it('marks products with all components missing cost or missing BOM honestly as LEGACY_ESTIMATE or UNAVAILABLE', () => {
    const zeroCostIng = makeIngredient({ id: 'ing_zero', name: 'Free Tap Water', unit: 'l', costPerUnitMinor: 0 });
    const prodAllZero = makeProduct({
      recipe: [{ ingredientId: 'ing_zero', unit: 'ml', quantity: 500 }],
    });
    const resAllZero = calculateRecipeCost(prodAllZero, [zeroCostIng]);
    assert.equal(resAllZero.status, 'UNAVAILABLE');
    assert.equal(resAllZero.method, 'UNAVAILABLE');
    assert.equal(resAllZero.verifiedComponentCount, 0);

    const prodLegacyOnly = makeProduct({ recipe: [], costPriceMinor: 14500 });
    const resLegacy = calculateRecipeCost(prodLegacyOnly, [], { quantity: 2 });
    assert.equal(resLegacy.method, 'LEGACY_ESTIMATE');
    assert.equal(resLegacy.status, 'UNAVAILABLE');
    assert.equal(resLegacy.completenessRatio, 0);
    assert.equal(resLegacy.unitCostMinor, 14500);
    assert.equal(resLegacy.totalCostMinor, 29000);

    const prodNoCost = makeProduct({ recipe: [], costPriceMinor: 0 });
    const resNone = calculateRecipeCost(prodNoCost, [], { quantity: 1 });
    assert.equal(resNone.method, 'UNAVAILABLE');
    assert.equal(resNone.status, 'UNAVAILABLE');
    assert.equal(resNone.totalCostMinor, 0);
  });

  it('computes deterministic recipeVersion signatures and enforces tenant ownership boundaries', () => {
    const v1 = computeRecipeVersion([
      { ingredientId: 'a', unit: 'gram', quantity: 150 },
      { ingredientId: 'b', unit: 'pcs', quantity: 1 },
    ]);
    const v2 = computeRecipeVersion([
      { ingredientId: 'b', unit: 'piece', quantity: 1 },
      { ingredientId: 'a', unit: 'g', quantity: 150 },
    ]);
    const vChangedQty = computeRecipeVersion([
      { ingredientId: 'a', unit: 'g', quantity: 200 },
      { ingredientId: 'b', unit: 'pcs', quantity: 1 },
    ]);
    assert.equal(v1, v2);
    assert.notEqual(v1, vChangedQty);

    const crossTenantProduct = makeProduct({
      tenantId: 'tenant_other',
      recipe: [{ ingredientId: 'ing_a', unit: 'pcs', quantity: 1 }],
    });
    const crossProdEval = evaluateProductRecipeCost(
      crossTenantProduct,
      [makeIngredient({ id: 'ing_a', name: 'A', unit: 'pcs', tenantId: 'tenant_test' })],
      { tenantId: 'tenant_test' }
    );
    assert.equal(crossProdEval.snapshot.status, 'UNAVAILABLE');
    assert.equal(crossProdEval.stockDeductions.length, 0);
    assert.match(crossProdEval.snapshot.warnings[0], /Tenant ownership mismatch/i);
  });
});

describe('Recipe Costing Service — Offline Snapshot Validation', () => {
  it('accepts valid matching offline snapshots and rejects forged or stale snapshots', () => {
    const ingredients = [
      makeIngredient({ id: 'ing_beef', name: 'Beef Patty', unit: 'kg', costPerUnitMinor: 70000 }),
    ];
    const product = makeProduct({
      recipe: [{ ingredientId: 'ing_beef', unit: 'g', quantity: 200 }],
    });

    const serverEval = evaluateProductRecipeCost(product, ingredients, {
      quantity: 2,
      calculatedAt: '2026-06-01T12:00:00.000Z',
    });
    assert.equal(serverEval.snapshot.totalCostMinor, 28000);

    // 1. Not provided
    const onlineRes = reconcileOfflineCostSnapshot(serverEval.snapshot, undefined, 2, product.name);
    assert.equal(onlineRes.snapshot.offlineValidation, 'NOT_PROVIDED');
    assert.equal(onlineRes.snapshot.source, 'SERVER_TRANSACTION');

    // 2. Exact offline match retains offline timestamps
    const offlineClient = evaluateProductRecipeCost(product, ingredients, {
      quantity: 2,
      calculatedAt: '2026-06-01T11:30:00.000Z',
      source: 'OFFLINE_CACHE',
      catalogCachedAt: '2026-06-01T08:00:00.000Z',
    }).snapshot;
    const matchedRes = reconcileOfflineCostSnapshot(serverEval.snapshot, offlineClient, 2, product.name);
    assert.equal(matchedRes.snapshot.offlineValidation, 'MATCHED');
    assert.equal(matchedRes.snapshot.source, 'OFFLINE_CACHE');
    assert.equal(matchedRes.snapshot.calculatedAt, '2026-06-01T11:30:00.000Z');
    assert.equal(matchedRes.snapshot.catalogCachedAt, '2026-06-01T08:00:00.000Z');

    // 3. Forged client cost snapshot (client claims totalCostMinor = 100 while breakdown disagrees)
    const forgedClient = {
      ...offlineClient,
      unitCostMinor: 50,
      totalCostMinor: 100,
    };
    const rejectedRes = reconcileOfflineCostSnapshot(serverEval.snapshot, forgedClient, 2, product.name);
    assert.equal(rejectedRes.snapshot.offlineValidation, 'RECALCULATED_FROM_SERVER');
    assert.equal(rejectedRes.snapshot.totalCostMinor, 28000);
    assert.equal(rejectedRes.snapshot.offlineVarianceMinor, 27900);

    // 4. Stale offline catalog prices (valid internal math, but server cost rose from 600 to 700/kg)
    const staleIngredients = [
      makeIngredient({ id: 'ing_beef', name: 'Beef Patty', unit: 'kg', costPerUnitMinor: 60000 }),
    ];
    const staleOffline = evaluateProductRecipeCost(product, staleIngredients, {
      quantity: 2,
      source: 'OFFLINE_CACHE',
      catalogCachedAt: '2026-05-30T08:00:00.000Z',
    }).snapshot;
    const staleRes = reconcileOfflineCostSnapshot(serverEval.snapshot, staleOffline, 2, product.name);
    assert.equal(staleRes.snapshot.offlineValidation, 'STALE_CATALOG_DETECTED');
    assert.equal(staleRes.snapshot.totalCostMinor, 28000);
    assert.equal(staleRes.snapshot.offlineReportedTotalCostMinor, 24000);
    assert.equal(staleRes.snapshot.offlineVarianceMinor, 4000);
  });
});
