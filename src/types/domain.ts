export type UserRole =
  | 'SUPER_ADMIN'
  | 'OWNER'
  | 'ADMIN'
  | 'MANAGER'
  | 'CASHIER'
  | 'KITCHEN_STAFF';

export type SubscriptionPlanId = 'free' | 'starter' | 'growth' | 'professional' | 'enterprise';
export type BillingCycle = 'MONTHLY' | 'YEARLY';
export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED';

export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
export type KitchenStatus = 'PENDING' | 'PREPARING' | 'READY' | 'SERVED' | 'CANCELLED';
export type OrderStatus = 'OPEN' | 'PAID' | 'REFUNDED' | 'VOIDED';
export type PaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';
export type PaymentMethod = 'CASH' | 'BKASH' | 'NAGAD' | 'CARD' | 'BANK_TRANSFER';
export type PaymentVerificationStatus = 'MANUAL_RECORDED' | 'PENDING' | 'VERIFIED' | 'FAILED';
export type SyncState = 'SYNCED' | 'PENDING' | 'SYNCING' | 'FAILED';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: UserRole;
  tenantId: string | null;
  isActive: boolean;
  emailVerified?: boolean;
  createdAt: string;
}

export interface TenantBusiness {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  industryId: string;
  address: string;
  currency: string;
  planId: SubscriptionPlanId;
  billingCycle: BillingCycle;
  subscriptionStatus: SubscriptionStatus;
  trialStartDate: string;
  trialEndDate: string;
  renewalDate: string;
  vatRateBps: number; // e.g. 500 = 5.00%
  serviceChargeBps: number; // e.g. 500 = 5.00%
  businessHours?: string;
  receiptFooter?: string;
  createdAt: string;
}

export interface SaaSProduct {
  id: string;
  code: string;
  indexNumber: string;
  name: string;
  tagline: string;
  description: string;
  status: 'LIVE' | 'LIVE_DEMO' | 'COMING_SOON';
  isEnabled: boolean;
  features: string[];
  plannedCapabilities: string[];
}

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  name: string;
  audience: string;
  monthlyPriceMinor: number | null; // null = Custom Pricing
  features: string[];
  limits: {
    branches: string;
    staff: string;
    menuItems: string;
    offlineSync: string;
  };
}

