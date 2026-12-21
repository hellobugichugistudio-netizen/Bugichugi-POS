import { apiRequest, getActiveSessionUser } from './api';
import type {
  BusinessCategory,
  BusinessProfile,
  CustomFieldDefinition,
  UniversalCatalogCategory,
  UniversalCatalogItem,
} from '../types/universalBusiness';
import { validateBusinessProfile, validateCatalogItem } from '../types/universalBusiness';

type RecordType =
  | 'businessProfiles'
  | 'businessCategories'
  | 'catalogCategories'
  | 'catalogItems'
  | 'customFieldDefinitions'
  | 'suppliers'
  | 'purchaseOrders'
  | 'supplierPayments'
  | 'expenses'
  | 'cashLedger'
  | 'refunds'
  | 'cashAccounts'
  | 'cashClosings'
  | 'bankStatementTransactions';

type Versioned<T> = T & { id: string; tenantId: string; version: number };

function assertTenant(tenantId: string): void {
  if (!tenantId || tenantId.length > 128) throw new Error('A valid tenant ID is required.');
  if (getActiveSessionUser()?.tenantId !== tenantId) throw new Error('Cross-tenant access blocked.');
}

function assertTenantOwnership(tenantId: string, value: { tenantId: string }): void {
  if (value.tenantId !== tenantId) throw new Error('Cross-tenant write blocked.');
}

async function listRecords<T extends { id: string; tenantId: string }>(
  tenantId: string,
  type: RecordType,
): Promise<Array<Versioned<T>>> {
  assertTenant(tenantId);
  const response = await apiRequest<{ records: Array<Versioned<T>> }>(
    `/records?type=${encodeURIComponent(type)}&limit=500`,
  );
  return response.records || [];
}

async function saveRecord<T extends { id: string; tenantId: string }>(
  tenantId: string,
  type: RecordType,
  value: T,
): Promise<void> {
  assertTenant(tenantId);
  assertTenantOwnership(tenantId, value);
  const existing = (await listRecords<T>(tenantId, type)).find((item) => item.id === value.id);
  if (existing) {
    await apiRequest('/records', {
      method: 'PUT',
      body: JSON.stringify({ type, id: value.id, expectedVersion: existing.version, data: value }),
    });
    return;
  }
  await apiRequest('/records', {
    method: 'POST',
    body: JSON.stringify({ type, id: value.id, data: value }),
  });
}

export async function getBusinessProfile(tenantId: string): Promise<BusinessProfile | null> {
  const records = await listRecords<BusinessProfile>(tenantId, 'businessProfiles');
  return records.find((item) => item.id === 'primary') || null;
}

export async function saveBusinessProfile(profile: BusinessProfile): Promise<void> {
  const result = validateBusinessProfile(profile);
  if (!result.valid) throw new Error(result.errors.join(' '));
  assertTenantOwnership(profile.tenantId, profile);
  const existing = await getBusinessProfile(profile.tenantId);
  const now = new Date().toISOString();
  await saveRecord(profile.tenantId, 'businessProfiles', {
    ...profile,
    id: 'primary',
    createdAt: existing?.createdAt || profile.createdAt || now,
    updatedAt: now,
  });
}

export async function saveBusinessCategory(category: BusinessCategory): Promise<void> {
  assertTenantOwnership(category.tenantId, category);
  if (!category.name.trim() || category.name.trim().length > 100) throw new Error('Category name must be between 1 and 100 characters.');
  const existing = (await listRecords<BusinessCategory>(category.tenantId, 'businessCategories')).find((item) => item.id === category.id);
  const now = new Date().toISOString();
  await saveRecord(category.tenantId, 'businessCategories', {
    ...category,
    name: category.name.trim(),
    createdAt: existing?.createdAt || category.createdAt || now,
    updatedAt: now,
  });
}

export async function listBusinessCategories(tenantId: string): Promise<BusinessCategory[]> {
  return (await listRecords<BusinessCategory>(tenantId, 'businessCategories')).filter((item) => item.isActive);
}

export async function saveUniversalCatalogCategory(category: UniversalCatalogCategory): Promise<void> {
  assertTenantOwnership(category.tenantId, category);
  if (!category.name.trim() || category.name.trim().length > 100) throw new Error('Catalog category name is required.');
  const existing = (await listRecords<UniversalCatalogCategory>(category.tenantId, 'catalogCategories')).find((item) => item.id === category.id);
  const now = new Date().toISOString();
  await saveRecord(category.tenantId, 'catalogCategories', {
    ...category,
    name: category.name.trim(),
    createdAt: existing?.createdAt || category.createdAt || now,
    updatedAt: now,
  });
}

