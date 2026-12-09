import type {
  ExpenseRecord,
  Ingredient,
  MenuCategory,
  MenuProduct,
  PosOrder,
} from '../types/domain';
import { roundIngredientQuantity } from './recipeCosting';

export type FinancialCogsCompletenessTier = 'VERIFIED' | 'PARTIAL_OR_LEGACY' | 'INCOMPLETE' | 'EMPTY';

export interface FinancialReportOptions {
  cutoffMs?: number;
  productSearch?: string;
}

export interface FinancialReportSummary {
  validOrders: PosOrder[];
  refundedOrders: PosOrder[];
  voidedOrders: PosOrder[];
  refundVoidOrders: PosOrder[];
  paidOrdersCount: number;
  openOrdersCount: number;
  openReceivableMinor: number;
  refundTotalMinor: number;
  voidTotalMinor: number;
  refundVoidTotalMinor: number;
  stockReversedOrderCount: number;

  grossBilledSubtotalMinor: number;
  itemDiscountsMinor: number;
  billDiscountsMinor: number;
  totalDiscountsMinor: number;
  serviceChargeMinor: number;
  taxCollectedMinor: number;
  grossSalesMinor: number;
  netRevenueExTaxMinor: number;
  netProductSalesExTaxAndServiceMinor: number;

  // Separated Historical COGS Tiers
  verifiedRecipeCogsMinor: number;
  partialRecipeCogsMinor: number;
  legacyEstimateCogsMinor: number;
  totalRecordedCogsMinor: number;

  totalLineItems: number;
  verifiedItemCount: number;
  partialItemCount: number;
  legacyItemCount: number;
  unavailableItemCount: number;
  verifiedItemRevenueMinor: number;
  partialItemRevenueMinor: number;
  legacyItemRevenueMinor: number;
  unavailableItemRevenueMinor: number;

  cogsCompletenessTier: FinancialCogsCompletenessTier;
  cogsCoveragePct: number;
  isVerifiedProfit: boolean;

  grossProfitMinor: number;
  grossMarginPct: number | null;

  inRangeExpenses: ExpenseRecord[];
  ingredientPurchaseExpensesMinor: number;
  operatingOverheadExpensesMinor: number;
  totalLoggedExpensesMinor: number;
  estimatedOperatingProfitMinor: number;

  inventoryValuationMinor: number;
  cashDrawerMinor: number;
  digitalTenderMinor: number;

  paymentRows: Array<{ label: string; amountMinor: number }>;
  expenseCategoryRows: Array<{ label: string; amountMinor: number }>;
  categoryRows: Array<{ label: string; amountMinor: number }>;
  staffRows: Array<{ label: string; amountMinor: number }>;
  productRows: Array<{
    name: string;
    qty: number;
    revMinor: number;
    cogsMinor: number;
    costStatus: 'VERIFIED' | 'MIXED' | 'UNAVAILABLE';
  }>;
}