export interface MenuCategory {
  id: string;
  tenantId: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ProductVariation {
  id: string;
  name: string;
  priceDeltaMinor: number;
}

export interface ProductAddon {
  id: string;
  name: string;
  priceMinor: number;
}

export interface RecipeComponent {
  ingredientId: string;
  ingredientName?: string;
  unit?: string;
  quantity: number;
}

export type CostCalculationStatus = 'VERIFIED' | 'PARTIAL' | 'UNAVAILABLE';
export type CostCalculationMethod = 'RECIPE_BOM' | 'LEGACY_ESTIMATE' | 'UNAVAILABLE';
export type CostLineStatus =
  | 'VERIFIED'
  | 'MISSING_INGREDIENT'
  | 'MISSING_COST'
  | 'INVALID_UNIT'
  | 'INCOMPATIBLE_UNIT'
  | 'INVALID_QUANTITY';

export type OfflineSnapshotValidationStatus =
  | 'MATCHED'
  | 'RECALCULATED_FROM_SERVER'
  | 'STALE_CATALOG_DETECTED'
  | 'NOT_PROVIDED';

export interface OrderItemIngredientCostLine {
  ingredientId: string;
  ingredientName: string;
  recipeQuantity: number;
  recipeUnit: string;
  ingredientStockUnit: string | null;
  convertedQuantity: number | null;
  conversionFactor: number | null;
  unitCostPerStockUnitMinor: number | null;
  lineCostMinor: number;
  status: CostLineStatus;
  reason?: string;
}

export interface OrderItemCostSnapshot {
  unitCostMinor: number;
  totalCostMinor: number;
  currency: string;
  method: CostCalculationMethod;
  status: CostCalculationStatus;
  completenessRatio: number;
  verifiedComponentCount: number;
  totalComponentCount: number;
  recipeVersion: string;
  calculatedAt: string;
  catalogCachedAt?: string;
  source: 'SERVER_TRANSACTION' | 'OFFLINE_CACHE';
  offlineValidation?: OfflineSnapshotValidationStatus;
  offlineVarianceMinor?: number;
  offlineReportedTotalCostMinor?: number;
  warnings: string[];
  ingredientBreakdown: OrderItemIngredientCostLine[];
}

export interface MenuProduct {
  id: string;
  tenantId: string;
  categoryId: string;
  name: string;
  description: string;
  sku: string;
  regularPriceMinor: number;
  sellingPriceMinor: number;
  costPriceMinor: number;
  variations: ProductVariation[];
  addons: ProductAddon[];
  recipe: RecipeComponent[];
  recipeVersion?: string;
  isAvailable: boolean;
  isArchived: boolean;
  imageUrl?: string;
  /** Metadata present only on products mirrored from the universal catalog. */
  sourceUniversalCatalog?: boolean;
  universalKind?: 'PRODUCT' | 'SERVICE';
  /** Unit label from the universal catalog (kg, litre, hour, piece, etc.). */
  unit?: string;
  trackStock?: boolean;
  currentStock?: number | null;
}

export interface RestaurantTable {
  id: string;
  tenantId: string;
  tableNumber: string;
  section: string;
  capacity: number;
  status: 'AVAILABLE' | 'OCCUPIED' | 'BILL_PENDING' | 'RESERVED';
  guestCount: number;
  activeOrderId: string | null;
  reservationName?: string;
  reservationTime?: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  variationName?: string;
  addonNames: string[];
  addonTotalMinor: number;
  itemDiscountMinor: number;
  lineTotalMinor: number;
  costEstimateMinor: number;
  costSnapshot?: OrderItemCostSnapshot;
  notes?: string;
}

export interface PaymentRecord {
  id: string;
  method: PaymentMethod;
  amountMinor: number;
  reference: string;
  accountId?: string;
  isManualRecord?: boolean;
  verificationStatus?: PaymentVerificationStatus;
  recordedByUid?: string;
  recordedByName?: string;
  idempotencyKey?: string;
  recordedAt: string;
}

export interface PaymentLedgerEntry {
  id: string;
  tenantId: string;
  ownerUid?: string;
  orderId: string;
  orderNumber: string;
  idempotencyKey: string;
  method: PaymentMethod;
  amountMinor: number;
  appliedMinor: number;
  changeMinor: number;
  reference: string;
  verificationStatus: PaymentVerificationStatus;
  recordedByUid: string;
  recordedByName: string;
  source: 'COUNTER' | 'SETTLE' | 'CLOUD_FUNCTION' | 'OFFLINE_SYNC';
  createdAt: string;
}

export interface SettlementRequestRecord {
  id: string;
  tenantId: string;
  orderId: string;
  idempotencyKey: string;
  addedMinor: number;
  nextStatus: OrderStatus;
  nextPaymentStatus: PaymentStatus;
  createdAt: string;
}

export interface PosOrder {
  id: string;
  clientUuid: string;
  orderNumber: string;
  tenantId: string;
  orderType: OrderType;
  tableId: string | null;
  tableNumber: string | null;
  guestCount: number;
  customerId: string | null;
  customerName: string | null;
  staffId: string;
  staffName: string;
  items: OrderItem[];
  subtotalMinor: number;
  itemDiscountsMinor: number;
  billDiscountMinor: number;
  taxMinor: number;
  serviceChargeMinor: number;
  totalMinor: number;
  paidMinor: number;
  refundedMinor?: number;
  refundStatus?: 'PARTIALLY_REFUNDED' | 'REFUNDED';
  changeMinor: number;
  payments: PaymentRecord[];
  /** Locally queued tender only; never included in server-settled paidMinor/paymentStatus. */
  pendingPayments?: PaymentRecord[];
  paymentStatus?: PaymentStatus;
  loyaltyAwarded?: boolean;
  status: OrderStatus;
  kitchenStatus: KitchenStatus;
  priority: 'NORMAL' | 'HIGH';
  notes: string;
  stockDeducted: boolean;
  stockReversed: boolean;
  syncState: SyncState;
  syncError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Ingredient {
  id: string;
  tenantId: string;
  name: string;
  unit: string;
  currentStock: number;
  minStockLevel: number;
  costPerUnitMinor: number;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  tenantId: string;
  ingredientId: string;
  ingredientName: string;
  type: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'ORDER_DEDUCTION' | 'REFUND_REVERSAL' | 'WASTE' | 'PURCHASE_RECEIPT' | 'PURCHASE_RETURN';
  quantityDelta: number;
  unit: string;
  referenceId: string;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  tenantId: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  outstandingBalanceMinor: number;
}

export interface PurchaseOrderItem {
  ingredientId?: string;
  catalogItemId?: string;
  itemType?: 'INGREDIENT' | 'CATALOG_ITEM';
  ingredientName: string;
  unit: string;
  quantity: number;
  unitCostMinor: number;
  totalMinor: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  tenantId: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseOrderItem[];
  totalMinor: number;
  paidMinor: number;
  status: 'DRAFT' | 'ORDERED' | 'RECEIVED' | 'RETURNED';
  createdAt: string;
  receivedAt?: string;
}

export interface CustomerProfile {
  id: string;
  tenantId: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  loyaltyPoints: number;
  segment: 'NEW' | 'REGULAR' | 'VIP';
  createdAt: string;
}

export interface StaffMember {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  phone: string;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  isActive: boolean;
  inviteStatus?: 'LINKED' | 'PENDING_INVITE' | 'REVOKED';
  shift: string;
  todayAttendance: 'PRESENT' | 'LATE' | 'ABSENT' | 'OFF_DUTY';
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  tenantId: string;
  category: 'INGREDIENTS' | 'RENT' | 'UTILITIES' | 'SALARIES' | 'MAINTENANCE' | 'MARKETING' | 'OTHER';
  title: string;
  amountMinor: number;
  notes: string;
  recordedBy: string;
  incurredAt: string;
}

export interface SupportTicket {
  id: string;
  tenantId: string;
  tenantName: string;
  subject: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string | null;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface SyncQueueItem {
  clientUuid: string;
  tenantId: string;
  type: 'CREATE_ORDER' | 'UPDATE_KITCHEN_STATUS' | 'SETTLE_ORDER' | 'REFUND_ORDER' | 'VOID_ORDER';
  payload: Record<string, unknown>;
  status: 'PENDING' | 'SYNCING' | 'FAILED' | 'SYNCED';
  retryCount: number;
  lastError?: string;
  nextRetryAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformSettings {
  annualDiscountPercent: number;
  annualDiscountLabel: string;
  defaultTrialDays: number;
  maintenanceMode: boolean;
  supportEmail: string;
}

export interface BillingInvoice {
  id: string;
  invoiceNumber: string;
  tenantId: string;
  tenantName: string;
  planId: SubscriptionPlanId;
  billingCycle: BillingCycle;
  amountMinor: number;
  status: 'PAID' | 'TRIAL' | 'PENDING' | 'OVERDUE';
  issuedAt: string;
  dueDate: string;
}
