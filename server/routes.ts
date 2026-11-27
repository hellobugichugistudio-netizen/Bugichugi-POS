import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { db, hashPassword, verifyPassword, seedTenantRestaurantData } from './db.ts';
import {
  requireAuth,
  requireRole,
  resolveTenantScope,
  signSessionToken,
  recordAuditLog,
  isClaimCodeRequired,
  verifyAdminClaimCode,
  type AuthenticatedRequest,
  type SessionPayload,
} from './auth.ts';

const authRateBuckets = new Map<string, number[]>();

function isRateLimited(bucketKey: string, maxAttempts: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = authRateBuckets.get(bucketKey) || [];
  const recent = existing.filter((ts) => now - ts < windowMs);
  if (recent.length >= maxAttempts) {
    authRateBuckets.set(bucketKey, recent);
    return true;
  }
  recent.push(now);
  authRateBuckets.set(bucketKey, recent);
  return false;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function hydrateTenant(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    ownerName: String(row.owner_name),
    email: String(row.email),
    phone: String(row.phone),
    industryId: String(row.industry_id),
    address: String(row.address),
    currency: String(row.currency),
    planId: String(row.plan_id),
    billingCycle: String(row.billing_cycle),
    subscriptionStatus: String(row.subscription_status),
    trialStartDate: String(row.trial_start_date),
    trialEndDate: String(row.trial_end_date),
    renewalDate: String(row.renewal_date),
    vatRateBps: Number(row.vat_rate_bps),
    serviceChargeBps: Number(row.service_charge_bps),
    isDemoTenant: Boolean(row.is_demo_tenant),
    createdAt: String(row.created_at),
  };
}

function hydrateOrders(tenantId: string) {
  const orderRows = db
    .prepare('SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 250')
    .all(tenantId) as Array<Record<string, unknown>>;

  const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  const getPayments = db.prepare('SELECT * FROM order_payments WHERE order_id = ?');

  return orderRows.map((o) => {
    const items = (getItems.all(String(o.id)) as Array<Record<string, unknown>>).map((it) => ({
      id: String(it.id),
      productId: String(it.product_id),
      productName: String(it.product_name),
      quantity: Number(it.quantity),
      unitPriceMinor: Number(it.unit_price_minor),
      variationName: it.variation_name ? String(it.variation_name) : undefined,
      addonNames: safeJsonParse<string[]>(String(it.addon_names_json || '[]'), []),
      addonTotalMinor: Number(it.addon_total_minor),
      itemDiscountMinor: Number(it.item_discount_minor),
      lineTotalMinor: Number(it.line_total_minor),
      costEstimateMinor: Number(it.cost_estimate_minor),
      notes: it.notes ? String(it.notes) : undefined,
    }));

    const payments = (getPayments.all(String(o.id)) as Array<Record<string, unknown>>).map((p) => ({
      id: String(p.id),
      method: String(p.method),
      amountMinor: Number(p.amount_minor),
      reference: String(p.reference || ''),
      isManualDemoRecord: Boolean(p.is_manual_demo_record),
      recordedAt: String(p.recorded_at),
    }));

    return {
      id: String(o.id),
      clientUuid: String(o.client_uuid),
      orderNumber: String(o.order_number),
      tenantId: String(o.tenant_id),
      orderType: String(o.order_type),
      tableId: o.table_id ? String(o.table_id) : null,
      tableNumber: o.table_number ? String(o.table_number) : null,
      guestCount: Number(o.guest_count),
      customerId: o.customer_id ? String(o.customer_id) : null,
      customerName: o.customer_name ? String(o.customer_name) : null,
      staffId: String(o.staff_id),
      staffName: String(o.staff_name),
      items,
      subtotalMinor: Number(o.subtotal_minor),
      itemDiscountsMinor: Number(o.item_discounts_minor),
      billDiscountMinor: Number(o.bill_discount_minor),
      taxMinor: Number(o.tax_minor),
      serviceChargeMinor: Number(o.service_charge_minor),
      totalMinor: Number(o.total_minor),
      paidMinor: Number(o.paid_minor),
      changeMinor: Number(o.change_minor),
      payments,
      status: String(o.status),
      kitchenStatus: String(o.kitchen_status),
      priority: String(o.priority),
      notes: String(o.notes || ''),
      stockDeducted: Boolean(o.stock_deducted),
      stockReversed: Boolean(o.stock_reversed),
      syncState: 'SYNCED',
      createdAt: String(o.created_at),
      updatedAt: String(o.updated_at),
    };
  });
}

function hydrateTenantSnapshot(tenantId: string) {
  const tenantRow = db.prepare('SELECT * FROM tenants WHERE id = ?').get(tenantId) as Record<string, unknown> | undefined;
  if (!tenantRow) return null;

  const categories = (
    db.prepare('SELECT * FROM menu_categories WHERE tenant_id = ? ORDER BY sort_order ASC').all(tenantId) as Array<Record<string, unknown>>
  ).map((c) => ({
    id: String(c.id),
    tenantId: String(c.tenant_id),
    name: String(c.name),
    sortOrder: Number(c.sort_order),
    isActive: Boolean(c.is_active),
  }));

  const ingredients = (
    db.prepare('SELECT * FROM ingredients WHERE tenant_id = ? ORDER BY name ASC').all(tenantId) as Array<Record<string, unknown>>
  ).map((i) => ({
    id: String(i.id),
    tenantId: String(i.tenant_id),
    name: String(i.name),
    unit: String(i.unit),
    currentStock: Number(i.current_stock),
    minStockLevel: Number(i.min_stock_level),
    costPerUnitMinor: Number(i.cost_per_unit_minor),
    updatedAt: String(i.updated_at),
  }));

  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const recipeRows = db.prepare('SELECT * FROM recipes WHERE tenant_id = ?').all(tenantId) as Array<Record<string, unknown>>;

  const products = (
    db.prepare('SELECT * FROM menu_products WHERE tenant_id = ? ORDER BY name ASC').all(tenantId) as Array<Record<string, unknown>>
  ).map((p) => {
    const prodRecipes = recipeRows
      .filter((r) => String(r.product_id) === String(p.id))
      .map((r) => {
        const ing = ingMap.get(String(r.ingredient_id));
        return {
          ingredientId: String(r.ingredient_id),
          ingredientName: ing?.name || 'Ingredient',
          unit: ing?.unit || 'unit',
          quantity: Number(r.quantity),
        };
      });
    return {
      id: String(p.id),
      tenantId: String(p.tenant_id),
      categoryId: String(p.category_id),
      name: String(p.name),
      description: String(p.description || ''),
      sku: String(p.sku || ''),
      regularPriceMinor: Number(p.regular_price_minor),
      sellingPriceMinor: Number(p.selling_price_minor),
      costPriceMinor: Number(p.cost_price_minor),
      variations: safeJsonParse(String(p.variations_json || '[]'), []),
      addons: safeJsonParse(String(p.addons_json || '[]'), []),
      recipe: prodRecipes,
      isAvailable: Boolean(p.is_available),
      isArchived: Boolean(p.is_archived),
      imageUrl: p.image_url ? String(p.image_url) : undefined,
    };
  });

  const tables = (
    db.prepare('SELECT * FROM restaurant_tables WHERE tenant_id = ? ORDER BY table_number ASC').all(tenantId) as Array<Record<string, unknown>>
  ).map((t) => ({
    id: String(t.id),
    tenantId: String(t.tenant_id),
    tableNumber: String(t.table_number),
    section: String(t.section),
    capacity: Number(t.capacity),
    status: String(t.status),
    guestCount: Number(t.guest_count),
    activeOrderId: t.active_order_id ? String(t.active_order_id) : null,
    reservationName: t.reservation_name ? String(t.reservation_name) : undefined,
    reservationTime: t.reservation_time ? String(t.reservation_time) : undefined,
  }));

  const orders = hydrateOrders(tenantId);

  const movements = (
    db
      .prepare('SELECT * FROM inventory_movements WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 150')
      .all(tenantId) as Array<Record<string, unknown>>
  ).map((m) => ({
    id: String(m.id),
    tenantId: String(m.tenant_id),
    ingredientId: String(m.ingredient_id),
    ingredientName: String(m.ingredient_name),
    type: String(m.type),
    quantityDelta: Number(m.quantity_delta),
    unit: String(m.unit),
    referenceId: String(m.reference_id),
    reason: String(m.reason),
    createdBy: String(m.created_by),
    createdAt: String(m.created_at),
  }));

  const suppliers = (
    db.prepare('SELECT * FROM suppliers WHERE tenant_id = ? ORDER BY name ASC').all(tenantId) as Array<Record<string, unknown>>
  ).map((s) => ({
    id: String(s.id),
    tenantId: String(s.tenant_id),
    name: String(s.name),
    contactPerson: String(s.contact_person),
    phone: String(s.phone),
    email: String(s.email || ''),
    address: String(s.address || ''),
    outstandingBalanceMinor: Number(s.outstanding_balance_minor),
  }));

  const purchaseOrders = (
    db.prepare('SELECT * FROM purchase_orders WHERE tenant_id = ? ORDER BY created_at DESC').all(tenantId) as Array<Record<string, unknown>>
  ).map((po) => ({
    id: String(po.id),
    poNumber: String(po.po_number),
    tenantId: String(po.tenant_id),
    supplierId: String(po.supplier_id),
    supplierName: String(po.supplier_name),
    items: safeJsonParse(String(po.items_json || '[]'), []),
    totalMinor: Number(po.total_minor),
    paidMinor: Number(po.paid_minor),
    status: String(po.status),
    createdAt: String(po.created_at),
    receivedAt: po.received_at ? String(po.received_at) : undefined,
  }));

  const customers = (
    db.prepare('SELECT * FROM customers WHERE tenant_id = ? ORDER BY created_at DESC').all(tenantId) as Array<Record<string, unknown>>
  ).map((c) => ({
    id: String(c.id),
    tenantId: String(c.tenant_id),
    name: String(c.name),
    phone: String(c.phone),
    email: String(c.email || ''),
    notes: String(c.notes || ''),
    loyaltyPoints: Number(c.loyalty_points),
    segment: String(c.segment),
    createdAt: String(c.created_at),
  }));

  const staff = (
    db.prepare('SELECT * FROM staff_members WHERE tenant_id = ? ORDER BY name ASC').all(tenantId) as Array<Record<string, unknown>>
  ).map((s) => ({
    id: String(s.id),
    tenantId: String(s.tenant_id),
    name: String(s.name),
    email: String(s.email),
    phone: String(s.phone),
    role: String(s.role),
    isActive: Boolean(s.is_active),
    shift: String(s.shift),
    todayAttendance: String(s.today_attendance),
    createdAt: String(s.created_at),
  }));

  const expenses = (
    db.prepare('SELECT * FROM expenses WHERE tenant_id = ? ORDER BY incurred_at DESC').all(tenantId) as Array<Record<string, unknown>>
  ).map((e) => ({
    id: String(e.id),
    tenantId: String(e.tenant_id),
    category: String(e.category),
    title: String(e.title),
    amountMinor: Number(e.amount_minor),
    notes: String(e.notes || ''),
    recordedBy: String(e.recorded_by),
    incurredAt: String(e.incurred_at),
  }));

  const auditLogs = (
    db.prepare('SELECT * FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100').all(tenantId) as Array<Record<string, unknown>>
  ).map((a) => ({
    id: String(a.id),
    tenantId: a.tenant_id ? String(a.tenant_id) : null,
    actorId: String(a.actor_id),
    actorName: String(a.actor_name),
    actorRole: String(a.actor_role),
    action: String(a.action),
    entityType: String(a.entity_type),
    entityId: String(a.entity_id),
    details: String(a.details),
    createdAt: String(a.created_at),
  }));

  return {
    tenant: hydrateTenant(tenantRow),
    categories,
    products,
    tables,
    orders,
    ingredients,
    movements,
    suppliers,
    purchaseOrders,
    customers,
    staff,
    expenses,
    auditLogs,
  };
}

