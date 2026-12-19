import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, type Transaction, type DocumentSnapshot } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import * as crypto from 'node:crypto';

if (getApps().length === 0) {
  initializeApp();
}

const DATABASE_ID = (process.env.FIRESTORE_DATABASE_ID || '').trim();
const SUPER_ADMIN_EMAIL = 'hello.bugichugistudio@gmail.com';
const ALLOWED_METHODS = new Set(['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER']);

// Never silently target the default or production database when an environment ID is missing.
// HTTP handlers below return 503 until the deployment supplies its explicit database ID.
const db = DATABASE_ID ? getFirestore(DATABASE_ID) : getFirestore();

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function getAllowedOrigins(): string[] {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return configured.length > 0 ? configured : DEFAULT_DEV_ORIGINS;
}

function setCorsHeaders(
  req: { headers?: { origin?: string } },
  res: { setHeader: (k: string, v: string) => void }
): boolean {
  const allowedOrigins = getAllowedOrigins();
  const origin = typeof req.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  const isAllowed = !origin || allowedOrigins.includes(origin);

  if (origin && isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Vary', 'Origin');
  return isAllowed;
}

interface IncomingPayment {
  method: 'CASH' | 'BKASH' | 'NAGAD' | 'CARD' | 'BANK_TRANSFER';
  amountMinor: number;
  reference: string;
}

function validatePaymentArray(rawPayments: unknown): IncomingPayment[] {
  if (!Array.isArray(rawPayments) || rawPayments.length === 0 || rawPayments.length > 20) {
    throw new HttpError(400, 'Between 1 and 20 payment entries are required.');
  }
  return rawPayments.map((entry) => {
    const rec = (entry || {}) as Record<string, unknown>;
    const method = String(rec.method || '').trim().toUpperCase();
    if (!ALLOWED_METHODS.has(method)) {
      throw new HttpError(400, `Invalid payment method: ${method || 'EMPTY'}.`);
    }
    const amount = Number(rec.amountMinor);
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0 || amount > 500_000_000) {
      throw new HttpError(400, 'Each payment amountMinor must be a positive integer within transaction bounds.');
    }
    const reference = typeof rec.reference === 'string' && rec.reference.trim()
      ? rec.reference.trim().slice(0, 100)
      : `MANUAL-${method}`;
    return {
      method: method as IncomingPayment['method'],
      amountMinor: amount,
      reference,
    };
  });
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Rebuild the order's payable total from the current tenant catalog before accepting money.
 * The browser may create an unpaid order, but it cannot choose its own item prices or totals.
 * If catalog pricing changed after the order was opened, require the operator to refresh/recreate it.
 */
async function assertOrderPricingMatchesCatalog(
  tx: Transaction,
  tenantId: string,
  tenant: Record<string, unknown>,
  order: Record<string, unknown>
): Promise<void> {
  const items = Array.isArray(order.items) ? order.items as Array<Record<string, unknown>> : [];
  if (items.length < 1 || items.length > 100) throw new HttpError(409, 'Order item snapshot is invalid. Reopen the order before payment.');

  const productIds = Array.from(new Set(items.map((item) => String(item.productId || '')).filter(Boolean)));
  if (productIds.length !== items.length && items.some((item) => !String(item.productId || ''))) {
    throw new HttpError(409, 'Order contains an invalid product reference.');
  }
  const productSnaps = await Promise.all(productIds.map((id) => tx.get(db.doc(`tenants/${tenantId}/products/${id}`))));
  const products = new Map<string, Record<string, unknown>>();
  productSnaps.forEach((snap, index) => {
    if (!snap.exists) throw new HttpError(409, 'A menu item in this order no longer exists. Reopen the order before payment.');
    const product = snap.data() as Record<string, unknown>;
    if (product.tenantId && String(product.tenantId) !== tenantId) {
      throw new HttpError(403, 'An order item does not belong to this tenant workspace.');
    }
    products.set(productIds[index], product);
  });

  let grossSubtotalMinor = 0;
  let itemDiscountsMinor = 0;
  for (const item of items) {
    const productId = String(item.productId || '');
    const product = products.get(productId);
    if (!product) throw new HttpError(409, 'Order product snapshot could not be verified.');
    const quantity = Number(item.quantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 10000) {
      throw new HttpError(409, 'Order quantity is invalid. Reopen the order before payment.');
    }

    const variations = Array.isArray(product.variations) ? product.variations as Array<Record<string, unknown>> : [];
    const variationName = String(item.variationName || 'Standard');
    const matchedVariation = variations.find((variation) => String(variation.name || '') === variationName);
    if (variationName !== 'Standard' && !matchedVariation) {
      throw new HttpError(409, 'A selected menu variation has changed. Reopen the order before payment.');
    }
    const basePrice = Number(product.sellingPriceMinor);
    const variationDelta = matchedVariation ? Number(matchedVariation.priceDeltaMinor || 0) : 0;
    const expectedUnitPrice = basePrice + variationDelta;
    if (!Number.isSafeInteger(basePrice) || !Number.isSafeInteger(variationDelta) || !Number.isSafeInteger(expectedUnitPrice) || expectedUnitPrice < 0) {
      throw new HttpError(409, 'Current menu pricing is invalid.');
    }

    const addons = Array.isArray(product.addons) ? product.addons as Array<Record<string, unknown>> : [];
    const addonNames = Array.isArray(item.addonNames) ? item.addonNames.map(String) : [];
    let expectedAddonTotal = 0;
    for (const addonName of addonNames) {
      const addon = addons.find((candidate) => String(candidate.name || '') === addonName);
      if (!addon) throw new HttpError(409, 'A selected add-on has changed. Reopen the order before payment.');
      const addonPrice = Number(addon.priceMinor);
      if (!Number.isSafeInteger(addonPrice) || addonPrice < 0) throw new HttpError(409, 'Current add-on pricing is invalid.');
      expectedAddonTotal += addonPrice;
    }

    if (!Number.isSafeInteger(expectedAddonTotal)) throw new HttpError(409, 'Current add-on total exceeds safe integer limits.');
    const lineGross = (expectedUnitPrice + expectedAddonTotal) * quantity;
    const itemDiscount = Number(item.itemDiscountMinor || 0);
    if (!Number.isSafeInteger(lineGross) || !Number.isSafeInteger(itemDiscount) || itemDiscount < 0 || itemDiscount > lineGross) {
      throw new HttpError(409, 'Order item discount or line amount is invalid.');
    }
    const lineTotal = lineGross - itemDiscount;
    if (Number(item.unitPriceMinor) !== expectedUnitPrice ||
        Number(item.addonTotalMinor || 0) !== expectedAddonTotal ||
        Number(item.lineTotalMinor) !== lineTotal) {
      throw new HttpError(409, 'Order item prices no longer match the tenant menu. Refresh or recreate the order before payment.');
    }
    grossSubtotalMinor += lineGross;
    itemDiscountsMinor += itemDiscount;
  }

  const billDiscountMinor = Number(order.billDiscountMinor || 0);
  const netAfterItemDiscounts = grossSubtotalMinor - itemDiscountsMinor;
  if (!Number.isSafeInteger(grossSubtotalMinor) || !Number.isSafeInteger(itemDiscountsMinor) ||
      !Number.isSafeInteger(billDiscountMinor) || billDiscountMinor < 0 || billDiscountMinor > netAfterItemDiscounts) {
    throw new HttpError(409, 'Order discount totals are invalid.');
  }
  const taxableAmount = netAfterItemDiscounts - billDiscountMinor;
  const vatRateBps = Number(tenant.vatRateBps ?? 500);
  const serviceChargeBps = String(order.orderType || '') === 'DINE_IN' ? Number(tenant.serviceChargeBps ?? 500) : 0;
  if (!Number.isSafeInteger(vatRateBps) || vatRateBps < 0 || !Number.isSafeInteger(serviceChargeBps) || serviceChargeBps < 0) {
    throw new HttpError(409, 'Tenant tax configuration is invalid.');
  }
  const expectedTaxMinor = Math.round((taxableAmount * vatRateBps) / 10000);
  const expectedServiceChargeMinor = Math.round((taxableAmount * serviceChargeBps) / 10000);
  const expectedTotalMinor = taxableAmount + expectedTaxMinor + expectedServiceChargeMinor;
  if (!Number.isSafeInteger(expectedTaxMinor) || !Number.isSafeInteger(expectedServiceChargeMinor) || !Number.isSafeInteger(expectedTotalMinor)) {
    throw new HttpError(409, 'Recalculated order total exceeds safe integer limits.');
  }
  if (Number(order.subtotalMinor) !== grossSubtotalMinor ||
      Number(order.itemDiscountsMinor) !== itemDiscountsMinor ||
      Number(order.taxMinor) !== expectedTaxMinor ||
      Number(order.serviceChargeMinor) !== expectedServiceChargeMinor ||
      Number(order.totalMinor) !== expectedTotalMinor) {
    throw new HttpError(409, 'Order totals do not match the tenant menu and tax configuration. Refresh or recreate the order before payment.');
  }
}

/**
 * Authoritative health endpoint confirming runtime status without leaking secrets.
 */
export const health = onRequest({ cors: false }, (req, res) => {
  setCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (!DATABASE_ID) {
    res.status(503).json({ ok: false, error: 'FIRESTORE_DATABASE_ID is not configured for this environment.' });
    return;
  }
  res.status(200).json({
    ok: true,
    service: 'bugichugi-pos-settlement',
    databaseConfigured: Boolean(DATABASE_ID),
    bkashGatewayConfigured: Boolean(process.env.BKASH_APP_KEY && process.env.BKASH_APP_SECRET),
    nagadGatewayConfigured: Boolean(process.env.NAGAD_MERCHANT_ID && process.env.NAGAD_MERCHANT_PRIVATE_KEY),
    timestamp: new Date().toISOString(),
  });
});

/**
 * Server-authoritative POS payment settlement endpoint.
 * Verifies Firebase ID token (email_verified === true), checks active tenant membership & subscription,
 * enforces integer minor-unit math, guards against duplicate idempotencyKey & overpayment/closed orders,
 * writes immutable paymentLedger + settlementRequests + order update atomically, and awards loyalty once.
 */
export const settleOrderPayment = onRequest({ cors: false }, async (req, res) => {
  const originAllowed = setCorsHeaders(req, res);
  if (!originAllowed) {
    res.status(403).json({ error: 'Browser origin is not in ALLOWED_ORIGINS.' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }
  if (!DATABASE_ID) {
    res.status(503).json({ error: 'FIRESTORE_DATABASE_ID is not configured for this environment.' });
    return;
  }

  try {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      throw new HttpError(401, 'Missing Bearer Firebase ID token.');
    }

    const decoded = await getAuth().verifyIdToken(token, true);
    if (!decoded.email || decoded.email_verified !== true) {
      throw new HttpError(403, 'Verified Google Account email is required for payment settlement.');
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const tenantId = String(body.tenantId || '').trim();
    const orderId = String(body.orderId || '').trim();
    const idempotencyKey = String(body.idempotencyKey || '').trim();
    if (!/^[a-zA-Z0-9_-]{3,128}$/.test(tenantId) || !/^[a-zA-Z0-9_-]{3,128}$/.test(orderId)) {
      throw new HttpError(400, 'Valid tenantId and orderId are required.');
    }
    if (!/^[a-zA-Z0-9_-]{6,128}$/.test(idempotencyKey)) {
      throw new HttpError(400, 'Valid settlement idempotencyKey is required.');
    }

    const payments = validatePaymentArray(body.payments);
    const holdOpen = body.holdOpen === true;
    const requestFingerprint = crypto.createHash('sha256').update(JSON.stringify({ payments, holdOpen })).digest('hex');

    // Verify user identity & authorization strictly server-side
    const actorEmail = decoded.email.toLowerCase();
    const isSuperAdminEmail = actorEmail === SUPER_ADMIN_EMAIL;
    let isSuperAdmin = false;
    if (isSuperAdminEmail) {
      const adminSnap = await db.doc(`admins/${decoded.uid}`).get();
      isSuperAdmin = adminSnap.exists;
    }

    const tenantRef = db.doc(`tenants/${tenantId}`);
    const memberRef = db.doc(`tenants/${tenantId}/members/${decoded.uid}`);
    const orderRef = db.doc(`tenants/${tenantId}/orders/${orderId}`);
    const settlementReqRef = db.doc(`tenants/${tenantId}/settlementRequests/${idempotencyKey}`);
    const adminRef = db.doc(`admins/${decoded.uid}`);

    const [tenantSnap, memberSnap] = await Promise.all([tenantRef.get(), memberRef.get()]);
    if (!tenantSnap.exists) {
      throw new HttpError(404, 'Tenant workspace not found.');
    }

    const tenantData = tenantSnap.data()!;
    const trialEnd = typeof tenantData.trialEndDate === 'string' ? Date.parse(tenantData.trialEndDate) : NaN;
    const trialIsInvalidOrExpired = tenantData.subscriptionStatus === 'TRIAL' && (!Number.isFinite(trialEnd) || trialEnd <= Date.now());
    const effectiveSubStatus = trialIsInvalidOrExpired ? 'EXPIRED' : String(tenantData.subscriptionStatus || 'TRIAL');
    if (!['TRIAL', 'ACTIVE'].includes(effectiveSubStatus)) {
      throw new HttpError(403, `Workspace subscription is ${effectiveSubStatus}. Renew subscription before settling orders.`);
    }

    let actorName = String(decoded.name || actorEmail);
    let actorRole = 'CASHIER';

    if (isSuperAdmin) {
      actorRole = 'SUPER_ADMIN';
    } else {
      if (!memberSnap.exists) {
        throw new HttpError(403, 'User is not an authorized member of this tenant workspace.');
      }
      const member = memberSnap.data()!;
      if (member.isActive !== true) {
        throw new HttpError(403, 'User staff membership is inactive.');
      }
      actorRole = String(member.role || '');
      actorName = String(member.name || actorName);
      if (!['OWNER', 'MANAGER', 'CASHIER'].includes(actorRole)) {
        throw new HttpError(403, 'Only Owner, Manager, or Cashier roles may settle order payments.');
      }
    }

    const txResult = await db.runTransaction(async (tx) => {
      const [existingReqSnap, orderSnap, txTenantSnap, txMemberSnap, txAdminSnap] = await Promise.all([
        tx.get(settlementReqRef),
        tx.get(orderRef),
        tx.get(tenantRef),
        isSuperAdmin ? Promise.resolve(null) : tx.get(memberRef),
        isSuperAdmin ? tx.get(adminRef) : Promise.resolve(null),
      ]);
      if (!txTenantSnap.exists) throw new HttpError(404, 'Tenant workspace not found.');
      const currentTenant = txTenantSnap.data()!;
      if (isSuperAdmin && !txAdminSnap?.exists) throw new HttpError(403, 'Platform administrator authorization is no longer active.');
      const currentSubscription = String(currentTenant.subscriptionStatus || 'TRIAL');
      if (!['TRIAL', 'ACTIVE'].includes(currentSubscription)) {
        throw new HttpError(403, `Workspace subscription is ${currentSubscription}. Renew subscription before settling orders.`);
      }
      if (currentSubscription === 'TRIAL') {
        const currentTrialEnd = typeof currentTenant.trialEndDate === 'string' ? Date.parse(currentTenant.trialEndDate) : NaN;
        if (!Number.isFinite(currentTrialEnd) || currentTrialEnd <= Date.now()) {
          throw new HttpError(403, 'Workspace trial is expired or has no valid expiry date. Renew subscription before settling orders.');
        }
      }
      if (!isSuperAdmin) {
        if (!txMemberSnap?.exists) throw new HttpError(403, 'User is not an authorized member of this tenant workspace.');
        const currentMember = txMemberSnap.data()!;
        if (currentMember.isActive !== true || !['OWNER', 'MANAGER', 'CASHIER'].includes(String(currentMember.role || ''))) {
          throw new HttpError(403, 'Active Owner, Manager, or Cashier membership is required for payment settlement.');
        }
        actorRole = String(currentMember.role);
        actorName = String(currentMember.name || actorName);
      }
      if (!orderSnap.exists) {
        throw new HttpError(404, 'Order not found.');
      }
      const order = orderSnap.data()!;
      if (String(order.tenantId || '') !== tenantId || String(order.ownerUid || '') !== String(currentTenant.ownerUid || '')) {
        throw new HttpError(403, 'Order does not belong to the selected tenant workspace.');
      }

      // Replay protection: an idempotency key is bound to its original normalized payment payload.
      if (existingReqSnap.exists) {
        const prev = existingReqSnap.data()!;
        if (String(prev.orderId || '') !== orderId) {
          throw new HttpError(409, 'This idempotency key is already associated with a different order.');
        }
        if (String(prev.requestFingerprint || '') !== requestFingerprint) {
          throw new HttpError(409, 'This idempotency key was already used with a different payment request.');
        }
        return {
          ok: true,
          deduplicated: true,
          orderId,
          orderNumber: String(order.orderNumber || ''),
          status: String(prev.nextStatus || order.status) as 'OPEN' | 'PAID',
          paymentStatus: String(prev.nextPaymentStatus || order.paymentStatus || 'PAID') as 'UNPAID' | 'PARTIALLY_PAID' | 'PAID',
          paidMinor: Number(order.paidMinor || 0),
          changeMinor: Number(order.changeMinor || 0),
          verificationMode: 'AUTHORITATIVE_SERVER' as const,
          ledgerEntryIds: [] as string[],
        };
      }

      await assertOrderPricingMatchesCatalog(tx, tenantId, currentTenant as Record<string, unknown>, order as Record<string, unknown>);

      const currentStatus = String(order.status || 'OPEN');
      if (currentStatus === 'VOIDED' || currentStatus === 'REFUNDED') {
        throw new HttpError(409, `Cannot settle payments on a ${currentStatus} order.`);
      }
      if (currentStatus === 'PAID') {
        throw new HttpError(409, 'Order is already fully PAID.');
      }

      const totalMinor = Number(order.totalMinor);
      const existingPaidMinor = Number(order.paidMinor || 0);
      if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0 || !Number.isSafeInteger(existingPaidMinor) || existingPaidMinor < 0 || existingPaidMinor >= totalMinor) {
        throw new HttpError(409, 'Order balance is invalid or already settled. Refresh the order before retrying.');
      }
      const remainingDueMinor = totalMinor - existingPaidMinor;

      const nonCashTotal = payments.filter((p) => p.method !== 'CASH').reduce((s, p) => s + p.amountMinor, 0);
      const cashTotal = payments.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amountMinor, 0);
      if (nonCashTotal > remainingDueMinor) {
        throw new HttpError(
          400,
          `Digital/card tender (${nonCashTotal} minor) exceeds remaining balance due (${remainingDueMinor} minor).`
        );
      }

      const addedMinor = nonCashTotal + cashTotal;
      const nextPaidMinor = existingPaidMinor + addedMinor;
      if (!Number.isSafeInteger(addedMinor) || !Number.isSafeInteger(nextPaidMinor)) {
        throw new HttpError(400, 'Payment total exceeds safe integer limits.');
      }
      const remainingAfterNonCash = Math.max(0, remainingDueMinor - nonCashTotal);
      const nextChangeMinor = nextPaidMinor >= totalMinor ? Math.max(0, cashTotal - remainingAfterNonCash) : 0;
      // Never leave a fully funded order OPEN: it would have no remaining balance for a later close/settlement.
      const nextStatus: 'OPEN' | 'PAID' = nextPaidMinor >= totalMinor ? 'PAID' : 'OPEN';
      const nextPaymentStatus = nextStatus === 'PAID' ? 'PAID' : nextPaidMinor > 0 ? 'PARTIALLY_PAID' : 'UNPAID';

      const nowIso = new Date().toISOString();
      const existingPayments = Array.isArray(order.payments) ? [...order.payments] : [];
      const ledgerEntryIds: string[] = [];
      const ledgerWrites: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }> = [];
      let remainingToApply = remainingDueMinor;

      for (let i = 0; i < payments.length; i += 1) {
        const p = payments[i];
        const appliedMinor = Math.min(remainingToApply, p.amountMinor);
        remainingToApply = Math.max(0, remainingToApply - appliedMinor);
        const entryChangeMinor = Math.max(0, p.amountMinor - appliedMinor);

        // Counter & manual MFS/card entries via POS settle are strictly MANUAL_RECORDED until live gateway webhook verifies
        const verificationStatus = 'MANUAL_RECORDED';
        const payId = `pay_${crypto.randomUUID().slice(0, 12)}`;
        const ledgerId = `led_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        ledgerEntryIds.push(ledgerId);

        existingPayments.push({
          id: payId,
          method: p.method,
          amountMinor: p.amountMinor,
          reference: p.reference,
          isManualRecord: p.method !== 'CASH',
          verificationStatus,
          recordedByUid: decoded.uid,
          recordedByName: actorName.slice(0, 120),
          idempotencyKey,
          recordedAt: nowIso,
        });

        ledgerWrites.push({
          ref: db.doc(`tenants/${tenantId}/paymentLedger/${ledgerId}`),
          data: {
            id: ledgerId,
            tenantId,
            ownerUid: String(order.ownerUid || currentTenant.ownerUid || ''),
            memberUids: Array.isArray(order.memberUids) ? order.memberUids : [decoded.uid],
            orderId,
            orderNumber: String(order.orderNumber || ''),
            idempotencyKey,
            method: p.method,
            amountMinor: p.amountMinor,
            appliedMinor,
            changeMinor: entryChangeMinor,
            reference: p.reference,
            verificationStatus,
            recordedByUid: decoded.uid,
            recordedByName: actorName.slice(0, 120),
            source: 'CLOUD_FUNCTION',
            createdAt: FieldValue.serverTimestamp(),
          },
        });
      }

      // Firestore transactions require every read to complete before the first write.
      const customerId = order.customerId ? String(order.customerId) : null;
      const shouldAwardLoyalty = Boolean(customerId && nextStatus === 'PAID' && order.loyaltyAwarded !== true);
      let custSnap: DocumentSnapshot | null = null;
      if (shouldAwardLoyalty && customerId) {
        custSnap = await tx.get(db.doc(`tenants/${tenantId}/customers/${customerId}`));
      }
      const tableRef = nextStatus === 'PAID' && order.tableId
        ? db.doc(`tenants/${tenantId}/tables/${String(order.tableId)}`)
        : null;
      const tableSnap = tableRef ? await tx.get(tableRef) : null;
      if (tableRef && !tableSnap?.exists) {
        throw new HttpError(409, 'The order table no longer exists. Refresh the order before settling payment.');
      }
      if (tableRef && tableSnap?.exists) {
        const activeOrderId = String(tableSnap.data()?.activeOrderId || '');
        if (activeOrderId && activeOrderId !== orderId) {
          throw new HttpError(409, 'The table is now assigned to another order; payment settlement was stopped.');
        }
      }

      // All transaction reads are complete. Only now begin atomic writes.
      for (const entry of ledgerWrites) tx.set(entry.ref, entry.data);

      tx.update(orderRef, {
        payments: existingPayments,
        paidMinor: nextPaidMinor,
        changeMinor: nextChangeMinor,
        status: nextStatus,
        paymentStatus: nextPaymentStatus,
        loyaltyAwarded: Boolean(order.loyaltyAwarded) || shouldAwardLoyalty,
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(settlementReqRef, {
        id: idempotencyKey,
        tenantId,
        orderId,
        idempotencyKey,
        requestFingerprint,
        addedMinor,
        nextStatus,
        nextPaymentStatus,
        createdAt: FieldValue.serverTimestamp(),
      });

      if (tableRef) {
        tx.update(tableRef, {
          status: 'AVAILABLE',
          guestCount: 0,
          activeOrderId: null,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      if (shouldAwardLoyalty && customerId && custSnap?.exists) {
        const earnedPoints = Math.floor(totalMinor / 10000);
        tx.update(db.doc(`tenants/${tenantId}/customers/${customerId}`), {
          loyaltyPoints: Number(custSnap.data()?.loyaltyPoints || 0) + earnedPoints,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      const audId = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      tx.set(db.doc(`tenants/${tenantId}/auditLogs/${audId}`), {
        id: audId,
        tenantId,
        ownerUid: String(order.ownerUid || tenantData.ownerUid || ''),
        actorId: decoded.uid,
        actorName: actorName.slice(0, 120),
        actorRole,
        action: 'SETTLE_PAYMENT_SERVER',
        entityType: 'ORDER',
        entityId: orderId,
        details: `${String(order.orderNumber || orderId)} settled +${addedMinor} minor (${nextPaymentStatus}) · key ${idempotencyKey}`.slice(0, 500),
        createdAt: FieldValue.serverTimestamp(),
      });

      return {
        ok: true,
        deduplicated: false,
        orderId,
        orderNumber: String(order.orderNumber || ''),
        status: nextStatus,
        paymentStatus: nextPaymentStatus,
        paidMinor: nextPaidMinor,
        changeMinor: nextChangeMinor,
        verificationMode: 'AUTHORITATIVE_SERVER' as const,
        ledgerEntryIds,
      };
    });

    res.status(200).json(txResult);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Unexpected server settlement error.';
    res.status(500).json({ error: msg });
  }
});

/**
 * Webhook verification guard for future bKash Tokenized Checkout & Nagad Merchant API rollouts.
 * Strictly rejects requests unless merchant credentials/HMAC secret are provisioned in Cloud Functions secrets.
 */
export const paymentGatewayWebhook = onRequest({ cors: false }, (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const webhookSecret = process.env.PAYMENT_WEBHOOK_HMAC_SECRET || '';
  if (!webhookSecret) {
    res.status(501).json({
      error: 'Live bKash/Nagad merchant gateway credentials and HMAC webhook secrets are not yet provisioned.',
      verificationStatus: 'UNCONFIGURED',
    });
    return;
  }

  const signature = String(req.headers['x-bugichugi-signature'] || '');
  const rawBody = JSON.stringify(req.body || {});
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  res.status(202).json({
    ok: true,
    message: 'Webhook signature verified; connect merchant execute/query callback handler before activating live gateway.',
  });
});