export async function listUniversalCatalogCategories(tenantId: string): Promise<UniversalCatalogCategory[]> {
  return (await listRecords<UniversalCatalogCategory>(tenantId, 'catalogCategories')).filter((item) => item.isActive);
}

export async function saveUniversalCatalogItem(item: UniversalCatalogItem): Promise<void> {
  const result = validateCatalogItem(item);
  if (!result.valid) throw new Error(result.errors.join(' '));
  assertTenantOwnership(item.tenantId, item);
  const existing = (await listRecords<UniversalCatalogItem>(item.tenantId, 'catalogItems')).find((record) => record.id === item.id);
  const now = new Date().toISOString();
  await saveRecord(item.tenantId, 'catalogItems', {
    ...item,
    createdAt: existing?.createdAt || item.createdAt || now,
    updatedAt: now,
  });
}

export async function listUniversalCatalogItems(tenantId: string): Promise<UniversalCatalogItem[]> {
  // Return inactive records too so currency cannot be changed after historical catalog entries exist.
  return listRecords<UniversalCatalogItem>(tenantId, 'catalogItems');
}

export interface UniversalStockMovement {
  id: string;
  type: 'OPENING' | 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'SALE' | 'SALE_REVERSAL';
  quantityDelta: number;
  previousBalance: number;
  resultingBalance: number;
  reason: string;
  actorName: string;
  createdAt: string;
}

export async function listUniversalStockMovements(itemId: string): Promise<UniversalStockMovement[]> {
  if (!itemId) throw new Error('A catalog item is required.');
  const response=await apiRequest<{movements:UniversalStockMovement[]}>(`/pos/inventory/universal-movements?itemId=${encodeURIComponent(itemId)}&limit=30`);
  return response.movements || [];
}