function processOrderCreation(
  tenantId: string,
  session: SessionPayload,
  body: Record<string, unknown>
): { status: number; payload: Record<string, unknown> } {
  const clientUuid = typeof body.clientUuid === 'string' && body.clientUuid.trim() ? body.clientUuid.trim() : crypto.randomUUID();
  const idempotencyKey = `${tenantId}:ORDER:${clientUuid}`;

  // Check idempotency key FIRST before touching stock or orders
  const existingKey = db.prepare('SELECT response_json FROM idempotency_keys WHERE key = ?').get(idempotencyKey) as
    | { response_json: string }
    | undefined;
  if (existingKey) {
    return {
      status: 200,
      payload: { ...JSON.parse(existingKey.response_json), deduplicated: true },
    };
  }

  const tenantRow = db.prepare('SELECT * FROM tenants WHERE id = ?').get(tenantId) as Record<string, unknown> | undefined;
  if (!tenantRow) {
    return { status: 404, payload: { error: 'Tenant not found.' } };
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    return { status: 400, payload: { error: 'Order must contain at least one item.' } };
  }

  const orderType = ['DINE_IN', 'TAKEAWAY', 'DELIVERY'].includes(String(body.orderType))
    ? String(body.orderType)
    : 'DINE_IN';
  const tableId = typeof body.tableId === 'string' && body.tableId ? body.tableId : null;
  const guestCount = Math.max(1, Math.min(50, Number(body.guestCount) || 1));
  const customerId = typeof body.customerId === 'string' && body.customerId ? body.customerId : null;
  const billDiscountMinor = Math.max(0, Math.round(Number(body.billDiscountMinor) || 0));
  const notes = typeof body.notes === 'string' ? body.notes.slice(0, 500) : '';
  const priority = body.priority === 'HIGH' ? 'HIGH' : 'NORMAL';
  const rawPayments = Array.isArray(body.payments) ? body.payments : [];
  const holdOpen = Boolean(body.holdOpen);

  const vatRateBps = Number(tenantRow.vat_rate_bps);
  const serviceChargeBps = orderType === 'DINE_IN' ? Number(tenantRow.service_charge_bps) : 0;

  db.exec('BEGIN IMMEDIATE;');
  try {
    // Double-check inside lock
    const lockKey = db.prepare('SELECT response_json FROM idempotency_keys WHERE key = ?').get(idempotencyKey) as
      | { response_json: string }
      | undefined;
    if (lockKey) {
      db.exec('ROLLBACK;');
      return { status: 200, payload: { ...JSON.parse(lockKey.response_json), deduplicated: true } };
    }

    const nowIso = typeof body.createdAt === 'string' && body.createdAt ? body.createdAt : new Date().toISOString();
    const orderId = `ord_${crypto.randomUUID()}`;
    const orderCount = (db.prepare('SELECT COUNT(*) as c FROM orders WHERE tenant_id = ?').get(tenantId) as { c: number }).c;
    const orderNumber = `ORD-${1041 + orderCount + 1}`;

    let tableNumber: string | null = null;
    if (tableId) {
      const tbl = db.prepare('SELECT table_number FROM restaurant_tables WHERE id = ? AND tenant_id = ?').get(tableId, tenantId) as
        | { table_number: string }
        | undefined;
      if (tbl) tableNumber = tbl.table_number;
    }

    let customerName: string | null = null;
    if (customerId) {
      const cust = db.prepare('SELECT name FROM customers WHERE id = ? AND tenant_id = ?').get(customerId, tenantId) as
        | { name: string }
        | undefined;
      if (cust) customerName = cust.name;
    }

    let grossSubtotalMinor = 0;
    let itemDiscountsMinor = 0;

    const preparedItems: Array<{
      id: string;
      productId: string;
      productName: string;
      quantity: number;
      unitPriceMinor: number;
      variationName: string;
      addonNames: string[];
      addonTotalMinor: number;
      itemDiscountMinor: number;
      lineTotalMinor: number;
      costEstimateMinor: number;
      notes: string;
    }> = [];

    const ingredientDeductions = new Map<string, number>();

    for (const rawItem of rawItems as Array<Record<string, unknown>>) {
      const productId = String(rawItem.productId || '');
      const qty = Math.max(1, Math.floor(Number(rawItem.quantity) || 1));
      const prod = db
        .prepare('SELECT * FROM menu_products WHERE id = ? AND tenant_id = ?')
        .get(productId, tenantId) as Record<string, unknown> | undefined;
      if (!prod) {
        db.exec('ROLLBACK;');
        return { status: 400, payload: { error: `Menu item ${productId} not found for this tenant.` } };
      }

      const variations = safeJsonParse<Array<{ id: string; name: string; priceDeltaMinor: number }>>(String(prod.variations_json || '[]'), []);
      const addons = safeJsonParse<Array<{ id: string; name: string; priceMinor: number }>>(String(prod.addons_json || '[]'), []);

      const requestedVarName = typeof rawItem.variationName === 'string' ? rawItem.variationName : '';
      const matchedVar = variations.find((v) => v.name === requestedVarName);
      const unitPriceMinor = Number(prod.selling_price_minor) + (matchedVar ? matchedVar.priceDeltaMinor : 0);

      const requestedAddonNames = Array.isArray(rawItem.addonNames) ? rawItem.addonNames.map(String) : [];
      let addonTotalMinor = 0;
      const validAddonNames: string[] = [];
      for (const aName of requestedAddonNames) {
        const matchedAddon = addons.find((a) => a.name === aName);
        if (matchedAddon) {
          addonTotalMinor += matchedAddon.priceMinor;
          validAddonNames.push(matchedAddon.name);
        }
      }

      const lineGross = (unitPriceMinor + addonTotalMinor) * qty;
      const itemDiscountMinor = Math.min(lineGross, Math.max(0, Math.round(Number(rawItem.itemDiscountMinor) || 0)));
      const lineTotalMinor = lineGross - itemDiscountMinor;
      const costEstimateMinor = Number(prod.cost_price_minor) * qty;

      grossSubtotalMinor += lineGross;
      itemDiscountsMinor += itemDiscountMinor;

      preparedItems.push({
        id: `oit_${crypto.randomUUID()}`,
        productId,
        productName: String(prod.name),
        quantity: qty,
        unitPriceMinor,
        variationName: matchedVar ? matchedVar.name : 'Standard',
        addonNames: validAddonNames,
        addonTotalMinor,
        itemDiscountMinor,
        lineTotalMinor,
        costEstimateMinor,
        notes: typeof rawItem.notes === 'string' ? rawItem.notes.slice(0, 200) : '',
      });

      // Accumulate recipe deductions
      const prodRecipes = db
        .prepare('SELECT ingredient_id, quantity FROM recipes WHERE product_id = ? AND tenant_id = ?')
        .all(productId, tenantId) as Array<{ ingredient_id: string; quantity: number }>;
      for (const r of prodRecipes) {
        const prev = ingredientDeductions.get(r.ingredient_id) || 0;
        ingredientDeductions.set(r.ingredient_id, prev + r.quantity * qty);
      }
    }

    const netAfterItemDiscounts = Math.max(0, grossSubtotalMinor - itemDiscountsMinor);
    const clampedBillDiscount = Math.min(netAfterItemDiscounts, billDiscountMinor);
    const taxableAmount = Math.max(0, netAfterItemDiscounts - clampedBillDiscount);
    const serviceChargeMinor = Math.round((taxableAmount * serviceChargeBps) / 10000);
    const taxMinor = Math.round((taxableAmount * vatRateBps) / 10000);
    const totalMinor = taxableAmount + serviceChargeMinor + taxMinor;

    const validPayments: Array<{ id: string; method: string; amountMinor: number; reference: string; recordedAt: string }> = [];
    let paidMinor = 0;
    for (const rp of rawPayments as Array<Record<string, unknown>>) {
      const amt = Math.max(0, Math.round(Number(rp.amountMinor) || 0));
      if (amt <= 0) continue;
      const method = ['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'].includes(String(rp.method))
        ? String(rp.method)
        : 'CASH';
      paidMinor += amt;
      validPayments.push({
        id: `pay_${crypto.randomUUID()}`,
        method,
        amountMinor: amt,
        reference: typeof rp.reference === 'string' ? rp.reference.slice(0, 100) : `DEMO-${method}`,
        recordedAt: nowIso,
      });
    }

    const orderStatus = !holdOpen && paidMinor >= totalMinor ? 'PAID' : 'OPEN';
    const changeMinor = orderStatus === 'PAID' ? Math.max(0, paidMinor - totalMinor) : 0;

    // Deduct recipe ingredients atomically (preventing negative stock conflict if offline stale, we clamp or record conflict note)
    const warnings: string[] = [];
    const updateStockStmt = db.prepare('UPDATE ingredients SET current_stock = ?, updated_at = ? WHERE id = ? AND tenant_id = ?');
    const insertMoveStmt = db.prepare(`
      INSERT INTO inventory_movements (id, tenant_id, ingredient_id, ingredient_name, type, quantity_delta, unit, reference_id, reason, created_by, created_at)
      VALUES (?, ?, ?, ?, 'ORDER_DEDUCTION', ?, ?, ?, ?, ?, ?)
    `);

    for (const [ingId, deductQty] of ingredientDeductions.entries()) {
      const ing = db
        .prepare('SELECT id, name, unit, current_stock FROM ingredients WHERE id = ? AND tenant_id = ?')
        .get(ingId, tenantId) as { id: string; name: string; unit: string; current_stock: number } | undefined;
      if (ing) {
        const nextStock = Number((ing.current_stock - deductQty).toFixed(3));
        if (nextStock < 0) {
          warnings.push(`Inventory conflict on ${ing.name}: deducted ${deductQty} ${ing.unit} below zero (${nextStock}).`);
        }
        updateStockStmt.run(Math.max(0, nextStock), nowIso, ingId, tenantId);
        insertMoveStmt.run(
          `mov_${crypto.randomUUID()}`,
          tenantId,
          ingId,
          ing.name,
          -deductQty,
          ing.unit,
          orderNumber,
          `Auto recipe deduction for ${orderNumber}`,
          session.name,
          nowIso
        );
      }
    }

    db.prepare(`
      INSERT INTO orders (id, client_uuid, order_number, tenant_id, order_type, table_id, table_number, guest_count, customer_id, customer_name, staff_id, staff_name, subtotal_minor, item_discounts_minor, bill_discount_minor, tax_minor, service_charge_minor, total_minor, paid_minor, change_minor, status, kitchen_status, priority, notes, stock_deducted, stock_reversed, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, 1, 0, ?, ?)
    `).run(
      orderId,
      clientUuid,
      orderNumber,
      tenantId,
      orderType,
      tableId,
      tableNumber,
      guestCount,
      customerId,
      customerName,
      session.userId,
      session.name,
      grossSubtotalMinor,
      itemDiscountsMinor,
      clampedBillDiscount,
      taxMinor,
      serviceChargeMinor,
      totalMinor,
      paidMinor,
      changeMinor,
      orderStatus,
      priority,
      notes,
      nowIso,
      nowIso
    );

    const insItem = db.prepare(`
      INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price_minor, variation_name, addon_names_json, addon_total_minor, item_discount_minor, line_total_minor, cost_estimate_minor, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const it of preparedItems) {
      insItem.run(
        it.id,
        orderId,
        it.productId,
        it.productName,
        it.quantity,
        it.unitPriceMinor,
        it.variationName,
        JSON.stringify(it.addonNames),
        it.addonTotalMinor,
        it.itemDiscountMinor,
        it.lineTotalMinor,
        it.costEstimateMinor,
        it.notes
      );
    }

    const insPay = db.prepare(`
      INSERT INTO order_payments (id, order_id, method, amount_minor, reference, is_manual_demo_record, recorded_at)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `);
    for (const pay of validPayments) {
      insPay.run(pay.id, orderId, pay.method, pay.amountMinor, pay.reference, pay.recordedAt);
    }

    if (tableId && orderType === 'DINE_IN') {
      const nextTableStatus = orderStatus === 'PAID' ? 'AVAILABLE' : 'OCCUPIED';
      const nextActiveOrder = orderStatus === 'PAID' ? null : orderId;
      const nextGuests = orderStatus === 'PAID' ? 0 : guestCount;
      db.prepare('UPDATE restaurant_tables SET status = ?, guest_count = ?, active_order_id = ? WHERE id = ? AND tenant_id = ?').run(
        nextTableStatus,
        nextGuests,
        nextActiveOrder,
        tableId,
        tenantId
      );
    }

    if (customerId && orderStatus === 'PAID') {
      const earnedPoints = Math.floor(totalMinor / 10000); // 1 point per ৳100
      db.prepare('UPDATE customers SET loyalty_points = loyalty_points + ? WHERE id = ? AND tenant_id = ?').run(
        earnedPoints,
        customerId,
        tenantId
      );
    }

    recordAuditLog({
      tenantId,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
      action: 'CREATE_ORDER',
      entityType: 'ORDER',
      entityId: orderId,
      details: `${orderNumber} (${orderType}) · Total ${totalMinor} minor · ${warnings.length ? warnings.join(' ') : 'OK'}`,
    });

    const responseObj = {
      orderId,
      clientUuid,
      orderNumber,
      status: orderStatus,
      totalMinor,
      warnings,
      syncedAt: new Date().toISOString(),
    };

    db.prepare('INSERT INTO idempotency_keys (key, tenant_id, response_json, created_at) VALUES (?, ?, ?, ?)').run(
      idempotencyKey,
      tenantId,
      JSON.stringify(responseObj),
      new Date().toISOString()
    );

    db.exec('COMMIT;');
    return { status: 201, payload: responseObj };
  } catch (err) {
    db.exec('ROLLBACK;');
    const msg = err instanceof Error ? err.message : 'Order creation failed.';
    return { status: 500, payload: { error: msg } };
  }
}

export function createApiRouter(): Router {
  const router = Router();

  // Health & Public Data
  router.get('/health', (_req, res) => {
    const nonDemoAdmins = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'SUPER_ADMIN' AND is_demo_user = 0").get() as { c: number };
    res.json({
      ok: true,
      backendConnected: true,
      hasClaimedAdmin: nonDemoAdmins.c > 0,
      requiresClaimCode: isClaimCodeRequired(),
      sessionSecretConfigured: Boolean(process.env.SESSION_SECRET?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/public/catalog', (_req, res) => {
    const products = (db.prepare('SELECT * FROM saas_products ORDER BY index_number ASC').all() as Array<Record<string, unknown>>).map((p) => ({
      id: String(p.id),
      code: String(p.code),
      indexNumber: String(p.index_number),
      name: String(p.name),
      tagline: String(p.tagline),
      description: String(p.description),
      status: String(p.status),
      isEnabled: Boolean(p.is_enabled),
      features: safeJsonParse<string[]>(String(p.features_json), []),
      plannedCapabilities: safeJsonParse<string[]>(String(p.planned_capabilities_json), []),
    }));

    const plans = (db.prepare('SELECT * FROM subscription_plans').all() as Array<Record<string, unknown>>).map((pl) => ({
      id: String(pl.id),
      name: String(pl.name),
      audience: String(pl.audience),
      monthlyPriceMinor: pl.monthly_price_minor === null ? null : Number(pl.monthly_price_minor),
      features: safeJsonParse<string[]>(String(pl.features_json), []),
      limits: safeJsonParse<Record<string, string>>(String(pl.limits_json), {}),
    }));

    const settingsRow = db.prepare("SELECT * FROM platform_settings WHERE id = 'default'").get() as Record<string, unknown>;
    const settings = {
      annualDiscountPercent: Number(settingsRow.annual_discount_percent),
      annualDiscountLabel: String(settingsRow.annual_discount_label),
      defaultTrialDays: Number(settingsRow.default_trial_days),
      maintenanceMode: Boolean(settingsRow.maintenance_mode),
      supportEmail: String(settingsRow.support_email),
    };

    res.json({ products, plans, settings });
  });

  router.post('/public/contact', (req, res) => {
    const { name, email, phone, company, topic, message } = req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.includes('@') || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Valid name, email, and message are required.' });
      return;
    }
    const id = `inq_${crypto.randomUUID()}`;
    db.prepare(`
      INSERT INTO contact_inquiries (id, name, email, phone, company, topic, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      name.trim().slice(0, 120),
      email.trim().slice(0, 160),
      typeof phone === 'string' ? phone.trim().slice(0, 40) : '',
      typeof company === 'string' ? company.trim().slice(0, 160) : '',
      typeof topic === 'string' ? topic.trim().slice(0, 80) : 'General Inquiry',
      message.trim().slice(0, 2000),
      new Date().toISOString()
    );
    res.status(201).json({ ok: true, inquiryId: id, message: 'Inquiry recorded. Bugichugi Studio will reply via hello.bugichugistudio@gmail.com.' });
  });

  // Authentication Routes
  router.post('/auth/demo-session', (req, res) => {
    const requestedRole = String(req.body?.role || 'OWNER') as SessionPayload['role'];
    const validRoles: SessionPayload['role'][] = ['SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'];
    if (!validRoles.includes(requestedRole)) {
      res.status(400).json({ error: 'Invalid demo role requested.' });
      return;
    }

    const demoNames: Record<SessionPayload['role'], { id: string; email: string; name: string }> = {
      SUPER_ADMIN: { id: 'usr_demo_superadmin', email: 'superadmin.demo@bugichugistudio.com', name: 'Super Admin (Demo Sandbox)' },
      OWNER: { id: 'usr_demo_owner', email: 'owner@demo.bugichugi.pos', name: 'Tariqul Islam (Demo Owner)' },
      MANAGER: { id: 'usr_demo_manager', email: 'manager@demo.bugichugi.pos', name: 'Rafiqul Alam (Demo Manager)' },
      CASHIER: { id: 'usr_demo_cashier', email: 'cashier@demo.bugichugi.pos', name: 'Sadia Afrin (Demo Cashier)' },
      KITCHEN_STAFF: { id: 'usr_demo_kitchen', email: 'kitchen@demo.bugichugi.pos', name: 'Chef Kamrul (Demo Kitchen)' },
    };

    const meta = demoNames[requestedRole];
    const tenantId = requestedRole === 'SUPER_ADMIN' ? null : 'tenant_demo_dhaka';
    const token = signSessionToken({
      userId: meta.id,
      email: meta.email,
      name: meta.name,
      role: requestedRole,
      tenantId,
      isDemoSession: true,
    });

    res.json({
      token,
      user: {
        id: meta.id,
        email: meta.email,
        name: meta.name,
        phone: '+880 1711-000101',
        role: requestedRole,
        tenantId,
        isDemoSession: true,
        isActive: true,
        createdAt: new Date().toISOString(),
      },
    });
  });

  router.post('/auth/bootstrap-admin', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`claim:${clientIp}`, 8, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many admin claim attempts. Please wait 15 minutes and try again.' });
      return;
    }

    const { name, email, password, claimCode } = req.body as Record<string, unknown>;
    if (!verifyAdminClaimCode(claimCode)) {
      res.status(403).json({ error: 'Invalid or missing Admin Setup Code (ADMIN_CLAIM_CODE).' });
      return;
    }

    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.includes('@') || typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Name, valid email, and password (min 8 chars) are required.' });
      return;
    }

    const normEmail = email.trim().toLowerCase();
    if (normEmail.endsWith('@demo.bugichugi.pos') || normEmail === 'superadmin.demo@bugichugistudio.com') {
      res.status(400).json({ error: 'Demo emails cannot be used for the production Super Admin account.' });
      return;
    }

    const userId = `usr_admin_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'SUPER_ADMIN' AND is_demo_user = 0").get() as { c: number };
      if (existing.c > 0) {
        db.exec('ROLLBACK;');
        res.status(409).json({ error: 'Platform Super Admin has already been claimed. Repeated claims are permanently locked.' });
        return;
      }

      const dup = db.prepare('SELECT id FROM users WHERE email = ?').get(normEmail);
      if (dup) {
        db.exec('ROLLBACK;');
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      db.prepare(`
        INSERT INTO users (id, email, password_hash, name, phone, role, tenant_id, is_demo_user, is_active, created_at)
        VALUES (?, ?, ?, ?, '', 'SUPER_ADMIN', NULL, 0, 1, ?)
      `).run(userId, normEmail, hashPassword(password), name.trim(), now);

      recordAuditLog({
        tenantId: null,
        actorId: userId,
        actorName: name.trim(),
        actorRole: 'SUPER_ADMIN',
        action: 'ADMIN_CLAIMED',
        entityType: 'USER',
        entityId: userId,
        details: `First-run production Super Admin claimed by ${normEmail}`,
      });

      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback if transaction not active
      }
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE constraint failed')) {
        res.status(409).json({ error: 'Platform Super Admin has already been claimed.' });
        return;
      }
      res.status(500).json({ error: 'Unable to complete Super Admin setup.' });
      return;
    }

    const token = signSessionToken({
      userId,
      email: normEmail,
      name: name.trim(),
      role: 'SUPER_ADMIN',
      tenantId: null,
      isDemoSession: false,
    });

    res.status(201).json({
      token,
      user: { id: userId, email: normEmail, name: name.trim(), phone: '', role: 'SUPER_ADMIN', tenantId: null, isDemoSession: false, isActive: true, createdAt: now },
    });
  });

  router.post('/auth/login', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`login:${clientIp}`, 25, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
      return;
    }
    const { email, password } = req.body as Record<string, unknown>;
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
    if (!row || !verifyPassword(password, String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (Number(row.is_active) !== 1) {
      res.status(403).json({ error: 'This user account is suspended.' });
      return;
    }

    const role = String(row.role) as SessionPayload['role'];
    const tenantId = row.tenant_id ? String(row.tenant_id) : null;
    const isDemoSession = Boolean(row.is_demo_user);

    const token = signSessionToken({
      userId: String(row.id),
      email: String(row.email),
      name: String(row.name),
      role,
      tenantId,
      isDemoSession,
    });

    res.json({
      token,
      user: {
        id: String(row.id),
        email: String(row.email),
        name: String(row.name),
        phone: String(row.phone || ''),
        role,
        tenantId,
        isDemoSession,
        isActive: true,
        createdAt: String(row.created_at),
      },
    });
  });

  router.post('/auth/register-business', (req, res) => {
    const {
      businessName,
      ownerName,
      email,
      phone,
      password,
      industryId,
      address,
      planId,
      currency,
      billingCycle,
    } = req.body as Record<string, unknown>;

    if (
      typeof businessName !== 'string' || !businessName.trim() ||
      typeof ownerName !== 'string' || !ownerName.trim() ||
      typeof email !== 'string' || !email.includes('@') ||
      typeof phone !== 'string' || !phone.trim() ||
      typeof password !== 'string' || password.length < 8
    ) {
      res.status(400).json({ error: 'All business registration fields and a password (8+ chars) are required.' });
      return;
    }

    const normEmail = email.trim().toLowerCase();
    const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(normEmail);
    if (existingUser) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const now = new Date();
    const trialEnd = new Date(now.getTime() + 14 * 86400000);
    const tenantId = `tenant_${crypto.randomUUID().slice(0, 8)}`;
    const userId = `usr_${crypto.randomUUID()}`;
    const selectedPlan = ['starter', 'growth', 'professional', 'enterprise'].includes(String(planId)) ? String(planId) : 'growth';
    const selectedIndustry = typeof industryId === 'string' && industryId ? industryId : 'restaurant-pos';
    const cycle = billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(`
        INSERT INTO tenants (id, name, owner_name, email, phone, industry_id, address, currency, plan_id, billing_cycle, subscription_status, trial_start_date, trial_end_date, renewal_date, vat_rate_bps, service_charge_bps, is_demo_tenant, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TRIAL', ?, ?, ?, 500, 500, 0, ?)
      `).run(
        tenantId,
        businessName.trim(),
        ownerName.trim(),
        normEmail,
        phone.trim(),
        selectedIndustry,
        typeof address === 'string' && address.trim() ? address.trim() : 'Dhaka, Bangladesh',
        typeof currency === 'string' && currency ? currency : 'BDT',
        selectedPlan,
        cycle,
        now.toISOString(),
        trialEnd.toISOString(),
        trialEnd.toISOString(),
        now.toISOString()
      );

      db.prepare(`
        INSERT INTO users (id, email, password_hash, name, phone, role, tenant_id, is_demo_user, is_active, created_at)
        VALUES (?, ?, ?, ?, ?, 'OWNER', ?, 0, 1, ?)
      `).run(userId, normEmail, hashPassword(password), ownerName.trim(), phone.trim(), tenantId, now.toISOString());

      db.prepare(`
        INSERT INTO billing_invoices (id, invoice_number, tenant_id, tenant_name, plan_id, billing_cycle, amount_minor, status, issued_at, due_date)
        VALUES (?, ?, ?, ?, ?, ?, 0, 'TRIAL', ?, ?)
      `).run(`inv_${crypto.randomUUID().slice(0, 8)}`, `INV-${Date.now().toString().slice(-6)}`, tenantId, businessName.trim(), selectedPlan, cycle, now.toISOString(), trialEnd.toISOString());

      if (selectedIndustry === 'restaurant-pos') {
        seedTenantRestaurantData(tenantId, now);
      }

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to register business.' });
      return;
    }

    const token = signSessionToken({
      userId,
      email: normEmail,
      name: ownerName.trim(),
      role: 'OWNER',
      tenantId,
      isDemoSession: false,
    });

    res.status(201).json({
      token,
      user: {
        id: userId,
        email: normEmail,
        name: ownerName.trim(),
        phone: phone.trim(),
        role: 'OWNER',
        tenantId,
        isDemoSession: false,
        isActive: true,
        createdAt: now.toISOString(),
      },
    });
  });

  router.post('/auth/forgot-password', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`forgot:${clientIp}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many password reset requests. Please try again later.' });
      return;
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const user = db.prepare('SELECT id FROM users WHERE email = ? AND is_demo_user = 0').get(email) as { id: string } | undefined;
    if (!user) {
      res.json({ ok: true, message: 'If a registered account matches that email, a password reset code has been generated.' });
      return;
    }
    const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const expires = new Date(Date.now() + 30 * 60000).toISOString();
    db.prepare('INSERT INTO password_resets (token, user_id, expires_at, used) VALUES (?, ?, ?, 0)').run(resetCode, user.id, expires);

    const isDevMode = process.env.NODE_ENV !== 'production' && process.env.npm_lifecycle_event !== 'start';
    res.json({
      ok: true,
      message: isDevMode
        ? 'Password reset token generated for local preview (production SMTP email delivery requires external mail provider setup).'
        : 'Password reset request recorded. Automated email delivery requires external SMTP configuration.',
      ...(isDevMode ? { devResetToken: resetCode } : {}),
    });
  });

  router.post('/auth/reset-password', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(`reset:${clientIp}`, 12, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many reset attempts. Please try again later.' });
      return;
    }
    const { token, newPassword } = req.body as Record<string, unknown>;
    if (typeof token !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'Valid reset token and new password (min 8 chars) are required.' });
      return;
    }
    const row = db.prepare('SELECT * FROM password_resets WHERE token = ? AND used = 0').get(token.trim()) as
      | { token: string; user_id: string; expires_at: string }
      | undefined;
    if (!row || new Date(row.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Reset token is invalid or expired.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), row.user_id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(row.token);
    res.json({ ok: true, message: 'Password updated successfully. You may now log in.' });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    const tenant = session.tenantId
      ? (db.prepare('SELECT * FROM tenants WHERE id = ?').get(session.tenantId) as Record<string, unknown> | undefined)
      : undefined;
    res.json({
      user: {
        id: session.userId,
        email: session.email,
        name: session.name,
        phone: '',
        role: session.role,
        tenantId: session.tenantId,
        isDemoSession: session.isDemoSession,
        isActive: true,
      },
      tenant: tenant ? hydrateTenant(tenant) : null,
    });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    if (session.isDemoSession) {
      res.status(403).json({ error: 'Demo sessions cannot modify permanent profile credentials. Register a business account to customize profiles.' });
      return;
    }
    const { name, phone } = req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Name is required.' });
      return;
    }
    db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name.trim(), typeof phone === 'string' ? phone.trim() : '', session.userId);
    res.json({ ok: true });
  });

  router.post('/auth/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const session = req.session!;
    if (session.isDemoSession) {
      res.status(403).json({ error: 'Demo session passwords are read-only.' });
      return;
    }
    const { currentPassword, newPassword } = req.body as Record<string, unknown>;
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'Current password and new password (min 8 chars) are required.' });
      return;
    }
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(session.userId) as { password_hash: string } | undefined;
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), session.userId);
    res.json({ ok: true, message: 'Password updated.' });
  });

  // POS Operational Bootstrap & Sync
  router.get('/pos/bootstrap', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) {
      res.status(400).json({ error: 'No tenant associated with this account.' });
      return;
    }
    const snapshot = hydrateTenantSnapshot(tenantId);
    if (!snapshot) {
      res.status(404).json({ error: 'Tenant restaurant data not found.' });
      return;
    }
    res.json(snapshot);
  });

  router.post(
    '/pos/orders',
    requireAuth,
    requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER']),
    (req: AuthenticatedRequest, res: Response) => {
      const tenantId = resolveTenantScope(req);
      if (!tenantId) {
        res.status(400).json({ error: 'Missing tenant scope.' });
        return;
      }
      const result = processOrderCreation(tenantId, req.session!, req.body as Record<string, unknown>);
      res.status(result.status).json(result.payload);
    }
  );

  router.post(
    '/sync',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const tenantId = resolveTenantScope(req);
      if (!tenantId) {
        res.status(400).json({ error: 'Missing tenant scope.' });
        return;
      }
      const { type, clientUuid, payload } = req.body as {
        type: string;
        clientUuid: string;
        payload: Record<string, unknown>;
      };

      if (!clientUuid || !type) {
        res.status(400).json({ error: 'clientUuid and sync type are required.' });
        return;
      }

      if (type === 'CREATE_ORDER') {
        if (!['SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER'].includes(req.session!.role)) {
          res.status(403).json({ error: 'Insufficient role permissions to sync order creation.' });
          return;
        }
        const result = processOrderCreation(tenantId, req.session!, { ...payload, clientUuid });
        res.status(result.status).json(result.payload);
        return;
      }

      if (type === 'UPDATE_KITCHEN_STATUS') {
        if (!['SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'].includes(req.session!.role)) {
          res.status(403).json({ error: 'Insufficient role permissions to update kitchen status.' });
          return;
        }
        const orderId = String(payload?.orderId || '');
        const kitchenStatus = String(payload?.kitchenStatus || '');
        if (!['PENDING', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'].includes(kitchenStatus)) {
          res.status(400).json({ error: 'Invalid kitchen status.' });
          return;
        }
        db.prepare('UPDATE orders SET kitchen_status = ?, updated_at = ? WHERE (id = ? OR client_uuid = ?) AND tenant_id = ?').run(
          kitchenStatus,
          new Date().toISOString(),
          orderId,
          orderId,
          tenantId
        );
        res.json({ ok: true, syncedAt: new Date().toISOString() });
        return;
      }

      res.status(400).json({ error: `Unsupported sync operation: ${type}` });
    }
  );

  router.patch(
    '/pos/orders/:orderId/kitchen-status',
    requireAuth,
    requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF']),
    (req: AuthenticatedRequest, res: Response) => {
      const tenantId = resolveTenantScope(req);
      if (!tenantId) return;
      const { kitchenStatus } = req.body as { kitchenStatus: string };
      if (!['PENDING', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'].includes(kitchenStatus)) {
        res.status(400).json({ error: 'Invalid kitchen status.' });
        return;
      }
      const now = new Date().toISOString();
      const info = db
        .prepare('UPDATE orders SET kitchen_status = ?, updated_at = ? WHERE id = ? AND tenant_id = ?')
        .run(kitchenStatus, now, req.params.orderId, tenantId);
      if (info.changes === 0) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      res.json({ ok: true, kitchenStatus, updatedAt: now });
    }
  );

  router.post(
    '/pos/orders/:orderId/settle',
    requireAuth,
    requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER']),
    (req: AuthenticatedRequest, res: Response) => {
      const tenantId = resolveTenantScope(req);
      if (!tenantId) return;
      const order = db.prepare('SELECT * FROM orders WHERE id = ? AND tenant_id = ?').get(req.params.orderId, tenantId) as
        | Record<string, unknown>
        | undefined;
      if (!order) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const rawPayments = Array.isArray(req.body?.payments) ? req.body.payments : [];
      let addedPaid = 0;
      const now = new Date().toISOString();
      const insPay = db.prepare(`
        INSERT INTO order_payments (id, order_id, method, amount_minor, reference, is_manual_demo_record, recorded_at)
        VALUES (?, ?, ?, ?, ?, 1, ?)
      `);
      for (const p of rawPayments as Array<Record<string, unknown>>) {
        const amt = Math.max(0, Math.round(Number(p.amountMinor) || 0));
        if (amt <= 0) continue;
        addedPaid += amt;
        insPay.run(`pay_${crypto.randomUUID()}`, String(order.id), String(p.method || 'CASH'), amt, String(p.reference || 'DEMO-SETTLE'), now);
      }
      const nextPaid = Number(order.paid_minor) + addedPaid;
      const total = Number(order.total_minor);
      const nextStatus = nextPaid >= total ? 'PAID' : 'OPEN';
      const change = nextStatus === 'PAID' ? Math.max(0, nextPaid - total) : 0;

      db.prepare('UPDATE orders SET paid_minor = ?, change_minor = ?, status = ?, updated_at = ? WHERE id = ?').run(
        nextPaid,
        change,
        nextStatus,
        now,
        String(order.id)
      );

      if (nextStatus === 'PAID' && order.table_id) {
        db.prepare("UPDATE restaurant_tables SET status = 'AVAILABLE', guest_count = 0, active_order_id = NULL WHERE id = ? AND tenant_id = ?").run(
          String(order.table_id),
          tenantId
        );
      }

      res.json({ ok: true, status: nextStatus, paidMinor: nextPaid, changeMinor: change });
    }
  );

  router.post(
    '/pos/orders/:orderId/refund-void',
    requireAuth,
    requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']),
    (req: AuthenticatedRequest, res: Response) => {
      const tenantId = resolveTenantScope(req);
      if (!tenantId) return;
      const { action, reverseStock, reason } = req.body as { action: 'REFUNDED' | 'VOIDED'; reverseStock?: boolean; reason?: string };
      if (!['REFUNDED', 'VOIDED'].includes(action)) {
        res.status(400).json({ error: 'Action must be REFUNDED or VOIDED.' });
        return;
      }

      db.exec('BEGIN IMMEDIATE;');
      try {
        const order = db.prepare('SELECT * FROM orders WHERE id = ? AND tenant_id = ?').get(req.params.orderId, tenantId) as
          | Record<string, unknown>
          | undefined;
        if (!order) {
          db.exec('ROLLBACK;');
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (order.status === 'REFUNDED' || order.status === 'VOIDED') {
          db.exec('ROLLBACK;');
          res.status(409).json({ error: `Order is already ${order.status}.` });
          return;
        }

        const now = new Date().toISOString();
        const shouldReverse = Boolean(reverseStock) && Boolean(order.stock_deducted) && !Boolean(order.stock_reversed);

        if (shouldReverse) {
          const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(String(order.id)) as Array<{
            product_id: string;
            quantity: number;
          }>;
          for (const it of items) {
            const recs = db
              .prepare('SELECT ingredient_id, quantity FROM recipes WHERE product_id = ? AND tenant_id = ?')
              .all(it.product_id, tenantId) as Array<{ ingredient_id: string; quantity: number }>;
            for (const r of recs) {
              const ing = db
                .prepare('SELECT name, unit, current_stock FROM ingredients WHERE id = ? AND tenant_id = ?')
                .get(r.ingredient_id, tenantId) as { name: string; unit: string; current_stock: number } | undefined;
              if (ing) {
                const delta = r.quantity * it.quantity;
                db.prepare('UPDATE ingredients SET current_stock = ?, updated_at = ? WHERE id = ?').run(
                  Number((ing.current_stock + delta).toFixed(3)),
                  now,
                  r.ingredient_id
                );
                db.prepare(`
                  INSERT INTO inventory_movements (id, tenant_id, ingredient_id, ingredient_name, type, quantity_delta, unit, reference_id, reason, created_by, created_at)
                  VALUES (?, ?, ?, ?, 'REFUND_REVERSAL', ?, ?, ?, ?, ?, ?)
                `).run(
                  `mov_${crypto.randomUUID()}`,
                  tenantId,
                  r.ingredient_id,
                  ing.name,
                  delta,
                  ing.unit,
                  String(order.order_number),
                  `Stock reversal on ${action}: ${reason || 'Policy approved'}`,
                  req.session!.name,
                  now
                );
              }
            }
          }
        }

        db.prepare('UPDATE orders SET status = ?, kitchen_status = ?, stock_reversed = ?, updated_at = ? WHERE id = ?').run(
          action,
          'CANCELLED',
          shouldReverse ? 1 : Number(order.stock_reversed),
          now,
          String(order.id)
        );

        if (order.table_id) {
          db.prepare("UPDATE restaurant_tables SET status = 'AVAILABLE', guest_count = 0, active_order_id = NULL WHERE id = ? AND tenant_id = ?").run(
            String(order.table_id),
            tenantId
          );
        }

        recordAuditLog({
          tenantId,
          actorId: req.session!.userId,
          actorName: req.session!.name,
          actorRole: req.session!.role,
          action: `ORDER_${action}`,
          entityType: 'ORDER',
          entityId: String(order.id),
          details: `${order.order_number} marked ${action}. Stock reversed: ${shouldReverse}. Reason: ${reason || 'N/A'}`,
        });

        db.exec('COMMIT;');
        res.json({ ok: true, status: action, stockReversed: shouldReverse });
      } catch (err) {
        db.exec('ROLLBACK;');
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update order.' });
      }
    }
  );

  // Tables Management
  router.patch('/pos/tables/:tableId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { status, guestCount, reservationName, reservationTime } = req.body as Record<string, unknown>;
    const table = db.prepare('SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?').get(req.params.tableId, tenantId) as
      | Record<string, unknown>
      | undefined;
    if (!table) {
      res.status(404).json({ error: 'Table not found.' });
      return;
    }
    const allowedTableStatuses = ['AVAILABLE', 'OCCUPIED', 'BILL_PENDING', 'RESERVED'];
    const nextStatus = typeof status === 'string' && allowedTableStatuses.includes(status) ? status : String(table.status);
    const nextGuests = typeof guestCount === 'number' ? Math.max(0, Math.round(guestCount)) : Number(table.guest_count);
    db.prepare('UPDATE restaurant_tables SET status = ?, guest_count = ?, reservation_name = ?, reservation_time = ? WHERE id = ? AND tenant_id = ?').run(
      nextStatus,
      nextGuests,
      reservationName !== undefined ? (reservationName ? String(reservationName) : null) : table.reservation_name ? String(table.reservation_name) : null,
      reservationTime !== undefined ? (reservationTime ? String(reservationTime) : null) : table.reservation_time ? String(table.reservation_time) : null,
      String(req.params.tableId),
      tenantId
    );
    res.json({ ok: true });
  });

  router.post('/pos/tables/transfer', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { fromTableId, toTableId } = req.body as { fromTableId: string; toTableId: string };
    const fromTbl = db.prepare('SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?').get(fromTableId, tenantId) as
      | Record<string, unknown>
      | undefined;
    const toTbl = db.prepare('SELECT * FROM restaurant_tables WHERE id = ? AND tenant_id = ?').get(toTableId, tenantId) as
      | Record<string, unknown>
      | undefined;
    if (!fromTbl || !toTbl) {
      res.status(404).json({ error: 'Source or target table not found.' });
      return;
    }
    if (toTbl.status !== 'AVAILABLE') {
      res.status(409).json({ error: 'Target table is not available for transfer.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare('UPDATE restaurant_tables SET status = ?, guest_count = ?, active_order_id = ? WHERE id = ? AND tenant_id = ?').run(
        String(fromTbl.status),
        Number(fromTbl.guest_count),
        fromTbl.active_order_id ? String(fromTbl.active_order_id) : null,
        toTableId,
        tenantId
      );
      if (fromTbl.active_order_id) {
        db.prepare('UPDATE orders SET table_id = ?, table_number = ? WHERE id = ? AND tenant_id = ?').run(
          toTableId,
          String(toTbl.table_number),
          String(fromTbl.active_order_id),
          tenantId
        );
      }
      db.prepare("UPDATE restaurant_tables SET status = 'AVAILABLE', guest_count = 0, active_order_id = NULL WHERE id = ? AND tenant_id = ?").run(fromTableId, tenantId);
      db.exec('COMMIT;');
      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Transfer failed.' });
    }
  });

  // Menu CRUD
  router.post('/pos/menu', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { id, categoryId, name, description, sku, regularPriceMinor, sellingPriceMinor, costPriceMinor, variations, addons, recipe, isAvailable } =
      req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim() || typeof categoryId !== 'string') {
      res.status(400).json({ error: 'Product name and categoryId are required.' });
      return;
    }
    const productId = typeof id === 'string' && id ? id : `prd_${crypto.randomUUID().slice(0, 8)}`;
    const existing = db.prepare('SELECT id FROM menu_products WHERE id = ? AND tenant_id = ?').get(productId, tenantId);
    if (existing) {
      db.prepare(`
        UPDATE menu_products SET category_id = ?, name = ?, description = ?, sku = ?, regular_price_minor = ?, selling_price_minor = ?, cost_price_minor = ?, variations_json = ?, addons_json = ?, is_available = ?
        WHERE id = ? AND tenant_id = ?
      `).run(
        categoryId,
        name.trim(),
        String(description || ''),
        String(sku || ''),
        Math.round(Number(regularPriceMinor) || 0),
        Math.round(Number(sellingPriceMinor) || 0),
        Math.round(Number(costPriceMinor) || 0),
        JSON.stringify(Array.isArray(variations) ? variations : []),
        JSON.stringify(Array.isArray(addons) ? addons : []),
        isAvailable === false ? 0 : 1,
        productId,
        tenantId
      );
    } else {
      db.prepare(`
        INSERT INTO menu_products (id, tenant_id, category_id, name, description, sku, regular_price_minor, selling_price_minor, cost_price_minor, variations_json, addons_json, is_available, is_archived)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        productId,
        tenantId,
        categoryId,
        name.trim(),
        String(description || ''),
        String(sku || `SKU-${Date.now().toString().slice(-4)}`),
        Math.round(Number(regularPriceMinor) || 0),
        Math.round(Number(sellingPriceMinor) || 0),
        Math.round(Number(costPriceMinor) || 0),
        JSON.stringify(Array.isArray(variations) ? variations : []),
        JSON.stringify(Array.isArray(addons) ? addons : []),
        isAvailable === false ? 0 : 1
      );
    }

    if (Array.isArray(recipe)) {
      db.prepare('DELETE FROM recipes WHERE product_id = ? AND tenant_id = ?').run(productId, tenantId);
      const insRec = db.prepare('INSERT INTO recipes (id, tenant_id, product_id, ingredient_id, quantity) VALUES (?, ?, ?, ?, ?)');
      for (const r of recipe as Array<{ ingredientId: string; quantity: number }>) {
        if (r.ingredientId && Number(r.quantity) > 0) {
          insRec.run(`rec_${crypto.randomUUID().slice(0, 8)}`, tenantId, productId, r.ingredientId, Number(r.quantity));
        }
      }
    }

    res.status(201).json({ ok: true, id: productId });
  });

  router.patch('/pos/menu/:productId/toggle', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { isAvailable, isArchived } = req.body as { isAvailable?: boolean; isArchived?: boolean };
    if (typeof isAvailable === 'boolean') {
      db.prepare('UPDATE menu_products SET is_available = ? WHERE id = ? AND tenant_id = ?').run(isAvailable ? 1 : 0, req.params.productId, tenantId);
    }
    if (typeof isArchived === 'boolean') {
      db.prepare('UPDATE menu_products SET is_archived = ? WHERE id = ? AND tenant_id = ?').run(isArchived ? 1 : 0, req.params.productId, tenantId);
    }
    res.json({ ok: true });
  });

  // Inventory & Recipes
  router.post('/pos/inventory/ingredients', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { name, unit, currentStock, minStockLevel, costPerUnitMinor } = req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim() || typeof unit !== 'string') {
      res.status(400).json({ error: 'Ingredient name and unit are required.' });
      return;
    }
    const id = `ing_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const qty = Math.max(0, Number(currentStock) || 0);
    db.prepare(`
      INSERT INTO ingredients (id, tenant_id, name, unit, current_stock, min_stock_level, cost_per_unit_minor, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, tenantId, name.trim(), unit.trim(), qty, Math.max(0, Number(minStockLevel) || 0), Math.round(Number(costPerUnitMinor) || 0), now);

    if (qty > 0) {
      db.prepare(`
        INSERT INTO inventory_movements (id, tenant_id, ingredient_id, ingredient_name, type, quantity_delta, unit, reference_id, reason, created_by, created_at)
        VALUES (?, ?, ?, ?, 'STOCK_IN', ?, ?, 'INIT', 'Initial stock entry', ?, ?)
      `).run(`mov_${crypto.randomUUID()}`, tenantId, id, name.trim(), qty, unit.trim(), req.session!.name, now);
    }
    res.status(201).json({ ok: true, id });
  });

  router.post('/pos/inventory/adjust', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { ingredientId, type, quantity, reason } = req.body as {
      ingredientId: string;
      type: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'WASTE';
      quantity: number;
      reason: string;
    };
    const ing = db.prepare('SELECT * FROM ingredients WHERE id = ? AND tenant_id = ?').get(ingredientId, tenantId) as
      | Record<string, unknown>
      | undefined;
    if (!ing) {
      res.status(404).json({ error: 'Ingredient not found.' });
      return;
    }
    const qty = Number(quantity) || 0;
    const delta = type === 'STOCK_OUT' || type === 'WASTE' ? -Math.abs(qty) : type === 'STOCK_IN' ? Math.abs(qty) : qty;
    const nextStock = Math.max(0, Number((Number(ing.current_stock) + delta).toFixed(3)));
    const now = new Date().toISOString();

    db.prepare('UPDATE ingredients SET current_stock = ?, updated_at = ? WHERE id = ?').run(nextStock, now, ingredientId);
    db.prepare(`
      INSERT INTO inventory_movements (id, tenant_id, ingredient_id, ingredient_name, type, quantity_delta, unit, reference_id, reason, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `mov_${crypto.randomUUID()}`,
      tenantId,
      ingredientId,
      String(ing.name),
      type,
      delta,
      String(ing.unit),
      `ADJ-${Date.now().toString().slice(-4)}`,
      reason || type,
      req.session!.name,
      now
    );
    res.json({ ok: true, currentStock: nextStock });
  });

  // Suppliers & Purchase Orders
  router.post('/pos/suppliers', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { name, contactPerson, phone, email, address } = req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Supplier name is required.' });
      return;
    }
    const id = `sup_${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO suppliers (id, tenant_id, name, contact_person, phone, email, address, outstanding_balance_minor)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    `).run(id, tenantId, name.trim(), String(contactPerson || ''), String(phone || ''), String(email || ''), String(address || ''));
    res.status(201).json({ ok: true, id });
  });

  router.post('/pos/purchase-orders', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { supplierId, items } = req.body as {
      supplierId: string;
      items: Array<{ ingredientId: string; ingredientName: string; unit: string; quantity: number; unitCostMinor: number }>;
    };
    const sup = db.prepare('SELECT name FROM suppliers WHERE id = ? AND tenant_id = ?').get(supplierId, tenantId) as { name: string } | undefined;
    if (!sup || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Valid supplier and purchase items are required.' });
      return;
    }
    const enriched = items.map((it) => ({
      ...it,
      totalMinor: Math.round(it.quantity * it.unitCostMinor),
    }));
    const totalMinor = enriched.reduce((acc, it) => acc + it.totalMinor, 0);
    const id = `po_${crypto.randomUUID().slice(0, 8)}`;
    const poNumber = `PO-${Date.now().toString().slice(-6)}`;
    db.prepare(`
      INSERT INTO purchase_orders (id, po_number, tenant_id, supplier_id, supplier_name, items_json, total_minor, paid_minor, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'ORDERED', ?)
    `).run(id, poNumber, tenantId, supplierId, sup.name, JSON.stringify(enriched), totalMinor, new Date().toISOString());
    res.status(201).json({ ok: true, id, poNumber });
  });

  router.post('/pos/purchase-orders/:poId/receive', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const po = db.prepare('SELECT * FROM purchase_orders WHERE id = ? AND tenant_id = ?').get(req.params.poId, tenantId) as
      | Record<string, unknown>
      | undefined;
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    if (po.status === 'RECEIVED') {
      res.status(409).json({ error: 'Goods already received for this purchase order.' });
      return;
    }
    const items = safeJsonParse<Array<{ ingredientId: string; ingredientName: string; unit: string; quantity: number }>>(String(po.items_json), []);
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const it of items) {
        db.prepare('UPDATE ingredients SET current_stock = current_stock + ?, updated_at = ? WHERE id = ? AND tenant_id = ?').run(
          it.quantity,
          now,
          it.ingredientId,
          tenantId
        );
        db.prepare(`
          INSERT INTO inventory_movements (id, tenant_id, ingredient_id, ingredient_name, type, quantity_delta, unit, reference_id, reason, created_by, created_at)
          VALUES (?, ?, ?, ?, 'PURCHASE_RECEIPT', ?, ?, ?, ?, ?, ?)
        `).run(
          `mov_${crypto.randomUUID()}`,
          tenantId,
          it.ingredientId,
          it.ingredientName,
          it.quantity,
          it.unit,
          String(po.po_number),
          `Goods received from ${po.supplier_name}`,
          req.session!.name,
          now
        );
      }
      db.prepare("UPDATE purchase_orders SET status = 'RECEIVED', received_at = ? WHERE id = ?").run(now, String(po.id));
      db.prepare('UPDATE suppliers SET outstanding_balance_minor = outstanding_balance_minor + ? WHERE id = ?').run(
        Number(po.total_minor),
        String(po.supplier_id)
      );
      db.exec('COMMIT;');
      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Goods receipt failed.' });
    }
  });

  router.patch('/pos/suppliers/:supplierId', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const supplierId = String(req.params.supplierId);
    const existing = db.prepare('SELECT id FROM suppliers WHERE id = ? AND tenant_id = ?').get(supplierId, tenantId) as
      | { id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    const { name, contactPerson, phone, email, address } = req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Supplier name is required.' });
      return;
    }
    db.prepare(`
      UPDATE suppliers
      SET name = ?, contact_person = ?, phone = ?, email = ?, address = ?
      WHERE id = ? AND tenant_id = ?
    `).run(
      name.trim(),
      String(contactPerson || ''),
      String(phone || ''),
      String(email || ''),
      String(address || ''),
      supplierId,
      tenantId
    );
    recordAuditLog({
      tenantId,
      actorId: req.session!.userId,
      actorName: req.session!.name,
      actorRole: req.session!.role,
      action: 'SUPPLIER_UPDATED',
      entityType: 'SUPPLIER',
      entityId: supplierId,
      details: `Updated supplier ${name.trim()}`,
    });
    res.json({ ok: true });
  });

  router.post('/pos/purchase-orders/:poId/return', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const po = db.prepare('SELECT * FROM purchase_orders WHERE id = ? AND tenant_id = ?').get(String(req.params.poId), tenantId) as
      | Record<string, unknown>
      | undefined;
    if (!po) {
      res.status(404).json({ error: 'Purchase order not found.' });
      return;
    }
    if (po.status !== 'RECEIVED') {
      res.status(409).json({ error: 'Only received purchase orders can be returned.' });
      return;
    }
    const items = safeJsonParse<Array<{ ingredientId: string; ingredientName: string; unit: string; quantity: number }>>(String(po.items_json), []);
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const it of items) {
        db.prepare('UPDATE ingredients SET current_stock = MAX(0, current_stock - ?), updated_at = ? WHERE id = ? AND tenant_id = ?').run(
          it.quantity,
          now,
          it.ingredientId,
          tenantId
        );
        db.prepare(`
          INSERT INTO inventory_movements (id, tenant_id, ingredient_id, ingredient_name, type, quantity_delta, unit, reference_id, reason, created_by, created_at)
          VALUES (?, ?, ?, ?, 'PURCHASE_RETURN', ?, ?, ?, ?, ?, ?)
        `).run(
          `mov_${crypto.randomUUID()}`,
          tenantId,
          it.ingredientId,
          it.ingredientName,
          -Math.abs(it.quantity),
          it.unit,
          String(po.po_number),
          `Purchase return to ${String(po.supplier_name)}`,
          req.session!.name,
          now
        );
      }
      db.prepare("UPDATE purchase_orders SET status = 'RETURNED' WHERE id = ? AND tenant_id = ?").run(String(po.id), tenantId);
      db.prepare('UPDATE suppliers SET outstanding_balance_minor = MAX(0, outstanding_balance_minor - ?) WHERE id = ? AND tenant_id = ?').run(
        Number(po.total_minor),
        String(po.supplier_id),
        tenantId
      );
      db.exec('COMMIT;');
      recordAuditLog({
        tenantId,
        actorId: req.session!.userId,
        actorName: req.session!.name,
        actorRole: req.session!.role,
        action: 'PURCHASE_RETURNED',
        entityType: 'PURCHASE_ORDER',
        entityId: String(po.id),
        details: `Returned PO ${String(po.po_number)}`,
      });
      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Purchase return failed.' });
    }
  });

  router.post('/pos/suppliers/:supplierId/pay', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const amountMinor = Math.max(0, Math.round(Number(req.body?.amountMinor) || 0));
    db.prepare('UPDATE suppliers SET outstanding_balance_minor = MAX(0, outstanding_balance_minor - ?) WHERE id = ? AND tenant_id = ?').run(
      amountMinor,
      String(req.params.supplierId),
      tenantId
    );
    res.json({ ok: true });
  });

  // Customers CRM
  router.post('/pos/customers', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { name, phone, email, notes, segment } = req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim() || typeof phone !== 'string' || !phone.trim()) {
      res.status(400).json({ error: 'Customer name and phone are required.' });
      return;
    }
    const id = `cus_${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO customers (id, tenant_id, name, phone, email, notes, loyalty_points, segment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(id, tenantId, name.trim(), phone.trim(), String(email || ''), String(notes || ''), String(segment || 'NEW'), new Date().toISOString());
    res.status(201).json({ ok: true, id });
  });

  // Staff Management
  router.post('/pos/staff', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { name, email, phone, role, shift } = req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim() || typeof role !== 'string') {
      res.status(400).json({ error: 'Staff name and role are required.' });
      return;
    }
    const id = `stf_${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO staff_members (id, tenant_id, name, email, phone, role, is_active, shift, today_attendance, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'PRESENT', ?)
    `).run(id, tenantId, name.trim(), String(email || ''), String(phone || ''), role, String(shift || 'Morning (09:00–17:00)'), new Date().toISOString());
    res.status(201).json({ ok: true, id });
  });

  router.patch('/pos/staff/:staffId', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { isActive, todayAttendance, role, shift } = req.body as Record<string, unknown>;
    const cur = db.prepare('SELECT * FROM staff_members WHERE id = ? AND tenant_id = ?').get(req.params.staffId, tenantId) as
      | Record<string, unknown>
      | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    db.prepare('UPDATE staff_members SET is_active = ?, today_attendance = ?, role = ?, shift = ? WHERE id = ? AND tenant_id = ?').run(
      typeof isActive === 'boolean' ? (isActive ? 1 : 0) : Number(cur.is_active),
      typeof todayAttendance === 'string' ? todayAttendance : String(cur.today_attendance),
      typeof role === 'string' ? role : String(cur.role),
      typeof shift === 'string' ? shift : String(cur.shift),
      String(req.params.staffId),
      tenantId
    );
    res.json({ ok: true });
  });

  // Expenses & Settings
  router.post('/pos/expenses', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { category, title, amountMinor, notes } = req.body as Record<string, unknown>;
    if (typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Expense title is required.' });
      return;
    }
    const id = `exp_${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO expenses (id, tenant_id, category, title, amount_minor, notes, recorded_by, incurred_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      tenantId,
      String(category || 'OTHER'),
      title.trim(),
      Math.max(0, Math.round(Number(amountMinor) || 0)),
      String(notes || ''),
      req.session!.name,
      new Date().toISOString()
    );
    res.status(201).json({ ok: true, id });
  });

  router.patch('/pos/settings', requireAuth, requireRole(['SUPER_ADMIN', 'OWNER', 'MANAGER']), (req: AuthenticatedRequest, res: Response) => {
    const tenantId = resolveTenantScope(req);
    if (!tenantId) return;
    const { vatRateBps, serviceChargeBps } = req.body as { vatRateBps?: number; serviceChargeBps?: number };
    if (typeof vatRateBps === 'number') {
      db.prepare('UPDATE tenants SET vat_rate_bps = ? WHERE id = ?').run(Math.max(0, Math.min(3000, Math.round(vatRateBps))), tenantId);
    }
    if (typeof serviceChargeBps === 'number') {
      db.prepare('UPDATE tenants SET service_charge_bps = ? WHERE id = ?').run(Math.max(0, Math.min(2500, Math.round(serviceChargeBps))), tenantId);
    }
    res.json({ ok: true });
  });

  // CENTRAL SUPER ADMIN CONTROL CENTER ROUTES
  router.get('/admin/overview', requireAuth, requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const isDemo = Boolean(req.session?.isDemoSession);

    const tenants = (
      (isDemo
        ? db.prepare('SELECT * FROM tenants WHERE is_demo_tenant = 1 ORDER BY created_at DESC').all()
        : db.prepare('SELECT * FROM tenants ORDER BY created_at DESC').all()) as Array<Record<string, unknown>>
    ).map(hydrateTenant);

    const invoices = (
      (isDemo
        ? db.prepare('SELECT bi.* FROM billing_invoices bi JOIN tenants t ON bi.tenant_id = t.id WHERE t.is_demo_tenant = 1 ORDER BY bi.issued_at DESC').all()
        : db.prepare('SELECT * FROM billing_invoices ORDER BY issued_at DESC').all()) as Array<Record<string, unknown>>
    ).map((inv) => ({
      id: String(inv.id),
      invoiceNumber: String(inv.invoice_number),
      tenantId: String(inv.tenant_id),
      tenantName: String(inv.tenant_name),
      planId: String(inv.plan_id),
      billingCycle: String(inv.billing_cycle),
      amountMinor: Number(inv.amount_minor),
      status: String(inv.status),
      issuedAt: String(inv.issued_at),
      dueDate: String(inv.due_date),
    }));

    const products = (db.prepare('SELECT * FROM saas_products ORDER BY index_number ASC').all() as Array<Record<string, unknown>>).map((p) => ({
      id: String(p.id),
      code: String(p.code),
      indexNumber: String(p.index_number),
      name: String(p.name),
      tagline: String(p.tagline),
      description: String(p.description),
      status: String(p.status),
      isEnabled: Boolean(p.is_enabled),
      features: safeJsonParse<string[]>(String(p.features_json), []),
      plannedCapabilities: safeJsonParse<string[]>(String(p.planned_capabilities_json), []),
    }));

    const tickets = (
      (isDemo
        ? db.prepare('SELECT st.* FROM support_tickets st JOIN tenants t ON st.tenant_id = t.id WHERE t.is_demo_tenant = 1 ORDER BY st.created_at DESC').all()
        : db.prepare('SELECT * FROM support_tickets ORDER BY created_at DESC').all()) as Array<Record<string, unknown>>
    ).map((t) => ({
      id: String(t.id),
      tenantId: String(t.tenant_id),
      tenantName: String(t.tenant_name),
      subject: String(t.subject),
      priority: String(t.priority),
      status: String(t.status),
      createdAt: String(t.created_at),
    }));

    const auditLogs = (
      (isDemo
        ? db.prepare("SELECT * FROM audit_logs WHERE tenant_id = 'tenant_demo_dhaka' ORDER BY created_at DESC LIMIT 120").all()
        : db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 120').all()) as Array<Record<string, unknown>>
    ).map((a) => ({
      id: String(a.id),
      tenantId: a.tenant_id ? String(a.tenant_id) : null,
      actorId: String(a.actor_id),
      actorName: String(a.actor_name),
      actorRole: String(a.actor_role),
      action: String(a.action),
      entityType: String(a.entity_type),
      entityId: String(a.entity_id),
      details: String(a.details),
      createdAt: String(a.created_at),
    }));

    const users = (
      (isDemo
        ? db.prepare('SELECT id, email, name, phone, role, tenant_id, is_demo_user, is_active, created_at FROM users WHERE is_demo_user = 1 ORDER BY created_at DESC').all()
        : db.prepare('SELECT id, email, name, phone, role, tenant_id, is_demo_user, is_active, created_at FROM users ORDER BY created_at DESC').all()) as Array<
        Record<string, unknown>
      >
    ).map((u) => ({
      id: String(u.id),
      email: String(u.email),
      name: String(u.name),
      phone: String(u.phone || ''),
      role: String(u.role),
      tenantId: u.tenant_id ? String(u.tenant_id) : null,
      isDemoSession: Boolean(u.is_demo_user),
      isActive: Boolean(u.is_active),
      createdAt: String(u.created_at),
    }));

    const settingsRow = db.prepare("SELECT * FROM platform_settings WHERE id = 'default'").get() as Record<string, unknown>;
    const settings = {
      annualDiscountPercent: Number(settingsRow.annual_discount_percent),
      annualDiscountLabel: String(settingsRow.annual_discount_label),
      defaultTrialDays: Number(settingsRow.default_trial_days),
      maintenanceMode: Boolean(settingsRow.maintenance_mode),
      supportEmail: String(settingsRow.support_email),
    };
    const inquiries = isDemo ? [] : db.prepare('SELECT * FROM contact_inquiries ORDER BY created_at DESC LIMIT 50').all();

    res.json({ tenants, invoices, products, tickets, auditLogs, users, settings, inquiries });
  });

  router.post('/admin/clients', requireAuth, requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const { name, ownerName, email, phone, industryId, address, planId, billingCycle, subscriptionStatus } = req.body as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim() || typeof ownerName !== 'string' || !ownerName.trim() || typeof email !== 'string') {
      res.status(400).json({ error: 'Client business name, owner name, and email are required.' });
      return;
    }
    const now = new Date();
    const trialEnd = new Date(now.getTime() + 14 * 86400000);
    const tenantId = `tenant_${crypto.randomUUID().slice(0, 8)}`;
    const plan = ['starter', 'growth', 'professional', 'enterprise'].includes(String(planId)) ? String(planId) : 'starter';
    const cycle = billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
    const status = ['TRIAL', 'ACTIVE', 'SUSPENDED', 'EXPIRED'].includes(String(subscriptionStatus)) ? String(subscriptionStatus) : 'TRIAL';
    const industry = typeof industryId === 'string' && industryId ? industryId : 'restaurant-pos';

    db.prepare(`
      INSERT INTO tenants (id, name, owner_name, email, phone, industry_id, address, currency, plan_id, billing_cycle, subscription_status, trial_start_date, trial_end_date, renewal_date, vat_rate_bps, service_charge_bps, is_demo_tenant, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'BDT', ?, ?, ?, ?, ?, ?, 500, 500, ?, ?)
    `).run(
      tenantId,
      name.trim(),
      ownerName.trim(),
      email.trim().toLowerCase(),
      String(phone || '+880 1700-000000'),
      industry,
      String(address || 'Dhaka, Bangladesh'),
      plan,
      cycle,
      status,
      now.toISOString(),
      trialEnd.toISOString(),
      trialEnd.toISOString(),
      req.session!.isDemoSession ? 1 : 0,
      now.toISOString()
    );

    if (industry === 'restaurant-pos') {
      seedTenantRestaurantData(tenantId, now);
    }

    const planRow = db.prepare('SELECT monthly_price_minor FROM subscription_plans WHERE id = ?').get(plan) as
      | { monthly_price_minor: number | null }
      | undefined;
    const amt = status === 'TRIAL' ? 0 : planRow?.monthly_price_minor || 0;
    db.prepare(`
      INSERT INTO billing_invoices (id, invoice_number, tenant_id, tenant_name, plan_id, billing_cycle, amount_minor, status, issued_at, due_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `inv_${crypto.randomUUID().slice(0, 8)}`,
      `INV-${Date.now().toString().slice(-6)}`,
      tenantId,
      name.trim(),
      plan,
      cycle,
      amt,
      status === 'TRIAL' ? 'TRIAL' : 'PAID',
      now.toISOString(),
      trialEnd.toISOString()
    );

    recordAuditLog({
      tenantId,
      actorId: req.session!.userId,
      actorName: req.session!.name,
      actorRole: req.session!.role,
      action: 'CREATE_SAAS_CLIENT',
      entityType: 'TENANT',
      entityId: tenantId,
      details: `Created SaaS client ${name.trim()} on ${plan} (${status})`,
    });

    res.status(201).json({ ok: true, tenantId });
  });

  router.patch('/admin/clients/:tenantId', requireAuth, requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const tenant = db.prepare('SELECT * FROM tenants WHERE id = ?').get(req.params.tenantId) as Record<string, unknown> | undefined;
    if (!tenant) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    if (req.session!.isDemoSession && Number(tenant.is_demo_tenant) !== 1) {
      res.status(403).json({ error: 'Demo Super Admin sessions can only modify demo sandbox tenants.' });
      return;
    }
    const { subscriptionStatus, planId, industryId, billingCycle } = req.body as Record<string, unknown>;
    const nextStatus = typeof subscriptionStatus === 'string' ? subscriptionStatus : String(tenant.subscription_status);
    const nextPlan = typeof planId === 'string' ? planId : String(tenant.plan_id);
    const nextIndustry = typeof industryId === 'string' ? industryId : String(tenant.industry_id);
    const nextCycle = typeof billingCycle === 'string' ? billingCycle : String(tenant.billing_cycle);

    db.prepare('UPDATE tenants SET subscription_status = ?, plan_id = ?, industry_id = ?, billing_cycle = ? WHERE id = ?').run(
      nextStatus,
      nextPlan,
      nextIndustry,
      nextCycle,
      String(req.params.tenantId)
    );

    recordAuditLog({
      tenantId: String(req.params.tenantId),
      actorId: req.session!.userId,
      actorName: req.session!.name,
      actorRole: req.session!.role,
      action: 'UPDATE_SAAS_CLIENT',
      entityType: 'TENANT',
      entityId: String(req.params.tenantId),
      details: `Updated ${tenant.name}: status=${nextStatus}, plan=${nextPlan}, industry=${nextIndustry}`,
    });

    res.json({ ok: true });
  });

  router.patch('/admin/products/:productId', requireAuth, requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    if (req.session!.isDemoSession) {
      res.status(403).json({ error: 'Demo Super Admin sessions cannot change global SaaS product availability. Sign in with your production Super Admin account.' });
      return;
    }
    const { isEnabled, status } = req.body as { isEnabled?: boolean; status?: string };
    const cur = db.prepare('SELECT * FROM saas_products WHERE id = ?').get(req.params.productId) as Record<string, unknown> | undefined;
    if (!cur) {
      res.status(404).json({ error: 'SaaS product not found.' });
      return;
    }
    db.prepare('UPDATE saas_products SET is_enabled = ?, status = ? WHERE id = ?').run(
      typeof isEnabled === 'boolean' ? (isEnabled ? 1 : 0) : Number(cur.is_enabled),
      typeof status === 'string' ? status : String(cur.status),
      String(req.params.productId)
    );
    recordAuditLog({
      tenantId: null,
      actorId: req.session!.userId,
      actorName: req.session!.name,
      actorRole: req.session!.role,
      action: 'UPDATE_PRODUCT_ENTITLEMENT',
      entityType: 'SAAS_PRODUCT',
      entityId: String(req.params.productId),
      details: `Product ${cur.name} updated (enabled=${isEnabled}, status=${status})`,
    });
    res.json({ ok: true });
  });

  router.patch('/admin/settings', requireAuth, requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    if (req.session!.isDemoSession) {
      res.status(403).json({ error: 'Demo Super Admin sessions cannot modify global platform settings. Sign in with your production Super Admin account.' });
      return;
    }
    const { annualDiscountPercent, annualDiscountLabel, defaultTrialDays, maintenanceMode } = req.body as Record<string, unknown>;
    const cur = db.prepare("SELECT * FROM platform_settings WHERE id = 'default'").get() as Record<string, unknown>;
    db.prepare(`
      UPDATE platform_settings SET annual_discount_percent = ?, annual_discount_label = ?, default_trial_days = ?, maintenance_mode = ? WHERE id = 'default'
    `).run(
      typeof annualDiscountPercent === 'number' ? Math.max(0, Math.min(50, Math.round(annualDiscountPercent))) : Number(cur.annual_discount_percent),
      typeof annualDiscountLabel === 'string' ? annualDiscountLabel.slice(0, 120) : String(cur.annual_discount_label),
      typeof defaultTrialDays === 'number' ? Math.max(1, Math.min(60, Math.round(defaultTrialDays))) : Number(cur.default_trial_days),
      typeof maintenanceMode === 'boolean' ? (maintenanceMode ? 1 : 0) : Number(cur.maintenance_mode)
    );
    res.json({ ok: true });
  });

  router.patch('/admin/tickets/:ticketId', requireAuth, requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const { status } = req.body as { status: string };
    if (!['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(status)) {
      res.status(400).json({ error: 'Invalid ticket status.' });
      return;
    }
    if (req.session!.isDemoSession) {
      const ticket = db.prepare('SELECT st.id FROM support_tickets st JOIN tenants t ON st.tenant_id = t.id WHERE st.id = ? AND t.is_demo_tenant = 1').get(String(req.params.ticketId));
      if (!ticket) {
        res.status(403).json({ error: 'Demo Super Admin sessions can only update demo tenant tickets.' });
        return;
      }
    }
    db.prepare('UPDATE support_tickets SET status = ? WHERE id = ?').run(status, String(req.params.ticketId));
    res.json({ ok: true });
  });

  return router;
}
