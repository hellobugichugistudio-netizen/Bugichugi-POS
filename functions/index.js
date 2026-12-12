const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp();

// BUGICHUGI POS uses a named Firestore database; do not silently fall back to (default).
const db = getFirestore(undefined, 'ai-studio-bugichugi-pos-6b357534-8802-4133-8384-6ccfd193f8fd');
const REGION = 'asia-south1';
const PAYMENT_METHODS = new Set(['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER']);

exports.settlePosOrder = onCall({ region: REGION }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in before settling an order.');
  if (request.auth.token.email_verified !== true) {
    throw new HttpsError('permission-denied', 'A verified account is required.');
  }

  const { tenantId, orderId, idempotencyKey, payments } = request.data || {};
  if (typeof tenantId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(tenantId) ||
      typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(orderId)) {
    throw new HttpsError('invalid-argument', 'A valid tenant and order are required.');
  }
  if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)) {
    throw new HttpsError('invalid-argument', 'A valid idempotency key is required.');
  }
  if (!Array.isArray(payments) || payments.length < 1 || payments.length > 10) {
    throw new HttpsError('invalid-argument', 'Submit between 1 and 10 payment entries.');
  }

  const normalized = payments.map((entry) => {
    const method = String(entry?.method || '');
    const amountMinor = entry?.amountMinor;
    if (!PAYMENT_METHODS.has(method)) throw new HttpsError('invalid-argument', 'Unsupported payment method.');
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new HttpsError('invalid-argument', 'Payment amounts must be positive safe integers in minor currency units.');
    }
    return {
      method,
      amountMinor,
      reference: String(entry?.reference || 'MANUAL-SETTLE').trim().slice(0, 100),
    };
  });
  const amount = normalized.reduce((sum, entry) => sum + entry.amountMinor, 0);
  if (!Number.isSafeInteger(amount)) throw new HttpsError('invalid-argument', 'Payment total is invalid.');

  const tenantRef = db.doc(`tenants/${tenantId}`);
  const memberRef = tenantRef.collection('members').doc(request.auth.uid);
  const orderRef = tenantRef.collection('orders').doc(orderId);
  const requestRef = tenantRef.collection('settlementRequests').doc(idempotencyKey);

  return db.runTransaction(async (tx) => {
    const [tenantSnap, memberSnap, orderSnap, requestSnap] = await Promise.all([
      tx.get(tenantRef), tx.get(memberRef), tx.get(orderRef), tx.get(requestRef),
    ]);
    if (!tenantSnap.exists || !memberSnap.exists || !orderSnap.exists) {
      throw new HttpsError('not-found', 'Tenant, membership, or order was not found.');
    }
    const tenant = tenantSnap.data();
    const member = memberSnap.data();
    const order = orderSnap.data();
    if (member.isActive !== true || !['OWNER', 'MANAGER', 'CASHIER'].includes(member.role) ||
        !['TRIAL', 'ACTIVE'].includes(tenant.subscriptionStatus)) {
      throw new HttpsError('permission-denied', 'Your active tenant role cannot settle payments.');
    }
    if (order.tenantId !== tenantId) throw new HttpsError('permission-denied', 'Order tenant mismatch.');

    if (requestSnap.exists) {
      const prior = requestSnap.data();
      if (prior.orderId !== orderId || prior.actorUid !== request.auth.uid) {
        throw new HttpsError('already-exists', 'This idempotency key was already used for another request.');
      }
      return { ...prior.result, deduplicated: true };
    }

    const total = order.totalMinor;
    const paid = Number(order.paidMinor || 0);
    if (!Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(paid) || paid < 0 || paid >= total ||
        ['PAID', 'VOIDED', 'REFUNDED'].includes(String(order.status || ''))) {
      throw new HttpsError('failed-precondition', 'Order is closed or its balance is invalid.');
    }
    const outstanding = total - paid;
    if (amount > outstanding) throw new HttpsError('invalid-argument', 'Payment exceeds the outstanding balance.');

    const now = FieldValue.serverTimestamp();
    const nextPaid = paid + amount;
    const paymentStatus = nextPaid === total ? 'PAID' : 'PARTIALLY_PAID';
    const nextStatus = paymentStatus === 'PAID' ? 'PAID' : 'OPEN';
    const ledgerRefs = normalized.map((_, index) =>
      tenantRef.collection('payments').doc(`${idempotencyKey}_${index}`)
    );
    let tableRef = null;
    let tableSnap = null;
    if (nextStatus === 'PAID' && order.tableId) {
      tableRef = tenantRef.collection('tables').doc(String(order.tableId));
      tableSnap = await tx.get(tableRef);
    }
    let customerRef = null;
    let customerSnap = null;
    if (nextStatus === 'PAID' && order.customerId) {
      customerRef = tenantRef.collection('customers').doc(String(order.customerId));
      customerSnap = await tx.get(customerRef);
    }

    const ledgerEntries = normalized.map((entry, index) => ({
      id: ledgerRefs[index].id,
      tenantId, orderId, orderNumber: String(order.orderNumber || ''),
      actorUid: request.auth.uid, actorRole: member.role,
      method: entry.method, amountMinor: entry.amountMinor, reference: entry.reference,
      verificationStatus: 'MANUAL_RECORDED',
      idempotencyKey, sequence: index, recordedAt: now,
    }));
    const result = {
      ok: true, status: nextStatus, paymentStatus, paidMinor: nextPaid,
      changeMinor: 0, ledgerPaymentIds: ledgerEntries.map((entry) => entry.id),
    };

    ledgerRefs.forEach((ref, index) => tx.create(ref, ledgerEntries[index]));
    tx.create(requestRef, {
      tenantId, orderId, actorUid: request.auth.uid, idempotencyKey,
      amountMinor: amount, result, createdAt: now,
    });
    tx.update(orderRef, {
      payments: [...(Array.isArray(order.payments) ? order.payments : []), ...ledgerEntries.map((entry) => ({
        id: entry.id, method: entry.method, amountMinor: entry.amountMinor,
        reference: entry.reference, isManualRecord: entry.method !== 'CASH',
        verificationStatus: 'MANUAL_RECORDED', recordedAt: new Date().toISOString(),
      }))],
      paidMinor: nextPaid, changeMinor: 0, status: nextStatus,
      paymentStatus, updatedAt: now,
    });
    if (tableRef && tableSnap?.exists) {
      tx.update(tableRef, {
        status: 'AVAILABLE', guestCount: 0, activeOrderId: null, updatedAt: now,
      });
    }
    if (customerRef && customerSnap?.exists) {
      const customer = customerSnap.data();
      const earnedPoints = Math.floor(total / 10000);
      tx.update(customerRef, {
        loyaltyPoints: Number(customer.loyaltyPoints || 0) + earnedPoints,
        updatedAt: now,
      });
    }
    return result;
  });
});
