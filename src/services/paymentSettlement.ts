import type {
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PaymentVerificationStatus,
} from '../types/domain';

export const ALLOWED_PAYMENT_METHODS: readonly PaymentMethod[] = [
  'CASH',
  'BKASH',
  'NAGAD',
  'CARD',
  'BANK_TRANSFER',
] as const;

export interface RawPaymentInput {
  method: unknown;
  amountMinor: unknown;
  reference?: unknown;
}

export interface NormalizedPaymentAttempt {
  method: PaymentMethod;
  amountMinor: number;
  reference: string;
}

export interface SettlementTransitionInput {
  orderTotalMinor: number;
  existingPaidMinor: number;
  currentOrderStatus: OrderStatus | 'PARTIAL';
  holdOpen?: boolean;
  customerId?: string | null;
  loyaltyAwarded?: boolean;
  payments: RawPaymentInput[];
  gatewayVerified?: boolean;
  recordedByUid: string;
  recordedByName: string;
  idempotencyKey: string;
  recordedAtIso: string;
}

export interface SettlementTransitionResult {
  newPayments: Array<PaymentRecord & { verificationStatus: PaymentVerificationStatus }>;
  addedTenderMinor: number;
  appliedSettlementMinor: number;
  nextPaidMinor: number;
  nextChangeMinor: number;
  nextOrderStatus: 'OPEN' | 'PAID';
  nextPaymentStatus: PaymentStatus;
  shouldAwardLoyalty: boolean;
  loyaltyPointsToAward: number;
}

export class SettlementValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'SettlementValidationError';
    this.status = status;
  }
}

export function derivePaymentStatus(params: {
  totalMinor: number;
  paidMinor: number;
  orderStatus: OrderStatus | 'PARTIAL';
}): PaymentStatus {
  if (params.orderStatus === 'PAID' || (params.totalMinor > 0 && params.paidMinor >= params.totalMinor)) {
    return 'PAID';
  }
  if (params.paidMinor > 0) {
    return 'PARTIALLY_PAID';
  }
  return 'UNPAID';
}

export function normalizePaymentInputs(
  rawPayments: RawPaymentInput[],
  options: { allowEmpty?: boolean; defaultRefPrefix?: string } = {}
): NormalizedPaymentAttempt[] {
  const { allowEmpty = false, defaultRefPrefix = 'MANUAL' } = options;

  if (!Array.isArray(rawPayments)) {
    throw new SettlementValidationError('Payments must be an array.', 400);
  }

  if (rawPayments.length === 0) {
    if (allowEmpty) return [];
    throw new SettlementValidationError('At least one payment entry is required.', 400);
  }

  if (rawPayments.length > 20) {
    throw new SettlementValidationError('Too many split payment entries in a single transaction.', 400);
  }

  const normalized: NormalizedPaymentAttempt[] = [];
  for (const item of rawPayments) {
    const methodRaw = String(item?.method || '').trim().toUpperCase();
    if (!ALLOWED_PAYMENT_METHODS.includes(methodRaw as PaymentMethod)) {
      throw new SettlementValidationError(`Unsupported payment method: ${methodRaw || 'UNKNOWN'}.`, 400);
    }

    const amountNum = Number(item?.amountMinor);
    if (!Number.isFinite(amountNum) || !Number.isInteger(amountNum) || amountNum <= 0) {
      throw new SettlementValidationError('Payment amount must be a positive integer in minor currency units (paisa).', 400);
    }

    if (amountNum > 500_000_000) {
      throw new SettlementValidationError('Payment amount exceeds single transaction limit.', 400);
    }

    const method = methodRaw as PaymentMethod;
    const refRaw = typeof item?.reference === 'string' ? item.reference.trim() : '';
    normalized.push({
      method,
      amountMinor: amountNum,
      reference: (refRaw || `${defaultRefPrefix}-${method}`).slice(0, 100),
    });
  }

  return normalized;
}