export async function adjustUniversalCatalogStock(input: {
  itemId: string;
  movementType: 'STOCK_IN' | 'STOCK_OUT';
  quantity: number;
  reason: string;
  idempotencyKey: string;
}): Promise<{ currentStock: number; deduplicated?: boolean }> {
  if (!input.itemId || !Number.isFinite(input.quantity) || input.quantity <= 0) throw new Error('Enter a positive stock quantity.');
  const response = await apiRequest<{ currentStock: number; deduplicated?: boolean }>('/pos/inventory/universal-adjust', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return response;
}

export async function saveCustomFieldDefinition(field: CustomFieldDefinition): Promise<void> {
  assertTenantOwnership(field.tenantId, field);
  if (!field.label.trim() || field.label.trim().length > 80) throw new Error('Custom field label must be between 1 and 80 characters.');
  if (field.fieldType === 'SELECT' && (field.options.length === 0 || field.options.length > 30)) {
    throw new Error('Select fields need between 1 and 30 options.');
  }
  const existing = (await listRecords<CustomFieldDefinition>(field.tenantId, 'customFieldDefinitions')).find((item) => item.id === field.id);
  const now = new Date().toISOString();
  await saveRecord(field.tenantId, 'customFieldDefinitions', {
    ...field,
    createdAt: existing?.createdAt || field.createdAt || now,
    updatedAt: now,
  });
}

export async function listCustomFieldDefinitions(tenantId: string, entity: CustomFieldDefinition['entity']): Promise<CustomFieldDefinition[]> {
  return (await listRecords<CustomFieldDefinition>(tenantId, 'customFieldDefinitions'))
    .filter((item) => item.entity === entity && item.isActive);
}


export interface UniversalSupplier {
  id: string;
  tenantId: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  outstandingBalanceMinor: number;
  creditBalanceMinor?: number;
}

export interface UniversalPurchaseOrderItem {
  itemType: 'CATALOG_ITEM' | 'INGREDIENT';
  catalogItemId?: string;
  ingredientId?: string;
  ingredientName: string;
  unit: string;
  quantity: number;
  unitCostMinor: number;
  totalMinor: number;
}

export interface UniversalPurchaseOrder {
  id: string;
  tenantId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  items: UniversalPurchaseOrderItem[];
  totalMinor: number;
  paidMinor: number;
  status: 'ORDERED' | 'RECEIVED' | 'RETURNED';
  createdAt: string;
  receivedAt?: string;
}

export async function listUniversalSuppliers(tenantId: string): Promise<UniversalSupplier[]> {
  return listRecords<UniversalSupplier>(tenantId, 'suppliers');
}

export async function listUniversalPurchaseOrders(tenantId: string): Promise<UniversalPurchaseOrder[]> {
  return listRecords<UniversalPurchaseOrder>(tenantId, 'purchaseOrders');
}

export async function createUniversalSupplier(input: {
  name: string; contactPerson?: string; phone?: string; email?: string; address?: string;
}): Promise<void> {
  if (!input.name.trim()) throw new Error('Supplier name is required.');
  await apiRequest('/pos/suppliers', { method: 'POST', body: JSON.stringify(input) });
}

export async function createUniversalPurchaseOrder(input: {
  supplierId: string;
  items: Array<{ catalogItemId: string; quantity: number; unitCostMinor: number }>;
}): Promise<{ id: string; poNumber: string; totalMinor: number }> {
  if (!input.supplierId || !input.items.length) throw new Error('Choose a supplier and at least one stock item.');
  return apiRequest('/pos/purchase-orders', { method: 'POST', body: JSON.stringify(input) });
}

export async function receiveUniversalPurchaseOrder(id: string): Promise<void> {
  if (!id) throw new Error('Purchase order is required.');
  await apiRequest(`/pos/purchase-orders/${encodeURIComponent(id)}/receive`, { method: 'POST' });
}

export async function returnUniversalPurchaseOrder(id: string): Promise<void> {
  if (!id) throw new Error('Purchase order is required.');
  await apiRequest(`/pos/purchase-orders/${encodeURIComponent(id)}/return`, { method: 'POST' });
}


export interface UniversalSupplierPayment {
  id: string;
  tenantId: string;
  supplierId: string;
  supplierName: string;
  amountMinor: number;
  idempotencyKey: string;
  allocations: Array<{ purchaseOrderId: string; poNumber: string; amountMinor: number }>;
  method: string;
  reference?: string;
  note?: string;
  createdAt: string;
  createdBy?: string;
}

export async function listUniversalSupplierPayments(tenantId: string): Promise<UniversalSupplierPayment[]> {
  return listRecords<UniversalSupplierPayment>(tenantId, 'supplierPayments');
}

export async function createUniversalSupplierPayment(input: {
  supplierId: string;
  accountId: string;
  amountMinor: number;
  idempotencyKey: string;
  method: string;
  reference?: string;
}): Promise<{ paymentId: string; outstandingBalanceMinor: number; appliedMinor: number; duplicate?: boolean }> {
  if (!input.supplierId || !input.accountId || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || input.idempotencyKey.length < 8) {
    throw new Error('Choose a supplier and enter a valid payment amount.');
  }
  return apiRequest(`/pos/suppliers/${encodeURIComponent(input.supplierId)}/pay`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}


export interface UniversalExpense {
  id: string;
  tenantId: string;
  title: string;
  category: string;
  amountMinor: number;
  method: string;
  accountId: string;
  notes?: string;
  incurredAt: string;
  createdAt?: string;
}

export interface UniversalCashLedgerEntry {
  id: string;
  tenantId: string;
  entryType: 'SUPPLIER_PAYMENT' | 'EXPENSE' | 'CUSTOMER_REFUND' | 'OPENING_BALANCE' | 'CASH_RECONCILIATION';
  direction: 'OUT' | 'IN';
  amountMinor: number;
  accountId?: string;
  method: string;
  category: string;
  description: string;
  reference?: string;
  sourceType: string;
  sourceId: string;
  createdAt: string;
}

export async function listUniversalExpenses(tenantId: string): Promise<UniversalExpense[]> {
  return listRecords<UniversalExpense>(tenantId, 'expenses');
}

export async function listUniversalCashLedger(tenantId: string): Promise<UniversalCashLedgerEntry[]> {
  return listRecords<UniversalCashLedgerEntry>(tenantId, 'cashLedger');
}

export interface UniversalBankStatementTransaction {
  id: string;
  tenantId: string;
  accountId: string;
  accountName: string;
  transactionDate: string;
  description: string;
  amountMinor: number;
  direction: 'IN' | 'OUT';
  reference?: string;
  importBatchId: string;
  importedAt: string;
  matchStatus: 'UNMATCHED' | 'MATCHED' | 'RESOLVED';
  resolution?: 'BANK_FEE' | 'IGNORED';
  resolutionReason?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  matchedLedgerEntryId?: string;
  matchedAt?: string;
}

export async function listUniversalBankStatementTransactions(tenantId: string): Promise<Array<UniversalBankStatementTransaction & { version: number }>> {
  return listRecords<UniversalBankStatementTransaction>(tenantId, 'bankStatementTransactions');
}

export async function createUniversalBankStatementTransaction(value: UniversalBankStatementTransaction): Promise<void> {
  assertTenant(value.tenantId);
  assertTenantOwnership(value.tenantId, value);
  await apiRequest('/records', {
    method: 'POST',
    body: JSON.stringify({ type: 'bankStatementTransactions', id: value.id, data: value }),
  });
}

export async function matchUniversalBankStatementTransaction(input: {
  tenantId: string;
  transaction: UniversalBankStatementTransaction & { version: number };
  ledgerEntryId: string;
}): Promise<void> {
  assertTenant(input.tenantId);
  assertTenantOwnership(input.tenantId, input.transaction);
  await apiRequest('/finance/bank-statement-matches', {
    method: 'POST',
    body: JSON.stringify({
      statementTransactionId: input.transaction.id,
      ledgerEntryId: input.ledgerEntryId,
      expectedVersion: input.transaction.version,
    }),
  });
}

export async function resolveUniversalBankStatementTransaction(input: {
  tenantId: string;
  transaction: UniversalBankStatementTransaction & { version: number };
  resolution: 'BANK_FEE' | 'IGNORED';
  reason: string;
}): Promise<void> {
  assertTenant(input.tenantId);
  assertTenantOwnership(input.tenantId, input.transaction);
  if (!['BANK_FEE', 'IGNORED'].includes(input.resolution) || input.reason.trim().length < 3 || input.reason.trim().length > 300) throw new Error('Choose a valid review outcome and enter a reason (3–300 characters).');
  await apiRequest('/finance/bank-statement-resolutions', { method: 'POST', body: JSON.stringify({
    statementTransactionId: input.transaction.id, expectedVersion: input.transaction.version,
    resolution: input.resolution, reason: input.reason.trim(),
  }) });
}

export interface UniversalRefundRecord {
  id: string;
  tenantId: string;
  orderId: string;
  orderNumber: string;
  amountMinor: number;
  method: string;
  accountId: string;
  reference?: string;
  reason?: string;
  returnedItems: Array<{ productId: string; quantity: number }>;
  createdAt: string;
  createdBy?: string;
}

export async function listUniversalRefunds(tenantId: string): Promise<UniversalRefundRecord[]> {
  return listRecords<UniversalRefundRecord>(tenantId, 'refunds');
}

export async function createUniversalExpense(input: {
  title: string;
  category: string;
  amountMinor: number;
  method: string;
  accountId: string;
  notes?: string;
  idempotencyKey: string;
}): Promise<{ id: string; duplicate?: boolean }> {
  if (!input.title.trim() || !input.accountId || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || input.idempotencyKey.length < 8) {
    throw new Error('Enter an expense title and a valid positive amount.');
  }
  return apiRequest('/pos/expenses', { method: 'POST', body: JSON.stringify(input) });
}


export interface UniversalCashAccount {
  id: string;
  tenantId: string;
  name: string;
  accountType: 'CASH' | 'BANK' | 'MOBILE_WALLET';
  openingBalanceMinor: number;
  isActive: boolean;
  createdAt: string;
}

export interface UniversalCashClosing {
  id: string;
  tenantId: string;
  accountId: string;
  accountName: string;
  accountType: string;
  businessDate: string;
  openingBalanceMinor: number;
  cashInMinor: number;
  cashOutMinor: number;
  expectedBalanceMinor: number;
  countedBalanceMinor: number;
  varianceMinor: number;
  closedAt: string;
  closedBy: string;
}

export async function listUniversalCashAccounts(tenantId: string): Promise<UniversalCashAccount[]> {
  return listRecords<UniversalCashAccount>(tenantId, 'cashAccounts');
}

export async function listUniversalCashClosings(tenantId: string): Promise<UniversalCashClosing[]> {
  return listRecords<UniversalCashClosing>(tenantId, 'cashClosings');
}

export async function createUniversalCashAccount(input: {
  name: string;
  accountType: UniversalCashAccount['accountType'];
  openingBalanceMinor: number;
  idempotencyKey: string;
}): Promise<{ id: string; duplicate?: boolean }> {
  if (!input.name.trim() || !Number.isSafeInteger(input.openingBalanceMinor) || input.openingBalanceMinor < 0 || input.idempotencyKey.length < 8) {
    throw new Error('Enter an account name and a valid opening balance.');
  }
  return apiRequest('/pos/cash-accounts', { method: 'POST', body: JSON.stringify(input) });
}

export async function closeUniversalCashDay(input: {
  accountId: string;
  businessDate: string;
  countedBalanceMinor: number;
  idempotencyKey: string;
}): Promise<{ id: string; expectedBalanceMinor: number; countedBalanceMinor: number; varianceMinor: number; duplicate?: boolean }> {
  if (!input.accountId || !/^\\d{4}-\\d{2}-\\d{2}$/.test(input.businessDate) || !Number.isSafeInteger(input.countedBalanceMinor) || input.countedBalanceMinor < 0 || input.idempotencyKey.length < 8) {
    throw new Error('Select an account and enter a valid counted balance.');
  }
  return apiRequest(`/pos/cash-accounts/${encodeURIComponent(input.accountId)}/close`, { method: 'POST', body: JSON.stringify(input) });
}
