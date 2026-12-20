// src/services/recipeCosting.ts
var UNIT_DEFINITIONS = {
  // Mass (base: g)
  mg: { canonical: "mg", dimension: "MASS", toBaseFactor: 1e-3 },
  milligram: { canonical: "mg", dimension: "MASS", toBaseFactor: 1e-3 },
  milligrams: { canonical: "mg", dimension: "MASS", toBaseFactor: 1e-3 },
  g: { canonical: "g", dimension: "MASS", toBaseFactor: 1 },
  gm: { canonical: "g", dimension: "MASS", toBaseFactor: 1 },
  gms: { canonical: "g", dimension: "MASS", toBaseFactor: 1 },
  gram: { canonical: "g", dimension: "MASS", toBaseFactor: 1 },
  grams: { canonical: "g", dimension: "MASS", toBaseFactor: 1 },
  kg: { canonical: "kg", dimension: "MASS", toBaseFactor: 1e3 },
  kgs: { canonical: "kg", dimension: "MASS", toBaseFactor: 1e3 },
  kilogram: { canonical: "kg", dimension: "MASS", toBaseFactor: 1e3 },
  kilograms: { canonical: "kg", dimension: "MASS", toBaseFactor: 1e3 },
  // Volume (base: ml)
  ml: { canonical: "ml", dimension: "VOLUME", toBaseFactor: 1 },
  milliliter: { canonical: "ml", dimension: "VOLUME", toBaseFactor: 1 },
  milliliters: { canonical: "ml", dimension: "VOLUME", toBaseFactor: 1 },
  millilitre: { canonical: "ml", dimension: "VOLUME", toBaseFactor: 1 },
  millilitres: { canonical: "ml", dimension: "VOLUME", toBaseFactor: 1 },
  l: { canonical: "l", dimension: "VOLUME", toBaseFactor: 1e3 },
  ltr: { canonical: "l", dimension: "VOLUME", toBaseFactor: 1e3 },
  liter: { canonical: "l", dimension: "VOLUME", toBaseFactor: 1e3 },
  liters: { canonical: "l", dimension: "VOLUME", toBaseFactor: 1e3 },
  litre: { canonical: "l", dimension: "VOLUME", toBaseFactor: 1e3 },
  litres: { canonical: "l", dimension: "VOLUME", toBaseFactor: 1e3 },
  // Count (base: pcs)
  pc: { canonical: "pcs", dimension: "COUNT", toBaseFactor: 1 },
  pcs: { canonical: "pcs", dimension: "COUNT", toBaseFactor: 1 },
  piece: { canonical: "pcs", dimension: "COUNT", toBaseFactor: 1 },
  pieces: { canonical: "pcs", dimension: "COUNT", toBaseFactor: 1 },
  unit: { canonical: "pcs", dimension: "COUNT", toBaseFactor: 1 },
  units: { canonical: "pcs", dimension: "COUNT", toBaseFactor: 1 },
  dozen: { canonical: "dozen", dimension: "COUNT", toBaseFactor: 12 },
  dozens: { canonical: "dozen", dimension: "COUNT", toBaseFactor: 12 },
  // Explicit packaging/serving units (only convertible 1:1 with the exact same canonical unit)
  pack: { canonical: "pack", dimension: "PACKAGING", toBaseFactor: 1 },
  packs: { canonical: "pack", dimension: "PACKAGING", toBaseFactor: 1 },
  packet: { canonical: "pack", dimension: "PACKAGING", toBaseFactor: 1 },
  packets: { canonical: "pack", dimension: "PACKAGING", toBaseFactor: 1 },
  portion: { canonical: "portion", dimension: "PACKAGING", toBaseFactor: 1 },
  portions: { canonical: "portion", dimension: "PACKAGING", toBaseFactor: 1 },
  bottle: { canonical: "bottle", dimension: "PACKAGING", toBaseFactor: 1 },
  bottles: { canonical: "bottle", dimension: "PACKAGING", toBaseFactor: 1 },
  can: { canonical: "can", dimension: "PACKAGING", toBaseFactor: 1 },
  cans: { canonical: "can", dimension: "PACKAGING", toBaseFactor: 1 },
  slice: { canonical: "slice", dimension: "PACKAGING", toBaseFactor: 1 },
  slices: { canonical: "slice", dimension: "PACKAGING", toBaseFactor: 1 },
  box: { canonical: "box", dimension: "PACKAGING", toBaseFactor: 1 },
  boxes: { canonical: "box", dimension: "PACKAGING", toBaseFactor: 1 },
  tray: { canonical: "tray", dimension: "PACKAGING", toBaseFactor: 1 },
  trays: { canonical: "tray", dimension: "PACKAGING", toBaseFactor: 1 }
};
var SUPPORTED_CANONICAL_UNITS = [
  "pcs",
  "dozen",
  "g",
  "kg",
  "mg",
  "ml",
  "l",
  "pack",
  "portion",
  "bottle",
  "can",
  "slice",
  "box",
  "tray"
];
var INGREDIENT_QUANTITY_PRECISION = 6;
var STOCK_LEDGER_PRECISION = 6;
function roundHalfUpMinor(value) {
  if (!Number.isFinite(value) || value === 0) return 0;
  const sign = value < 0 ? -1 : 1;
  const rounded = Math.floor(Math.abs(value) + 0.5);
  return rounded === 0 ? 0 : sign * rounded;
}
function roundIngredientQuantity(value, precision = INGREDIENT_QUANTITY_PRECISION) {
  if (!Number.isFinite(value) || value === 0) return 0;
  const scale = 10 ** precision;
  const sign = value < 0 ? -1 : 1;
  const rounded = Math.floor(Math.abs(value) * scale + 0.5) / scale;
  return rounded === 0 ? 0 : sign * rounded;
}
function normalizeUnit(unit) {
  const key = String(unit || "").trim().toLowerCase();
  if (!key) return null;
  return UNIT_DEFINITIONS[key] || null;
}
function getCompatibleUnits(stockUnit) {
  const def = normalizeUnit(stockUnit);
  if (!def) return [];
  if (def.dimension === "MASS") return ["mg", "g", "kg"];
  if (def.dimension === "VOLUME") return ["ml", "l"];
  if (def.dimension === "COUNT") return ["pcs", "dozen"];
  return [def.canonical];
}
function convertRecipeQuantityToIngredientUnit(quantity, fromUnit, toUnit) {
  if (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity <= 0) {
    return {
      ok: false,
      convertedQuantity: null,
      conversionFactor: null,
      fromCanonical: null,
      toCanonical: null,
      errorCode: "INVALID_QUANTITY",
      reason: `Recipe quantity must be a finite positive number (got ${String(quantity)}).`
    };
  }
  const fromDef = normalizeUnit(fromUnit);
  if (!fromDef) {
    return {
      ok: false,
      convertedQuantity: null,
      conversionFactor: null,
      fromCanonical: null,
      toCanonical: null,
      errorCode: "INVALID_UNIT",
      reason: `Unsupported recipe unit "${String(fromUnit || "")}".`
    };
  }
  const toDef = normalizeUnit(toUnit);
  if (!toDef) {
    return {
      ok: false,
      convertedQuantity: null,
      conversionFactor: null,
      fromCanonical: fromDef.canonical,
      toCanonical: null,
      errorCode: "INVALID_UNIT",
      reason: `Unsupported ingredient stock unit "${String(toUnit || "")}".`
    };
  }
  if (fromDef.dimension !== toDef.dimension) {
    return {
      ok: false,
      convertedQuantity: null,
      conversionFactor: null,
      fromCanonical: fromDef.canonical,
      toCanonical: toDef.canonical,
      errorCode: "INCOMPATIBLE_UNIT",
      reason: `Incompatible units: cannot convert "${fromDef.canonical}" (${fromDef.dimension}) to "${toDef.canonical}" (${toDef.dimension}).`
    };
  }
  if (fromDef.dimension === "PACKAGING" && fromDef.canonical !== toDef.canonical) {
    return {
      ok: false,
      convertedQuantity: null,
      conversionFactor: null,
      fromCanonical: fromDef.canonical,
      toCanonical: toDef.canonical,
      errorCode: "INCOMPATIBLE_UNIT",
      reason: `Incompatible packaging units: "${fromDef.canonical}" cannot convert to "${toDef.canonical}".`
    };
  }
  const conversionFactor = roundIngredientQuantity(fromDef.toBaseFactor / toDef.toBaseFactor, 9);
  const convertedQuantity = roundIngredientQuantity(quantity * fromDef.toBaseFactor / toDef.toBaseFactor);
  if (convertedQuantity <= 0) {
    return {
      ok: false,
      convertedQuantity: null,
      conversionFactor,
      fromCanonical: fromDef.canonical,
      toCanonical: toDef.canonical,
      errorCode: "INVALID_QUANTITY",
      reason: `Converted quantity underflowed precision limits (${quantity} ${fromDef.canonical} -> ${toDef.canonical}).`
    };
  }
  return {
    ok: true,
    convertedQuantity,
    conversionFactor,
    fromCanonical: fromDef.canonical,
    toCanonical: toDef.canonical
  };
}
function computeRecipeVersion(recipe, explicitVersion) {
  if (typeof explicitVersion === "string" && explicitVersion.trim().length > 0) {
    return explicitVersion.trim().slice(0, 64);
  }
  const rows = Array.isArray(recipe) ? recipe : [];
  if (rows.length === 0) return "rv_empty";
  const canonicalRows = rows.map((r) => {
    const unitDef = normalizeUnit(r.unit);
    const canonicalUnit = unitDef ? unitDef.canonical : String(r.unit || "").trim().toLowerCase();
    const qty = Number.isFinite(Number(r.quantity)) ? roundIngredientQuantity(Number(r.quantity)) : 0;
    return `${String(r.ingredientId || "").trim()}|${canonicalUnit}|${qty}`;
  }).sort();
  const signatureInput = canonicalRows.join(";");
  let h1 = 2166136261;
  let h2 = 2166136261;
  for (let i = 0; i < signatureInput.length; i++) {
    const c = signatureInput.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c ^ i & 255;
    h2 = Math.imul(h2, 16777619);
  }
  return `rv_${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(4, "0")}`;
}
function evaluateProductRecipeCost(product, ingredientsInput, options = {}) {
  const ingMap = Array.isArray(ingredientsInput) ? new Map(ingredientsInput.map((i) => [i.id, i])) : ingredientsInput;
  const orderQty = typeof options.quantity === "number" && Number.isFinite(options.quantity) && options.quantity > 0 ? Math.floor(options.quantity) : 1;
  const currency = String(options.currency || "BDT").toUpperCase();
  const calculatedAt = options.calculatedAt || (/* @__PURE__ */ new Date()).toISOString();
  const source = options.source || "SERVER_TRANSACTION";
  const recipe = Array.isArray(product.recipe) ? product.recipe : [];
  const recipeVersion = computeRecipeVersion(recipe, product.recipeVersion);
  const warnings = [];
  if (options.tenantId && product.tenantId && product.tenantId !== options.tenantId) {
    return {
      snapshot: {
        unitCostMinor: 0,
        totalCostMinor: 0,
        currency,
        method: "UNAVAILABLE",
        status: "UNAVAILABLE",
        completenessRatio: 0,
        verifiedComponentCount: 0,
        totalComponentCount: recipe.length,
        recipeVersion,
        calculatedAt,
        ...options.catalogCachedAt ? { catalogCachedAt: options.catalogCachedAt } : {},
        source,
        warnings: [`Tenant ownership mismatch on product "${product.name}" (${product.id}).`],
        ingredientBreakdown: []
      },
      stockDeductions: []
    };
  }
  if (recipe.length === 0) {
    const manualCost = typeof product.costPriceMinor === "number" && Number.isFinite(product.costPriceMinor) && product.costPriceMinor > 0 ? roundHalfUpMinor(product.costPriceMinor) : 0;
    if (manualCost > 0) {
      warnings.push(`No recipe BOM configured for "${product.name}"; using legacy product cost estimate.`);
      return {
        snapshot: {
          unitCostMinor: manualCost,
          totalCostMinor: manualCost * orderQty,
          currency,
          method: "LEGACY_ESTIMATE",
          status: "UNAVAILABLE",
          completenessRatio: 0,
          verifiedComponentCount: 0,
          totalComponentCount: 0,
          recipeVersion,
          calculatedAt,
          ...options.catalogCachedAt ? { catalogCachedAt: options.catalogCachedAt } : {},
          source,
          warnings,
          ingredientBreakdown: []
        },
        stockDeductions: []
      };
    }
    warnings.push(`No recipe BOM or product cost configured for "${product.name}".`);
    return {
      snapshot: {
        unitCostMinor: 0,
        totalCostMinor: 0,
        currency,
        method: "UNAVAILABLE",
        status: "UNAVAILABLE",
        completenessRatio: 0,
        verifiedComponentCount: 0,
        totalComponentCount: 0,
        recipeVersion,
        calculatedAt,
        ...options.catalogCachedAt ? { catalogCachedAt: options.catalogCachedAt } : {},
        source,
        warnings,
        ingredientBreakdown: []
      },
      stockDeductions: []
    };
  }
  const breakdown = [];
  const stockDeductions = [];
  let exactUnitCostSum = 0;
  let exactTotalCostSum = 0;
  let verifiedCount = 0;
  for (const r of recipe) {
    const ingId = String(r.ingredientId || "").trim();
    const ing = ingId ? ingMap.get(ingId) : void 0;
    const rawQty = Number(r.quantity);
    const rawRecipeUnit = typeof r.unit === "string" && r.unit.trim() ? r.unit.trim() : ing?.unit || "";
    if (!ing) {
      const msg = `Missing ingredient record "${r.ingredientName || ingId || "unknown"}" in workspace inventory.`;
      warnings.push(msg);
      breakdown.push({
        ingredientId: ingId,
        ingredientName: r.ingredientName || ingId || "Unknown Ingredient",
        recipeQuantity: Number.isFinite(rawQty) ? rawQty : 0,
        recipeUnit: rawRecipeUnit || "unknown",
        ingredientStockUnit: null,
        convertedQuantity: null,
        conversionFactor: null,
        unitCostPerStockUnitMinor: null,
        lineCostMinor: 0,
        status: "MISSING_INGREDIENT",
        reason: msg
      });
      continue;
    }
    if (options.tenantId && ing.tenantId && ing.tenantId !== options.tenantId) {
      const msg = `Ingredient "${ing.name}" (${ing.id}) does not belong to tenant "${options.tenantId}".`;
      warnings.push(msg);
      breakdown.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        recipeQuantity: Number.isFinite(rawQty) ? rawQty : 0,
        recipeUnit: rawRecipeUnit || ing.unit,
        ingredientStockUnit: null,
        convertedQuantity: null,
        conversionFactor: null,
        unitCostPerStockUnitMinor: null,
        lineCostMinor: 0,
        status: "MISSING_INGREDIENT",
        reason: msg
      });
      continue;
    }
    const conversion = convertRecipeQuantityToIngredientUnit(rawQty, rawRecipeUnit, ing.unit);
    if (!conversion.ok || conversion.convertedQuantity === null) {
      const lineStatus = conversion.errorCode || "INVALID_UNIT";
      const msg = `${ing.name}: ${conversion.reason || "Unit conversion error."}`;
      warnings.push(msg);
      breakdown.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        recipeQuantity: Number.isFinite(rawQty) ? rawQty : 0,
        recipeUnit: rawRecipeUnit || ing.unit,
        ingredientStockUnit: ing.unit,
        convertedQuantity: null,
        conversionFactor: conversion.conversionFactor,
        unitCostPerStockUnitMinor: Number.isFinite(ing.costPerUnitMinor) ? ing.costPerUnitMinor : null,
        lineCostMinor: 0,
        status: lineStatus,
        reason: msg
      });
      continue;
    }
    const unitQty = conversion.convertedQuantity;
    const totalDeductQty = roundIngredientQuantity(unitQty * orderQty);
    stockDeductions.push({
      ingredientId: ing.id,
      ingredientName: ing.name,
      ingredientUnit: conversion.toCanonical || ing.unit,
      unitQuantity: unitQty,
      totalQuantity: totalDeductQty
    });
    const ingUnitCostMinor = ing.costPerUnitMinor;
    if (typeof ingUnitCostMinor !== "number" || !Number.isFinite(ingUnitCostMinor) || ingUnitCostMinor <= 0) {
      const msg = `Missing or zero costPerUnitMinor for ingredient "${ing.name}".`;
      warnings.push(msg);
      breakdown.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        recipeQuantity: roundIngredientQuantity(rawQty),
        recipeUnit: conversion.fromCanonical || rawRecipeUnit,
        ingredientStockUnit: conversion.toCanonical || ing.unit,
        convertedQuantity: unitQty,
        conversionFactor: conversion.conversionFactor,
        unitCostPerStockUnitMinor: Number.isFinite(ingUnitCostMinor) ? ingUnitCostMinor : null,
        lineCostMinor: 0,
        status: "MISSING_COST",
        reason: msg
      });
      continue;
    }
    const exactUnitLineMinor = unitQty * ingUnitCostMinor;
    const exactOrderLineMinor = totalDeductQty * ingUnitCostMinor;
    const unitLineMinor = roundHalfUpMinor(exactUnitLineMinor);
    exactUnitCostSum += exactUnitLineMinor;
    exactTotalCostSum += exactOrderLineMinor;
    verifiedCount += 1;
    breakdown.push({
      ingredientId: ing.id,
      ingredientName: ing.name,
      recipeQuantity: roundIngredientQuantity(rawQty),
      recipeUnit: conversion.fromCanonical || rawRecipeUnit,
      ingredientStockUnit: conversion.toCanonical || ing.unit,
      convertedQuantity: unitQty,
      conversionFactor: conversion.conversionFactor,
      unitCostPerStockUnitMinor: roundHalfUpMinor(ingUnitCostMinor),
      lineCostMinor: unitLineMinor,
      status: "VERIFIED"
    });
  }
  const totalCount = recipe.length;
  const completenessRatio = totalCount > 0 ? roundIngredientQuantity(verifiedCount / totalCount, 4) : 0;
  let status;
  let method;
  if (verifiedCount === totalCount && totalCount > 0) {
    status = "VERIFIED";
    method = "RECIPE_BOM";
  } else if (verifiedCount > 0) {
    status = "PARTIAL";
    method = "RECIPE_BOM";
  } else {
    status = "UNAVAILABLE";
    method = "UNAVAILABLE";
  }
  const unitCostMinor = verifiedCount > 0 ? roundHalfUpMinor(exactUnitCostSum) : 0;
  const totalCostMinor = verifiedCount > 0 ? roundHalfUpMinor(exactTotalCostSum) : 0;
  return {
    snapshot: {
      unitCostMinor,
      totalCostMinor,
      currency,
      method,
      status,
      completenessRatio,
      verifiedComponentCount: verifiedCount,
      totalComponentCount: totalCount,
      recipeVersion,
      calculatedAt,
      ...options.catalogCachedAt ? { catalogCachedAt: options.catalogCachedAt } : {},
      source,
      warnings,
      ingredientBreakdown: breakdown
    },
    stockDeductions
  };
}
function calculateRecipeCost(product, ingredientsInput, options = {}) {
  return evaluateProductRecipeCost(product, ingredientsInput, options).snapshot;
}
function reconcileOfflineCostSnapshot(serverSnapshot, clientSnapshotRaw, orderQuantity, productName) {
  if (!clientSnapshotRaw || typeof clientSnapshotRaw !== "object") {
    return {
      snapshot: {
        ...serverSnapshot,
        offlineValidation: "NOT_PROVIDED"
      },
      warnings: []
    };
  }
  const client = clientSnapshotRaw;
  const qty = Math.max(1, Math.floor(orderQuantity));
  const warnings = [];
  const clientTotal = Number(client.totalCostMinor);
  const clientUnit = Number(client.unitCostMinor);
  const clientRecipeVer = typeof client.recipeVersion === "string" ? client.recipeVersion : "";
  const clientMethod = client.method;
  const clientStatus = client.status;
  const hasValidNumbers = Number.isFinite(clientTotal) && clientTotal >= 0 && Number.isInteger(clientTotal) && Number.isFinite(clientUnit) && clientUnit >= 0 && Number.isInteger(clientUnit);
  let breakdownMathValid = true;
  if (clientMethod === "RECIPE_BOM") {
    const lines = Array.isArray(client.ingredientBreakdown) ? client.ingredientBreakdown : [];
    if (lines.length === 0) {
      breakdownMathValid = false;
    } else {
      let verifiedLineUnitSum = 0;
      for (const ln of lines) {
        if (!ln || typeof ln !== "object") {
          breakdownMathValid = false;
          break;
        }
        if (ln.status === "VERIFIED") {
          if (typeof ln.convertedQuantity !== "number" || !Number.isFinite(ln.convertedQuantity) || ln.convertedQuantity <= 0 || typeof ln.unitCostPerStockUnitMinor !== "number" || !Number.isFinite(ln.unitCostPerStockUnitMinor) || ln.unitCostPerStockUnitMinor <= 0) {
            breakdownMathValid = false;
            break;
          }
          const expectedUnitLine = roundHalfUpMinor(ln.convertedQuantity * ln.unitCostPerStockUnitMinor);
          if (ln.lineCostMinor !== expectedUnitLine) {
            breakdownMathValid = false;
            break;
          }
          verifiedLineUnitSum += ln.convertedQuantity * ln.unitCostPerStockUnitMinor;
        }
      }
      if (breakdownMathValid) {
        const expectedTotal = roundHalfUpMinor(verifiedLineUnitSum * qty);
        const expectedUnit = roundHalfUpMinor(verifiedLineUnitSum);
        if (Math.abs(clientUnit - expectedUnit) > 1 || Math.abs(clientTotal - expectedTotal) > Math.max(1, lines.length)) {
          breakdownMathValid = false;
        }
      }
    }
  }
  if (!hasValidNumbers || !breakdownMathValid || clientRecipeVer !== serverSnapshot.recipeVersion) {
    const msg2 = `Offline cost snapshot rejected for "${productName}" (invalid math or recipe version drift); authoritative server cost (${serverSnapshot.totalCostMinor} minor) applied.`;
    warnings.push(msg2);
    return {
      snapshot: {
        ...serverSnapshot,
        offlineValidation: clientRecipeVer && clientRecipeVer !== serverSnapshot.recipeVersion ? "STALE_CATALOG_DETECTED" : "RECALCULATED_FROM_SERVER",
        offlineVarianceMinor: Number.isFinite(clientTotal) ? serverSnapshot.totalCostMinor - clientTotal : void 0,
        offlineReportedTotalCostMinor: Number.isFinite(clientTotal) ? clientTotal : void 0,
        warnings: [...serverSnapshot.warnings, msg2]
      },
      warnings
    };
  }
  if (clientStatus === "UNAVAILABLE" && serverSnapshot.status !== "UNAVAILABLE") {
    const msg2 = `Offline catalog lacked ingredient cost data for "${productName}"; authoritative server snapshot (${serverSnapshot.totalCostMinor} minor) resolved on sync.`;
    warnings.push(msg2);
    return {
      snapshot: {
        ...serverSnapshot,
        offlineValidation: "STALE_CATALOG_DETECTED",
        offlineVarianceMinor: serverSnapshot.totalCostMinor - clientTotal,
        offlineReportedTotalCostMinor: clientTotal,
        warnings: [...serverSnapshot.warnings, msg2]
      },
      warnings
    };
  }
  if (clientTotal === serverSnapshot.totalCostMinor && clientUnit === serverSnapshot.unitCostMinor && clientStatus === serverSnapshot.status && clientMethod === serverSnapshot.method) {
    return {
      snapshot: {
        ...serverSnapshot,
        calculatedAt: typeof client.calculatedAt === "string" && client.calculatedAt ? client.calculatedAt : serverSnapshot.calculatedAt,
        catalogCachedAt: typeof client.catalogCachedAt === "string" ? client.catalogCachedAt : serverSnapshot.catalogCachedAt,
        source: "OFFLINE_CACHE",
        offlineValidation: "MATCHED"
      },
      warnings: []
    };
  }
  const msg = `Stale offline catalog price detected for "${productName}" (offline ${clientTotal} vs server ${serverSnapshot.totalCostMinor} minor); server-validated cost applied with variance logged.`;
  warnings.push(msg);
  return {
    snapshot: {
      ...serverSnapshot,
      offlineValidation: "STALE_CATALOG_DETECTED",
      offlineVarianceMinor: serverSnapshot.totalCostMinor - clientTotal,
      offlineReportedTotalCostMinor: clientTotal,
      warnings: [...serverSnapshot.warnings, msg]
    },
    warnings
  };
}
export {
  INGREDIENT_QUANTITY_PRECISION,
  STOCK_LEDGER_PRECISION,
  SUPPORTED_CANONICAL_UNITS,
  calculateRecipeCost,
  computeRecipeVersion,
  convertRecipeQuantityToIngredientUnit,
  evaluateProductRecipeCost,
  getCompatibleUnits,
  normalizeUnit,
  reconcileOfflineCostSnapshot,
  roundHalfUpMinor,
  roundIngredientQuantity
};