export function computeSettlementTransition(input: SettlementTransitionInput): SettlementTransitionResult {
  const orderTotalMinor = Math.round(Number(input.orderTotalMinor) || 0);
  const existingPaidMinor = Math.round(Number(input.existingPaidMinor) || 0);

  if (input.currentOrderStatus === 'VOIDED' || input.currentOrderStatus === 'REFUNDED') {
    throw new SettlementValidationError(`Cannot settle payments on a ${input.currentOrderStatus} order.`, 409);
  }

  if (input.currentOrderStatus === 'PAID') {
    throw new SettlementValidationError('This order is already fully settled as PAID.', 409);
  }

  const remainingDueMinor = Math.max(0, orderTotalMinor - existingPaidMinor);
  const allowEmpty = Boolean(input.holdOpen);
  const attempts = normalizePaymentInputs(input.payments, {
    allowEmpty,
    defaultRefPrefix: input.holdOpen ? 'PARTIAL' : 'MANUAL',
  });

  // If zero-total order is finalized directly
  if (attempts.length === 0 && !input.holdOpen && orderTotalMinor > 0) {
    throw new SettlementValidationError('At least one positive payment amount is required to close an unpaid order.', 400);
  }

  const nonCashTotalMinor = attempts
    .filter((p) => p.method !== 'CASH')
    .reduce((sum, p) => sum + p.amountMinor, 0);
  const cashTotalMinor = attempts
    .filter((p) => p.method === 'CASH')
    .reduce((sum, p) => sum + p.amountMinor, 0);

  if (nonCashTotalMinor > remainingDueMinor) {
    throw new SettlementValidationError(
      `Non-cash tenders (${nonCashTotalMinor} minor) cannot exceed remaining balance due (${remainingDueMinor} minor).`,
      400
    );
  }

  const addedTenderMinor = nonCashTotalMinor + cashTotalMinor;
  const appliedSettlementMinor = Math.min(remainingDueMinor, addedTenderMinor);
  const nextPaidMinor = existingPaidMinor + addedTenderMinor;
  const remainingAfterNonCash = Math.max(0, remainingDueMinor - nonCashTotalMinor);
  const cashChangeMinor = Math.max(0, cashTotalMinor - remainingAfterNonCash);

  const isFullyCovered = nextPaidMinor >= orderTotalMinor;
  // A fully funded order must close even if the caller requested hold-open; otherwise its zero balance can never be settled again.
  const nextOrderStatus: 'OPEN' | 'PAID' = isFullyCovered ? 'PAID' : 'OPEN';
  const nextChangeMinor = nextOrderStatus === 'PAID' ? cashChangeMinor : 0;
  const nextPaymentStatus: PaymentStatus =
    nextOrderStatus === 'PAID'
      ? 'PAID'
      : nextPaidMinor > 0
        ? 'PARTIALLY_PAID'
        : 'UNPAID';

  // Gateway verification is only allowed for non-cash transactions validated by a verified server webhook/API
  const verificationStatusForMethod = (method: PaymentMethod): PaymentVerificationStatus => {
    if (input.gatewayVerified === true && method !== 'CASH') {
      return 'VERIFIED';
    }
    return 'MANUAL_RECORDED';
  };

  const newPayments = attempts.map((att, idx) => {
    const verificationStatus = verificationStatusForMethod(att.method);
    return {
      id: `pay_${input.idempotencyKey.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}_${idx}_${Date.now().toString(36)}`,
      method: att.method,
      amountMinor: att.amountMinor,
      reference: att.reference,
      isManualRecord: verificationStatus !== 'VERIFIED' && att.method !== 'CASH',
      verificationStatus,
      recordedByUid: input.recordedByUid,
      recordedByName: input.recordedByName,
      idempotencyKey: input.idempotencyKey,
      recordedAt: input.recordedAtIso,
    };
  });

  const shouldAwardLoyalty = Boolean(
    input.customerId && nextOrderStatus === 'PAID' && input.loyaltyAwarded !== true
  );
  const loyaltyPointsToAward = shouldAwardLoyalty ? Math.floor(orderTotalMinor / 10000) : 0;

  return {
    newPayments,
    addedTenderMinor,
    appliedSettlementMinor,
    nextPaidMinor,
    nextChangeMinor,
    nextOrderStatus,
    nextPaymentStatus,
    shouldAwardLoyalty,
    loyaltyPointsToAward,
  };
}