export function calculateFinancialReport(
  orders: PosOrder[],
  expenses: ExpenseRecord[],
  ingredients: Ingredient[],
  products: MenuProduct[],
  categories: MenuCategory[],
  options: FinancialReportOptions = {}
): FinancialReportSummary {
  const cutoffMs = options.cutoffMs ?? 0;
  const search = (options.productSearch || '').trim().toLowerCase();

  const inRangeOrders = orders.filter((o) => {
    const ts = Date.parse(o.createdAt);
    return Number.isFinite(ts) ? ts >= cutoffMs : cutoffMs <= 0;
  });

  const validOrders = inRangeOrders.filter((o) => o.status !== 'VOIDED' && o.status !== 'REFUNDED');
  const refundedOrders = inRangeOrders.filter((o) => o.status === 'REFUNDED');
  const voidedOrders = inRangeOrders.filter((o) => o.status === 'VOIDED');
  const refundVoidOrders = [...refundedOrders, ...voidedOrders];

  const paidOrdersCount = validOrders.filter((o) => o.status === 'PAID').length;
  const openOrdersCount = validOrders.filter((o) => o.status === 'OPEN').length;
  const openReceivableMinor = validOrders.reduce((acc, o) => acc + Math.max(0, o.totalMinor - o.paidMinor), 0);

  const refundTotalMinor = refundedOrders.reduce((acc, o) => acc + o.totalMinor, 0);
  const voidTotalMinor = voidedOrders.reduce((acc, o) => acc + o.totalMinor, 0);
  const refundVoidTotalMinor = refundTotalMinor + voidTotalMinor;
  const stockReversedOrderCount = refundVoidOrders.filter((o) => o.stockReversed).length;

  let grossBilledSubtotalMinor = 0;
  let itemDiscountsMinor = 0;
  let billDiscountsMinor = 0;
  let taxCollectedMinor = 0;
  let serviceChargeMinor = 0;
  let grossSalesMinor = 0;

  let verifiedRecipeCogsMinor = 0;
  let partialRecipeCogsMinor = 0;
  let legacyEstimateCogsMinor = 0;

  let totalLineItems = 0;
  let verifiedItemCount = 0;
  let partialItemCount = 0;
  let legacyItemCount = 0;
  let unavailableItemCount = 0;

  let verifiedItemRevenueMinor = 0;
  let partialItemRevenueMinor = 0;
  let legacyItemRevenueMinor = 0;
  let unavailableItemRevenueMinor = 0;

  const byPayment = new Map<string, number>();
  let cashDrawerMinor = 0;
  let digitalTenderMinor = 0;

  const prodMap = new Map(products.map((p) => [p.id, p]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const byCategory = new Map<string, number>();
  const byProduct = new Map<
    string,
    { qty: number; revMinor: number; cogsMinor: number; verifiedLines: number; totalLines: number }
  >();
  const byStaff = new Map<string, number>();

  for (const o of validOrders) {
    grossBilledSubtotalMinor += o.subtotalMinor;
    itemDiscountsMinor += o.itemDiscountsMinor;
    billDiscountsMinor += o.billDiscountMinor;
    taxCollectedMinor += o.taxMinor;
    serviceChargeMinor += o.serviceChargeMinor;
    grossSalesMinor += o.totalMinor;

    byStaff.set(o.staffName, (byStaff.get(o.staffName) || 0) + o.totalMinor);

    // Tender reconciliation: subtract cash change at most ONCE per order
    let orderCashTender = 0;
    for (const p of o.payments) {
      byPayment.set(p.method, (byPayment.get(p.method) || 0) + p.amountMinor);
      if (p.method === 'CASH') {
        orderCashTender += p.amountMinor;
      } else {
        digitalTenderMinor += p.amountMinor;
      }
    }
    const orderCashChangeDeducted = Math.min(orderCashTender, Math.max(0, o.changeMinor));
    cashDrawerMinor += orderCashTender - orderCashChangeDeducted;

    for (const it of o.items) {
      totalLineItems += 1;

      const prod = prodMap.get(it.productId);
      const catName = (prod ? catMap.get(prod.categoryId) : undefined) || 'Other';
      byCategory.set(catName, (byCategory.get(catName) || 0) + it.lineTotalMinor);

      let itemCogsMinor = 0;
      let isItemVerified = false;

      if (it.costSnapshot) {
        const snap = it.costSnapshot;
        if (snap.method === 'RECIPE_BOM' && snap.status === 'VERIFIED') {
          verifiedRecipeCogsMinor += snap.totalCostMinor;
          verifiedItemCount += 1;
          verifiedItemRevenueMinor += it.lineTotalMinor;
          itemCogsMinor = snap.totalCostMinor;
          isItemVerified = true;
        } else if (snap.method === 'RECIPE_BOM' && snap.status === 'PARTIAL') {
          partialRecipeCogsMinor += snap.totalCostMinor;
          partialItemCount += 1;
          partialItemRevenueMinor += it.lineTotalMinor;
          itemCogsMinor = snap.totalCostMinor;
        } else if (snap.method === 'LEGACY_ESTIMATE') {
          legacyEstimateCogsMinor += snap.totalCostMinor;
          legacyItemCount += 1;
          legacyItemRevenueMinor += it.lineTotalMinor;
          itemCogsMinor = snap.totalCostMinor;
        } else {
          unavailableItemCount += 1;
          unavailableItemRevenueMinor += it.lineTotalMinor;
        }
      } else {
        // Legacy pre-Phase 01.1 historical order item without costSnapshot
        const legacyAmt = Number.isFinite(it.costEstimateMinor) ? Math.round(it.costEstimateMinor) : 0;
        if (legacyAmt > 0) {
          legacyEstimateCogsMinor += legacyAmt;
          legacyItemCount += 1;
          legacyItemRevenueMinor += it.lineTotalMinor;
          itemCogsMinor = legacyAmt;
        } else {
          unavailableItemCount += 1;
          unavailableItemRevenueMinor += it.lineTotalMinor;
        }
      }

      const prevProd = byProduct.get(it.productName) || {
        qty: 0,
        revMinor: 0,
        cogsMinor: 0,
        verifiedLines: 0,
        totalLines: 0,
      };
      prevProd.qty += it.quantity;
      prevProd.revMinor += it.lineTotalMinor;
      prevProd.cogsMinor += itemCogsMinor;
      prevProd.totalLines += 1;
      if (isItemVerified) prevProd.verifiedLines += 1;
      byProduct.set(it.productName, prevProd);
    }
  }

  const totalDiscountsMinor = itemDiscountsMinor + billDiscountsMinor;
  const netRevenueExTaxMinor = grossSalesMinor - taxCollectedMinor;
  const netProductSalesExTaxAndServiceMinor = grossSalesMinor - taxCollectedMinor - serviceChargeMinor;
  const totalRecordedCogsMinor = verifiedRecipeCogsMinor + partialRecipeCogsMinor + legacyEstimateCogsMinor;

  let cogsCompletenessTier: FinancialCogsCompletenessTier;
  if (totalLineItems === 0) {
    cogsCompletenessTier = 'EMPTY';
  } else if (verifiedItemCount === totalLineItems) {
    cogsCompletenessTier = 'VERIFIED';
  } else if (unavailableItemCount > 0 || partialItemCount > 0) {
    cogsCompletenessTier = 'INCOMPLETE';
  } else {
    cogsCompletenessTier = 'PARTIAL_OR_LEGACY';
  }

  const isVerifiedProfit = totalLineItems > 0 && verifiedItemCount === totalLineItems;
  const cogsCoveragePct = totalLineItems > 0 ? Math.round((verifiedItemCount / totalLineItems) * 100) : 0;

  // Transparent gross profit & margin: NEVER clamped to 0 when negative
  const grossProfitMinor = netRevenueExTaxMinor - totalRecordedCogsMinor;
  const grossMarginPct =
    netRevenueExTaxMinor > 0 ? roundIngredientQuantity((grossProfitMinor / netRevenueExTaxMinor) * 100, 1) : null;

  const inRangeExpenses = expenses.filter((e) => {
    const ts = Date.parse(e.incurredAt);
    return Number.isFinite(ts) ? ts >= cutoffMs : cutoffMs <= 0;
  });

  let ingredientPurchaseExpensesMinor = 0;
  let operatingOverheadExpensesMinor = 0;
  const byExpenseCat = new Map<string, number>();

  for (const ex of inRangeExpenses) {
    byExpenseCat.set(ex.category, (byExpenseCat.get(ex.category) || 0) + ex.amountMinor);
    if (ex.category === 'INGREDIENTS') {
      ingredientPurchaseExpensesMinor += ex.amountMinor;
    } else {
      operatingOverheadExpensesMinor += ex.amountMinor;
    }
  }

  const totalLoggedExpensesMinor = ingredientPurchaseExpensesMinor + operatingOverheadExpensesMinor;
  // Exclude INGREDIENTS procurement outlays from Operating Profit when Recipe COGS is deducted, preventing double counting
  const estimatedOperatingProfitMinor = grossProfitMinor - operatingOverheadExpensesMinor;

  const inventoryValuationMinor = ingredients.reduce(
    (acc, ing) => acc + Math.round(ing.currentStock * ing.costPerUnitMinor),
    0
  );

  return {
    validOrders,
    refundedOrders,
    voidedOrders,
    refundVoidOrders,
    paidOrdersCount,
    openOrdersCount,
    openReceivableMinor,
    refundTotalMinor,
    voidTotalMinor,
    refundVoidTotalMinor,
    stockReversedOrderCount,

    grossBilledSubtotalMinor,
    itemDiscountsMinor,
    billDiscountsMinor,
    totalDiscountsMinor,
    serviceChargeMinor,
    taxCollectedMinor,
    grossSalesMinor,
    netRevenueExTaxMinor,
    netProductSalesExTaxAndServiceMinor,

    verifiedRecipeCogsMinor,
    partialRecipeCogsMinor,
    legacyEstimateCogsMinor,
    totalRecordedCogsMinor,

    totalLineItems,
    verifiedItemCount,
    partialItemCount,
    legacyItemCount,
    unavailableItemCount,
    verifiedItemRevenueMinor,
    partialItemRevenueMinor,
    legacyItemRevenueMinor,
    unavailableItemRevenueMinor,

    cogsCompletenessTier,
    cogsCoveragePct,
    isVerifiedProfit,

    grossProfitMinor,
    grossMarginPct,

    inRangeExpenses,
    ingredientPurchaseExpensesMinor,
    operatingOverheadExpensesMinor,
    totalLoggedExpensesMinor,
    estimatedOperatingProfitMinor,

    inventoryValuationMinor,
    cashDrawerMinor,
    digitalTenderMinor,

    paymentRows: Array.from(byPayment.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
    expenseCategoryRows: Array.from(byExpenseCat.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
    categoryRows: Array.from(byCategory.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
    staffRows: Array.from(byStaff.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
    productRows: Array.from(byProduct.entries())
      .map(([name, val]) => ({
        name,
        qty: val.qty,
        revMinor: val.revMinor,
        cogsMinor: val.cogsMinor,
        costStatus: (val.verifiedLines === val.totalLines
          ? 'VERIFIED'
          : val.cogsMinor > 0
            ? 'MIXED'
            : 'UNAVAILABLE') as 'VERIFIED' | 'MIXED' | 'UNAVAILABLE',
      }))
      .filter((r) => (search ? r.name.toLowerCase().includes(search) : true))
      .sort((a, b) => b.revMinor - a.revMinor),
  };
}
