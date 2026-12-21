/**
 * Deterministic minor-unit arithmetic (1 BDT = 100 Paisa).
 * Prevents IEEE-754 floating-point drift in POS billing, tax, discounts, and financial reports.
 */

export function bdtToMinor(bdt: number): number {
  if (!Number.isFinite(bdt)) return 0;
  return Math.round(bdt * 100);
}

export function minorToBdt(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return minor / 100;
}

export function formatBDT(minor: number, showDecimals = false): string {
  const safeMinor = Number.isFinite(minor) ? Math.round(minor) : 0;
  const isNegative = safeMinor < 0;
  const absMinor = Math.abs(safeMinor);
  const whole = Math.floor(absMinor / 100);
  const paisa = absMinor % 100;

  const formattedWhole = whole.toLocaleString('en-IN');
  const sign = isNegative ? '-' : '';
  if (showDecimals || paisa !== 0) {
    return `${sign}৳${formattedWhole}.${String(paisa).padStart(2, '0')}`;
  }
  return `${sign}৳${formattedWhole}`;
}

/**
 * Computes basis points (100 bps = 1%) using half-up integer rounding.
 */
export function applyBasisPoints(amountMinor: number, bps: number): number {
  if (amountMinor <= 0 || bps <= 0) return 0;
  return Math.round((amountMinor * bps) / 10000);
}

export interface CartCalculationInput {
  items: Array<{
    unitPriceMinor: number;
    addonTotalMinor: number;
    quantity: number;
    itemDiscountMinor: number;
  }>;
  billDiscountMinor: number;
  vatRateBps: number;
  serviceChargeBps: number;
}

export interface CartCalculationResult {
  grossSubtotalMinor: number;
  itemDiscountsMinor: number;
  netAfterItemDiscountsMinor: number;
  billDiscountMinor: number;
  taxableAmountMinor: number;
  serviceChargeMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export function calculateOrderTotals(input: CartCalculationInput): CartCalculationResult {
  let grossSubtotalMinor = 0;
  let itemDiscountsMinor = 0;

  for (const item of input.items) {
    const qty = Number.isFinite(item.quantity) ? Math.max(0, Number(item.quantity.toFixed(6))) : 0;
    const unitWithAddons = Math.max(0, Math.round(item.unitPriceMinor + item.addonTotalMinor));
    const lineGross = Math.round(unitWithAddons * qty);
    const clampedItemDiscount = Math.min(lineGross, Math.max(0, Math.round(item.itemDiscountMinor)));
    grossSubtotalMinor += lineGross;
    itemDiscountsMinor += clampedItemDiscount;
  }

  const netAfterItemDiscountsMinor = Math.max(0, grossSubtotalMinor - itemDiscountsMinor);
  const billDiscountMinor = Math.min(
    netAfterItemDiscountsMinor,
    Math.max(0, Math.round(input.billDiscountMinor))
  );
  const taxableAmountMinor = Math.max(0, netAfterItemDiscountsMinor - billDiscountMinor);

  const serviceChargeMinor = applyBasisPoints(taxableAmountMinor, input.serviceChargeBps);
  const taxMinor = applyBasisPoints(taxableAmountMinor, input.vatRateBps);
  const totalMinor = taxableAmountMinor + serviceChargeMinor + taxMinor;

  return {
    grossSubtotalMinor,
    itemDiscountsMinor,
    netAfterItemDiscountsMinor,
    billDiscountMinor,
    taxableAmountMinor,
    serviceChargeMinor,
    taxMinor,
    totalMinor,
  };
}
