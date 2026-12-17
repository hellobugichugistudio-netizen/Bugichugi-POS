import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, BOOTSTRAP_OWNER_EMAIL, handleFirestoreError, OperationType, testConnection } from './firebase';
import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_SAAS_PRODUCTS,
  DEFAULT_SUBSCRIPTION_PLANS,
} from './platformDefaults';
import type {
  AuditLogEntry,
  BillingInvoice,
  CustomerProfile,
  ExpenseRecord,
  Ingredient,
  InventoryMovement,
  KitchenStatus,
  MenuCategory,
  MenuProduct,
  PaymentMethod,
  PaymentVerificationStatus,
  PlatformSettings,
  PosOrder,
  PurchaseOrder,
  RestaurantTable,
  SaaSProduct,
  StaffMember,
  SubscriptionPlan,
  SubscriptionPlanId,
  SubscriptionStatus,
  Supplier,
  SupportTicket,
  TenantBusiness,
  UserAccount,
  UserRole,
} from '../types/domain';
import { ApiError } from './api';
import { isFirestoreTransientNetworkError } from '../utils/networkErrors';
import {
  computeRecipeVersion,
  convertRecipeQuantityToIngredientUnit,
  evaluateProductRecipeCost,
  reconcileOfflineCostSnapshot,
  roundIngredientQuantity,
} from './recipeCosting';
import {
  computeSettlementTransition,
  derivePaymentStatus,
  SettlementValidationError,
  type RawPaymentInput,
} from './paymentSettlement';
import { callAuthoritativeSettlementFunction } from './settlementClient';

export { isFirestoreTransientNetworkError };

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface FirestoreDriver {
  db: typeof db;
  arrayUnion: typeof arrayUnion;
  collection: typeof collection;
  doc: typeof doc;
  getDoc: typeof getDoc;
  getDocFromServer: typeof getDocFromServer;
  getDocs: typeof getDocs;
  limit: typeof limit;
  orderBy: typeof orderBy;
  query: typeof query;
  runTransaction: typeof runTransaction;
  serverTimestamp: typeof serverTimestamp;
  setDoc: typeof setDoc;
  updateDoc: typeof updateDoc;
  where: typeof where;
  writeBatch: typeof writeBatch;
}

const DEFAULT_FIRESTORE_DRIVER: FirestoreDriver = {
  db,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
};

let fs: FirestoreDriver = DEFAULT_FIRESTORE_DRIVER;

export function setFirestoreDriverForTesting(driver: FirestoreDriver | null): void {
  fs = driver ?? DEFAULT_FIRESTORE_DRIVER;
}

export function normalizeEmailLower(email: string | null | undefined): string {
  return String(email || '').trim().toLowerCase();
}

export function isStrictBootstrappedOwnerEmail(
  email: string | null | undefined,
  emailVerified?: boolean | null
): boolean {
  return emailVerified === true && normalizeEmailLower(email) === BOOTSTRAP_OWNER_EMAIL;
}

function requireRole(user: UserAccount, allowedRoles: UserRole[], message: string): void {
  if (user.role === 'SUPER_ADMIN') {
    if (!isStrictBootstrappedOwnerEmail(user.email, true)) {
      throw new ApiError('Super Admin access is strictly restricted to hello.bugichugistudio@gmail.com.', 403);
    }
    return;
  }
  if (!allowedRoles.includes(user.role)) {
    throw new ApiError(message, 403);
  }
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function rethrowFirestoreError(err: unknown, operationType: OperationType, path: string | null): never {
  if (err instanceof ApiError) throw err;
  const isNetwork = isFirestoreTransientNetworkError(err);
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const status = isNetwork ? 0 : code.includes('permission-denied') ? 403 : 500;
  try {
    handleFirestoreError(err, operationType, path);
  } catch (loggedErr) {
    const msg = loggedErr instanceof Error ? loggedErr.message : String(err);
    throw new ApiError(msg, status, isNetwork);
  }
}

function hydrateTenantDoc(d: DocumentData): TenantBusiness {
  const rawStatus = String(d.subscriptionStatus || 'TRIAL') as SubscriptionStatus;
  const trialEndDate = String(d.trialEndDate || '');
  const isTrialExpired =
    rawStatus === 'TRIAL' && trialEndDate && Number.isFinite(Date.parse(trialEndDate)) && Date.parse(trialEndDate) < Date.now();
  const subscriptionStatus: SubscriptionStatus = isTrialExpired ? 'EXPIRED' : rawStatus;

  return {
    id: String(d.id),
    name: String(d.name),
    ownerName: String(d.ownerName),
    email: String(d.email),
    phone: String(d.phone || ''),
    industryId: String(d.industryId || 'restaurant-pos'),
    address: String(d.address || ''),
    currency: String(d.currency || 'BDT'),
    planId: String(d.planId || 'growth') as SubscriptionPlanId,
    billingCycle: String(d.billingCycle || 'MONTHLY') as 'MONTHLY' | 'YEARLY',
    subscriptionStatus,
    trialStartDate: String(d.trialStartDate),
    trialEndDate,
    renewalDate: String(d.renewalDate),
    vatRateBps: Number(d.vatRateBps ?? 500),
    serviceChargeBps: Number(d.serviceChargeBps ?? 500),
    businessHours: typeof d.businessHours === 'string' ? d.businessHours : undefined,
    receiptFooter: typeof d.receiptFooter === 'string' ? d.receiptFooter : undefined,
    createdAt: tsToIso(d.createdAt),
  };
}

function hydrateOrderDoc(d: DocumentData): PosOrder {
  const totalMinor = Number(d.totalMinor || 0);
  const paidMinor = Number(d.paidMinor || 0);
  const status = (String(d.status || 'PAID') === 'PARTIAL' ? 'OPEN' : String(d.status || 'PAID')) as PosOrder['status'];
  const rawPayStatus = String(d.paymentStatus || '');
  const paymentStatus =
    rawPayStatus === 'UNPAID' || rawPayStatus === 'PARTIALLY_PAID' || rawPayStatus === 'PAID'
      ? rawPayStatus
      : derivePaymentStatus({ totalMinor, paidMinor, orderStatus: status });

  const payments = Array.isArray(d.payments)
    ? d.payments.map((p: Record<string, unknown>) => {
        const method = String(p.method || 'CASH') as PaymentMethod;
        const ver = String(p.verificationStatus || '');
        return {
          id: String(p.id || ''),
          method,
          amountMinor: Number(p.amountMinor || 0),
          reference: String(p.reference || ''),
          isManualRecord: Boolean(p.isManualRecord ?? method !== 'CASH'),
          verificationStatus: (
            ver === 'MANUAL_RECORDED' || ver === 'PENDING' || ver === 'VERIFIED' || ver === 'FAILED'
              ? ver
              : 'MANUAL_RECORDED'
          ) as PaymentVerificationStatus,
          recordedByUid: typeof p.recordedByUid === 'string' ? p.recordedByUid : undefined,
          recordedByName: typeof p.recordedByName === 'string' ? p.recordedByName : undefined,
          idempotencyKey: typeof p.idempotencyKey === 'string' ? p.idempotencyKey : undefined,
          recordedAt: String(p.recordedAt || ''),
        };
      })
    : [];

  return {
    id: String(d.id),
    clientUuid: String(d.clientUuid),
    orderNumber: String(d.orderNumber),
    tenantId: String(d.tenantId),
    orderType: String(d.orderType) as PosOrder['orderType'],
    tableId: d.tableId ? String(d.tableId) : null,
    tableNumber: d.tableNumber ? String(d.tableNumber) : null,
    guestCount: Number(d.guestCount || 1),
    customerId: d.customerId ? String(d.customerId) : null,
    customerName: d.customerName ? String(d.customerName) : null,
    staffId: String(d.staffId || ''),
    staffName: String(d.staffName || ''),
    items: Array.isArray(d.items) ? d.items : [],
    subtotalMinor: Number(d.subtotalMinor || 0),
    itemDiscountsMinor: Number(d.itemDiscountsMinor || 0),
    billDiscountMinor: Number(d.billDiscountMinor || 0),
    taxMinor: Number(d.taxMinor || 0),
    serviceChargeMinor: Number(d.serviceChargeMinor || 0),
    totalMinor,
    paidMinor,
    changeMinor: Number(d.changeMinor || 0),
    payments,
    paymentStatus,
    loyaltyAwarded: Boolean(d.loyaltyAwarded),
    status,
    kitchenStatus: String(d.kitchenStatus || 'PENDING') as KitchenStatus,
    priority: (d.priority === 'HIGH' ? 'HIGH' : 'NORMAL'),
    notes: String(d.notes || ''),
    stockDeducted: Boolean(d.stockDeducted),
    stockReversed: Boolean(d.stockReversed),
    syncState: 'SYNCED',
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export async function checkFirestoreHealth(): Promise<{
  ok: boolean;
  backendConnected: boolean;
  hasClaimedAdmin: boolean;
  requiresClaimCode: boolean;
}> {
  const connected = await testConnection();
  let hasClaimedAdmin = false;
  if (connected) {
    try {
      const claimSnap = await fs.getDocFromServer(fs.doc(fs.db, 'platformMeta', 'adminClaim'));
      hasClaimedAdmin = claimSnap.exists() && claimSnap.data()?.status === 'CLAIMED';
    } catch {
      hasClaimedAdmin = false;
    }
  }
  return {
    ok: connected,
    backendConnected: connected,
    hasClaimedAdmin,
    requiresClaimCode: false,
  };
}

export async function fetchPublicCatalogFromFirestore(): Promise<{
  products: SaaSProduct[];
  plans: SubscriptionPlan[];
  settings: PlatformSettings;
}> {
  try {
    const [prodSnap, planSnap, cfgSnap] = await Promise.all([
      fs.getDocs(fs.collection(fs.db, 'saasProducts')),
      fs.getDocs(fs.collection(fs.db, 'subscriptionPlans')),
      fs.getDoc(fs.doc(fs.db, 'platformConfig', 'default')),
    ]);

    const products = prodSnap.empty
      ? DEFAULT_SAAS_PRODUCTS
      : (prodSnap.docs.map((d) => d.data() as SaaSProduct).sort((a, b) => a.indexNumber.localeCompare(b.indexNumber)));

    const orderIdx: Record<string, number> = { starter: 0, growth: 1, professional: 2, enterprise: 3 };
    const plans = planSnap.empty
      ? DEFAULT_SUBSCRIPTION_PLANS
      : (planSnap.docs.map((d) => d.data() as SubscriptionPlan).sort((a, b) => (orderIdx[a.id] ?? 9) - (orderIdx[b.id] ?? 9)));

    const settings = cfgSnap.exists()
      ? ({
          annualDiscountPercent: Number(cfgSnap.data().annualDiscountPercent ?? 0),
          annualDiscountLabel: String(cfgSnap.data().annualDiscountLabel || DEFAULT_PLATFORM_SETTINGS.annualDiscountLabel),
          defaultTrialDays: Number(cfgSnap.data().defaultTrialDays ?? 14),
          maintenanceMode: Boolean(cfgSnap.data().maintenanceMode),
          supportEmail: String(cfgSnap.data().supportEmail || DEFAULT_PLATFORM_SETTINGS.supportEmail),
        } as PlatformSettings)
      : DEFAULT_PLATFORM_SETTINGS;

    return { products, plans, settings };
  } catch {
    return {
      products: DEFAULT_SAAS_PRODUCTS,
      plans: DEFAULT_SUBSCRIPTION_PLANS,
      settings: DEFAULT_PLATFORM_SETTINGS,
    };
  }
}

export async function submitContactInquiryToFirestore(payload: {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  topic?: string;
  message: string;
}): Promise<{ ok: true; inquiryId: string; message: string }> {
  const name = String(payload.name || '').trim();
  const email = String(payload.email || '').trim();
  const message = String(payload.message || '').trim();
  if (!name || !email.includes('@') || !message) {
    throw new ApiError('Valid name, email, and message are required.', 400);
  }
  const id = `inq_${crypto.randomUUID().slice(0, 12)}`;
  const path = `contactInquiries/${id}`;
  try {
    await fs.setDoc(fs.doc(fs.db, 'contactInquiries', id), {
      id,
      name: name.slice(0, 120),
      email: email.slice(0, 160),
      phone: String(payload.phone || '').trim().slice(0, 40),
      company: String(payload.company || '').trim().slice(0, 160),
      topic: String(payload.topic || 'General Inquiry').trim().slice(0, 80),
      message: message.slice(0, 2000),
      createdAt: fs.serverTimestamp(),
    });
    return {
      ok: true,
      inquiryId: id,
      message: 'Inquiry saved in Cloud Firestore. Bugichugi Studio will reply via hello.bugichugistudio@gmail.com.',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function claimProductionSuperAdmin(firebaseUser: FirebaseUser, displayName?: string): Promise<UserAccount> {
  if (!isStrictBootstrappedOwnerEmail(firebaseUser.email, firebaseUser.emailVerified)) {
    throw new ApiError(
      `Only the verified platform owner email (${BOOTSTRAP_OWNER_EMAIL}) can claim Production Super Admin.`,
      403
    );
  }

  const name = (displayName || firebaseUser.displayName || 'Bugichugi Super Admin').trim().slice(0, 120);
  const metaRef = fs.doc(fs.db, 'platformMeta', 'adminClaim');
  const adminRef = fs.doc(fs.db, 'admins', firebaseUser.uid);

  try {
    await fs.runTransaction(fs.db, async (tx) => {
      const claimSnap = await tx.get(metaRef);
      if (claimSnap.exists()) {
        throw new ApiError('Platform Super Admin has already been claimed. Repeated claims are permanently locked.', 409);
      }
      tx.set(metaRef, {
        status: 'CLAIMED',
        claimedUid: firebaseUser.uid,
        claimedAt: fs.serverTimestamp(),
      });
      tx.set(adminRef, {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        name,
        role: 'SUPER_ADMIN',
        createdAt: fs.serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    handleFirestoreError(err, OperationType.WRITE, 'platformMeta/adminClaim');
  }

  // Idempotent catalog & audit initialization after claim succeeds
  try {
    const batch = fs.writeBatch(fs.db);
    const existingProds = await fs.getDocs(fs.collection(fs.db, 'saasProducts'));
    if (existingProds.empty) {
      for (const p of DEFAULT_SAAS_PRODUCTS) {
        batch.set(fs.doc(fs.db, 'saasProducts', p.id), {
          ...p,
          updatedAt: fs.serverTimestamp(),
        });
      }
    }
    const existingPlans = await fs.getDocs(fs.collection(fs.db, 'subscriptionPlans'));
    if (existingPlans.empty) {
      for (const pl of DEFAULT_SUBSCRIPTION_PLANS) {
        batch.set(fs.doc(fs.db, 'subscriptionPlans', pl.id), pl);
      }
    }
    const cfgSnap = await fs.getDoc(fs.doc(fs.db, 'platformConfig', 'default'));
    if (!cfgSnap.exists()) {
      batch.set(fs.doc(fs.db, 'platformConfig', 'default'), {
        ...DEFAULT_PLATFORM_SETTINGS,
        updatedAt: fs.serverTimestamp(),
      });
    }
    const logId = `aud_${crypto.randomUUID().slice(0, 12)}`;
    batch.set(fs.doc(fs.db, 'globalAuditLogs', logId), {
      id: logId,
      tenantId: null,
      ownerUid: firebaseUser.uid,
      actorId: firebaseUser.uid,
      actorName: name,
      actorRole: 'SUPER_ADMIN',
      action: 'ADMIN_CLAIMED',
      entityType: 'PLATFORM',
      entityId: firebaseUser.uid,
      details: `First-run production Super Admin atomically claimed by ${firebaseUser.email}`,
      createdAt: fs.serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    console.warn('Post-claim catalog seeding warning:', err);
  }

  return {
    id: firebaseUser.uid,
    email: firebaseUser.email || BOOTSTRAP_OWNER_EMAIL,
    name,
    phone: '',
    role: 'SUPER_ADMIN',
    tenantId: null,
    isActive: true,
    createdAt: new Date().toISOString(),
  };
}

export async function registerBusinessInFirestore(
  firebaseUser: FirebaseUser,
  payload: {
    businessName: string;
    ownerName: string;
    phone: string;
    industryId: string;
    address: string;
    planId: string;
    currency: string;
    billingCycle: 'MONTHLY' | 'YEARLY';
    vatRateBps?: number;
    serviceChargeBps?: number;
    businessHours?: string;
    receiptFooter?: string;
  }
): Promise<{ user: UserAccount; tenant: TenantBusiness }> {
  if (!firebaseUser.emailVerified || !firebaseUser.email) {
    throw new ApiError('Verified Google Sign-In is required to provision a cloud workspace.', 401);
  }

  let existingUserSnapExists = false;
  try {
    const existingUserSnap = await fs.getDoc(fs.doc(fs.db, 'users', firebaseUser.uid));
    existingUserSnapExists = existingUserSnap.exists();
  } catch (err) {
    rethrowFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
  }

  const businessName = String(payload.businessName || '').trim().slice(0, 160);
  const ownerName = String(payload.ownerName || firebaseUser.displayName || 'Business Owner').trim().slice(0, 120);
  const phone = String(payload.phone || '').trim().slice(0, 40);
  const address = String(payload.address || 'Dhaka, Bangladesh').trim().slice(0, 240);
  const currency = payload.currency === 'USD' ? 'USD' : 'BDT';
  const planId = (['starter', 'growth', 'professional', 'enterprise'].includes(payload.planId)
    ? payload.planId
    : 'growth') as SubscriptionPlanId;
  const billingCycle = payload.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
  const industryId = String(payload.industryId || 'restaurant-pos').slice(0, 64);
  const vatRateBps =
    typeof payload.vatRateBps === 'number' && Number.isFinite(payload.vatRateBps)
      ? Math.max(0, Math.min(3000, Math.round(payload.vatRateBps)))
      : 500;
  const serviceChargeBps =
    typeof payload.serviceChargeBps === 'number' && Number.isFinite(payload.serviceChargeBps)
      ? Math.max(0, Math.min(2500, Math.round(payload.serviceChargeBps)))
      : 500;
  const businessHours = String(payload.businessHours || '10:00 AM – 11:00 PM').trim().slice(0, 160);
  const receiptFooter = String(payload.receiptFooter || 'Thank you for dining with us!').trim().slice(0, 300);

  if (!businessName || !ownerName) {
    throw new ApiError('Business name and owner name are required.', 400);
  }

  const now = new Date();
  const trialEnd = new Date(now.getTime() + 14 * 86400000);
  const uid = firebaseUser.uid;
  const tenantId = `tenant_${uid.slice(0, 10)}_${crypto.randomUUID().slice(0, 6)}`;
  const invId = `inv_${crypto.randomUUID().slice(0, 10)}`;

  const batch = fs.writeBatch(fs.db);

  const tenantPayload = {
    id: tenantId,
    name: businessName,
    ownerUid: uid,
    ownerName,
    email: firebaseUser.email,
    phone,
    industryId,
    address,
    currency,
    planId,
    billingCycle,
    subscriptionStatus: 'TRIAL',
    trialStartDate: now.toISOString(),
    trialEndDate: trialEnd.toISOString(),
    renewalDate: trialEnd.toISOString(),
    vatRateBps,
    serviceChargeBps,
    businessHours,
    receiptFooter,
    memberUids: [uid],
    invitedEmails: [],
    createdAt: fs.serverTimestamp(),
    updatedAt: fs.serverTimestamp(),
  };

  batch.set(fs.doc(fs.db, 'tenants', tenantId), tenantPayload);

  batch.set(fs.doc(fs.db, 'tenants', tenantId, 'members', uid), {
    uid,
    tenantId,
    ownerUid: uid,
    name: ownerName,
    email: firebaseUser.email,
    phone,
    role: 'OWNER',
    isActive: true,
    shift: 'Full Day (10:00–22:00)',
    todayAttendance: 'PRESENT',
    createdAt: fs.serverTimestamp(),
    updatedAt: fs.serverTimestamp(),
  });

  if (!existingUserSnapExists) {
    batch.set(fs.doc(fs.db, 'users', uid), {
      uid,
      displayName: ownerName,
      role: 'OWNER',
      tenantId,
      isActive: true,
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp(),
    });

    batch.set(fs.doc(fs.db, 'users', uid, 'private', 'profile'), {
      uid,
      email: firebaseUser.email,
      phone,
      updatedAt: fs.serverTimestamp(),
    });
  }

  batch.set(fs.doc(fs.db, 'billingInvoices', invId), {
    id: invId,
    invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
    tenantId,
    ownerUid: uid,
    tenantName: businessName,
    planId,
    billingCycle,
    amountMinor: 0,
    status: 'TRIAL',
    issuedAt: fs.serverTimestamp(),
    dueDate: trialEnd.toISOString(),
  });

  // Initialize ONLY clean structural Menu Categories & empty Dining Tables
  const cleanCategories = [
    { id: `cat_${tenantId.slice(-6)}_main`, name: 'Main Course', sortOrder: 1 },
    { id: `cat_${tenantId.slice(-6)}_app`, name: 'Appetizers', sortOrder: 2 },
    { id: `cat_${tenantId.slice(-6)}_bev`, name: 'Beverages', sortOrder: 3 },
    { id: `cat_${tenantId.slice(-6)}_des`, name: 'Desserts', sortOrder: 4 },
  ];
  for (const cat of cleanCategories) {
    batch.set(fs.doc(fs.db, 'tenants', tenantId, 'categories', cat.id), {
      id: cat.id,
      tenantId,
      ownerUid: uid,
      memberUids: [uid],
      name: cat.name,
      sortOrder: cat.sortOrder,
      isActive: true,
      updatedAt: fs.serverTimestamp(),
    });
  }

  const cleanTables = ['T-01', 'T-02', 'T-03', 'T-04'];
  for (const tableNumber of cleanTables) {
    const tblId = `tbl_${tenantId.slice(-6)}_${tableNumber.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    batch.set(fs.doc(fs.db, 'tenants', tenantId, 'tables', tblId), {
      id: tblId,
      tenantId,
      ownerUid: uid,
      memberUids: [uid],
      tableNumber,
      section: 'Main Dining',
      capacity: 4,
      status: 'AVAILABLE',
      guestCount: 0,
      activeOrderId: null,
      reservationName: null,
      reservationTime: null,
      updatedAt: fs.serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    rethrowFirestoreError(err, OperationType.WRITE, `tenants/${tenantId}`);
  }

  return {
    user: {
      id: uid,
      email: firebaseUser.email,
      name: ownerName,
      phone,
      role: 'OWNER',
      tenantId,
      isActive: true,
      createdAt: now.toISOString(),
    },
    tenant: {
      id: tenantId,
      name: businessName,
      ownerName,
      email: firebaseUser.email,
      phone,
      industryId,
      address,
      currency,
      planId,
      billingCycle,
      subscriptionStatus: 'TRIAL',
      trialStartDate: now.toISOString(),
      trialEndDate: trialEnd.toISOString(),
      renewalDate: trialEnd.toISOString(),
      vatRateBps,
      serviceChargeBps,
      businessHours,
      receiptFooter,
      createdAt: now.toISOString(),
    },
  };
}

export interface AuthorizedWorkspace {
  tenant: TenantBusiness;
  role: Exclude<UserRole, 'SUPER_ADMIN'>;
  memberName: string;
}

export interface ResolvedAuthSession {
  user: UserAccount | null;
  tenant: TenantBusiness | null;
  workspaces: AuthorizedWorkspace[];
  isSuperAdmin: boolean;
  adminAccount: UserAccount | null;
}

async function claimMatchingStaffInvites(firebaseUser: FirebaseUser): Promise<void> {
  const emailLower = normalizeEmailLower(firebaseUser.email);
  if (!firebaseUser.emailVerified || !emailLower) return;

  const uid = firebaseUser.uid;
  const invSnap = await fs.getDocs(
    fs.query(fs.collection(fs.db, 'staffInvites'), fs.where('emailLower', '==', emailLower), fs.where('status', '==', 'PENDING'))
  );
  if (invSnap.empty) return;

  let userDocExists = false;
  try {
    const existingUserSnap = await fs.getDoc(fs.doc(fs.db, 'users', uid));
    userDocExists = existingUserSnap.exists();
  } catch {
    userDocExists = false;
  }

  for (const invDoc of invSnap.docs) {
    const inv = invDoc.data();
    const tenantId = String(inv.tenantId || '');
    const ownerUid = String(inv.ownerUid || '');
    const inviteId = String(inv.id || invDoc.id);
    if (!tenantId || !ownerUid) continue;

    try {
      const [tenantSnap, memberSnap] = await Promise.all([
        fs.getDoc(fs.doc(fs.db, 'tenants', tenantId)),
        fs.getDoc(fs.doc(fs.db, 'tenants', tenantId, 'members', uid)),
      ]);
      if (!tenantSnap.exists()) continue;

      const batch = fs.writeBatch(fs.db);
      batch.update(fs.doc(fs.db, 'staffInvites', inviteId), {
        status: 'CLAIMED',
        claimedUid: uid,
        updatedAt: fs.serverTimestamp(),
      });

      const roleVal = String(inv.role || 'CASHIER');
      const verifiedRole = ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'].includes(roleVal) ? roleVal : 'CASHIER';
      const displayName = String(inv.name || firebaseUser.displayName || 'Staff Member').trim().slice(0, 120);
      const phone = String(inv.phone || '').trim().slice(0, 40);

      if (!memberSnap.exists()) {
        batch.set(fs.doc(fs.db, 'tenants', tenantId, 'members', uid), {
          uid,
          tenantId,
          ownerUid,
          inviteId,
          name: displayName,
          email: (firebaseUser.email || emailLower).slice(0, 160),
          phone,
          role: verifiedRole,
          isActive: true,
          shift: String(inv.shift || 'Morning (09:00–17:00)').slice(0, 80),
          todayAttendance: 'PRESENT',
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
      }

      batch.update(fs.doc(fs.db, 'tenants', tenantId), {
        memberUids: fs.arrayUnion(uid),
        updatedAt: fs.serverTimestamp(),
      });

      if (!userDocExists) {
        batch.set(fs.doc(fs.db, 'users', uid), {
          uid,
          displayName,
          role: verifiedRole,
          tenantId,
          isActive: true,
          createdAt: fs.serverTimestamp(),
          updatedAt: fs.serverTimestamp(),
        });
        batch.set(fs.doc(fs.db, 'users', uid, 'private', 'profile'), {
          uid,
          email: (firebaseUser.email || emailLower).slice(0, 160),
          phone,
          updatedAt: fs.serverTimestamp(),
        });
        userDocExists = true;
      }

      await batch.commit();
    } catch (err) {
      console.warn(`Unable to auto-claim staff invite ${inviteId}:`, err);
    }
  }
}

export async function resolveAuthenticatedSession(
  firebaseUser: FirebaseUser,
  preferredTenantId?: string | null
): Promise<ResolvedAuthSession> {
  if (!firebaseUser.emailVerified) {
    return { user: null, tenant: null, workspaces: [], isSuperAdmin: false, adminAccount: null };
  }

  try {
    try {
      await claimMatchingStaffInvites(firebaseUser);
    } catch {
      // Non-fatal if invite query is temporarily unavailable
    }

    const canBeSuperAdmin = isStrictBootstrappedOwnerEmail(firebaseUser.email, firebaseUser.emailVerified);

    const [adminSnap, userSnap, memberTenantsSnap] = await Promise.all([
      canBeSuperAdmin ? fs.getDoc(fs.doc(fs.db, 'admins', firebaseUser.uid)) : Promise.resolve(null),
      fs.getDoc(fs.doc(fs.db, 'users', firebaseUser.uid)),
      fs.getDocs(fs.query(fs.collection(fs.db, 'tenants'), fs.where('memberUids', 'array-contains', firebaseUser.uid))),
    ]);

    let adminAccount: UserAccount | null = null;
    if (adminSnap && adminSnap.exists() && canBeSuperAdmin) {
      const a = adminSnap.data();
      adminAccount = {
        id: firebaseUser.uid,
        email: String(a.email || firebaseUser.email || ''),
        name: String(a.name || firebaseUser.displayName || 'Super Admin'),
        phone: '',
        role: 'SUPER_ADMIN',
        tenantId: null,
        isActive: true,
        createdAt: tsToIso(a.createdAt),
      };
    }

    let phone = '';
    let userDisplayName = firebaseUser.displayName || 'User';
    let userCreatedAt = new Date().toISOString();
    let fallbackTenantId: string | null = null;
    if (userSnap.exists()) {
      const u = userSnap.data();
      userDisplayName = String(u.displayName || userDisplayName);
      userCreatedAt = tsToIso(u.createdAt);
      fallbackTenantId = u.tenantId ? String(u.tenantId) : null;
      try {
        const privSnap = await fs.getDoc(fs.doc(fs.db, 'users', firebaseUser.uid, 'private', 'profile'));
        if (privSnap.exists()) {
          phone = String(privSnap.data().phone || '');
        }
      } catch {
        // Private profile optional
      }
    }

    // Collect candidate tenant docs from membership query + user fallback
    const tenantDocsMap = new Map<string, TenantBusiness>();
    for (const d of memberTenantsSnap.docs) {
      const hydrated = hydrateTenantDoc(d.data());
      tenantDocsMap.set(hydrated.id, hydrated);
    }
    if (fallbackTenantId && !tenantDocsMap.has(fallbackTenantId)) {
      try {
        const tSnap = await fs.getDoc(fs.doc(fs.db, 'tenants', fallbackTenantId));
        if (tSnap.exists()) {
          const hydrated = hydrateTenantDoc(tSnap.data());
          tenantDocsMap.set(hydrated.id, hydrated);
        }
      } catch {
        // Ignore stale or unauthorized fallback tenantId
      }
    }

    // Verify active Firestore membership doc for each candidate tenant
    const workspaces: AuthorizedWorkspace[] = [];
    await Promise.all(
      Array.from(tenantDocsMap.values()).map(async (t) => {
        try {
          const mSnap = await fs.getDoc(fs.doc(fs.db, 'tenants', t.id, 'members', firebaseUser.uid));
          if (mSnap.exists() && mSnap.data()?.isActive === true) {
            const mData = mSnap.data();
            const roleVal = String(mData.role || 'OWNER');
            const verifiedRole: Exclude<UserRole, 'SUPER_ADMIN'> = ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'].includes(roleVal)
              ? (roleVal as Exclude<UserRole, 'SUPER_ADMIN'>)
              : 'CASHIER';
            workspaces.push({
              tenant: t,
              role: verifiedRole,
              memberName: String(mData.name || userDisplayName),
            });
          }
        } catch {
          // Membership missing or revoked
        }
      })
    );

    workspaces.sort((a, b) => b.tenant.createdAt.localeCompare(a.tenant.createdAt));

    // Only honor preferredTenantId if verified in Firestore workspaces (or explicit ADMIN mode)
    if (preferredTenantId === '__ADMIN__' && adminAccount) {
      return {
        user: adminAccount,
        tenant: null,
        workspaces,
        isSuperAdmin: true,
        adminAccount,
      };
    }

    const matchedPreferred = preferredTenantId
      ? workspaces.find((w) => w.tenant.id === preferredTenantId) || null
      : null;

    if (matchedPreferred) {
      return {
        user: {
          id: firebaseUser.uid,
          email: firebaseUser.email || '',
          name: matchedPreferred.memberName || userDisplayName,
          phone,
          role: matchedPreferred.role,
          tenantId: matchedPreferred.tenant.id,
          isActive: true,
          createdAt: userCreatedAt,
        },
        tenant: matchedPreferred.tenant,
        workspaces,
        isSuperAdmin: Boolean(adminAccount),
        adminAccount,
      };
    }

    if (adminAccount && workspaces.length === 0) {
      return {
        user: adminAccount,
        tenant: null,
        workspaces,
        isSuperAdmin: true,
        adminAccount,
      };
    }

    if (workspaces.length > 0 && !adminAccount) {
      const primary = workspaces[0];
      return {
        user: {
          id: firebaseUser.uid,
          email: firebaseUser.email || '',
          name: primary.memberName || userDisplayName,
          phone,
          role: primary.role,
          tenantId: primary.tenant.id,
          isActive: true,
          createdAt: userCreatedAt,
        },
        tenant: primary.tenant,
        workspaces,
        isSuperAdmin: false,
        adminAccount: null,
      };
    }

    if (adminAccount) {
      return {
        user: adminAccount,
        tenant: null,
        workspaces,
        isSuperAdmin: true,
        adminAccount,
      };
    }

    return {
      user: null,
      tenant: null,
      workspaces: [],
      isSuperAdmin: false,
      adminAccount: null,
    };
  } catch (err) {
    rethrowFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
  }
}

export async function resolveAuthenticatedWorkspace(
  firebaseUser: FirebaseUser,
  preferredTenantId?: string | null
): Promise<{
  user: UserAccount;
  tenant: TenantBusiness | null;
} | null> {
  const res = await resolveAuthenticatedSession(firebaseUser, preferredTenantId);
  if (!res.user) return null;
  return { user: res.user, tenant: res.tenant };
}

async function getTenantMeta(
  tenantId: string
): Promise<{ tenant: TenantBusiness; ownerUid: string; memberUids: string[]; invitedEmails: string[] }> {
  const tSnap = await fs.getDoc(fs.doc(fs.db, 'tenants', tenantId));
  if (!tSnap.exists()) {
    throw new ApiError('Cloud workspace not found.', 404);
  }
  const data = tSnap.data();
  return {
    tenant: hydrateTenantDoc(data),
    ownerUid: String(data.ownerUid),
    memberUids: Array.isArray(data.memberUids) ? data.memberUids.map(String) : [String(data.ownerUid)],
    invitedEmails: Array.isArray(data.invitedEmails) ? data.invitedEmails.map((e) => normalizeEmailLower(String(e))).filter(Boolean) : [],
  };
}

const TENANT_ACCESS_SUBCOLLECTIONS = [
  'categories',
  'products',
  'ingredients',
  'movements',
  'tables',
  'orders',
  'suppliers',
  'purchaseOrders',
  'customers',
  'expenses',
] as const;

async function syncAccessArraysAcrossTenant(
  tenantId: string,
  nextMemberUids: string[],
  nextInvitedEmails: string[]
): Promise<void> {
  const ops: Array<{ ref: ReturnType<typeof doc>; payload: Record<string, unknown> }> = [
    {
      ref: fs.doc(fs.db, 'tenants', tenantId),
      payload: {
        memberUids: nextMemberUids,
        invitedEmails: nextInvitedEmails,
        updatedAt: fs.serverTimestamp(),
      },
    },
  ];

  const subcolSnaps = await Promise.all(
    TENANT_ACCESS_SUBCOLLECTIONS.map(async (subcol) => {
      try {
        const snap = await fs.getDocs(fs.collection(fs.db, 'tenants', tenantId, subcol));
        return { subcol, docs: snap.docs };
      } catch {
        return { subcol, docs: [] };
      }
    })
  );

  for (const { subcol, docs } of subcolSnaps) {
    for (const d of docs) {
      const payload: Record<string, unknown> = {
        memberUids: nextMemberUids,
        invitedEmails: nextInvitedEmails,
      };
      if (subcol !== 'movements' && subcol !== 'expenses') {
        payload.updatedAt = fs.serverTimestamp();
      }
      ops.push({ ref: d.ref, payload });
    }
  }

  for (let i = 0; i < ops.length; i += 400) {
    const chunk = ops.slice(i, i + 400);
    const batch = fs.writeBatch(fs.db);
    for (const item of chunk) {
      batch.update(item.ref, item.payload);
    }
    await batch.commit();
  }
}

export async function fetchTenantSnapshotFromFirestore(user: UserAccount) {
  const tenantId = user.tenantId;
  if (!tenantId) throw new ApiError('No business tenant linked to this account.', 400);

  const path = `tenants/${tenantId}`;
  try {
    const tSnap = await fs.getDoc(fs.doc(fs.db, 'tenants', tenantId));
    if (!tSnap.exists()) throw new ApiError('Tenant workspace not found.', 404);
    const tenantData = tSnap.data();
    const tenant = hydrateTenantDoc(tenantData);
    const ownerUid = String(tenantData.ownerUid);
    const emailLower = normalizeEmailLower(user.email);

    const TENANT_COLLECTION_LIMIT = 500;
    const fetchScopedDocs = async (subcol: string): Promise<Array<QueryDocumentSnapshot<DocumentData>>> => {
      if (user.role === 'SUPER_ADMIN' && isStrictBootstrappedOwnerEmail(user.email, true)) {
        const snap = await fs.getDocs(fs.query(fs.collection(fs.db, 'tenants', tenantId, subcol), fs.limit(TENANT_COLLECTION_LIMIT)));
        return snap.docs;
      }
      const memberSnap = await fs.getDocs(
        fs.query(fs.collection(fs.db, 'tenants', tenantId, subcol), fs.where('memberUids', 'array-contains', user.id), fs.limit(TENANT_COLLECTION_LIMIT))
      );
      if (!emailLower) return memberSnap.docs;

      try {
        const invitedSnap = await fs.getDocs(
          fs.query(fs.collection(fs.db, 'tenants', tenantId, subcol), fs.where('invitedEmails', 'array-contains', emailLower), fs.limit(TENANT_COLLECTION_LIMIT))
        );
        const dedup = new Map<string, QueryDocumentSnapshot<DocumentData>>();
        for (const d of memberSnap.docs) dedup.set(d.id, d);
        for (const d of invitedSnap.docs) dedup.set(d.id, d);
        return Array.from(dedup.values());
      } catch {
        return memberSnap.docs;
      }
    };

    const [catDocs, prodDocs, tblDocs, ordDocs, ingDocs, movDocs, supDocs, poDocs, cusDocs, expDocs] = await Promise.all([
      fetchScopedDocs('categories'),
      fetchScopedDocs('products'),
      fetchScopedDocs('tables'),
      fetchScopedDocs('orders'),
      fetchScopedDocs('ingredients'),
      fetchScopedDocs('movements'),
      fetchScopedDocs('suppliers'),
      fetchScopedDocs('purchaseOrders'),
      fetchScopedDocs('customers'),
      fetchScopedDocs('expenses'),
    ]);

    // Staff members + pending/revoked staffInvites
    let staff: StaffMember[] = [];
    try {
      const staffQuery =
        user.role === 'SUPER_ADMIN'
          ? fs.collection(fs.db, 'tenants', tenantId, 'members')
          : user.id === ownerUid
            ? fs.query(fs.collection(fs.db, 'tenants', tenantId, 'members'), fs.where('ownerUid', '==', ownerUid))
            : fs.query(fs.collection(fs.db, 'tenants', tenantId, 'members'), fs.where('uid', '==', user.id));
      const staffSnap = await fs.getDocs(staffQuery);
      const linkedMembers: StaffMember[] = staffSnap.docs.map((d) => {
        const s = d.data();
        const isLegacyUnlinkedPlaceholder = String(s.uid || '').startsWith('stf_');
        return {
          id: String(s.uid),
          tenantId,
          name: String(s.name),
          email: String(s.email || ''),
          phone: String(s.phone || ''),
          role: String(s.role) as StaffMember['role'],
          isActive: Boolean(s.isActive),
          shift: String(s.shift || 'Morning'),
          todayAttendance: String(s.todayAttendance || 'PRESENT') as StaffMember['todayAttendance'],
          inviteStatus: isLegacyUnlinkedPlaceholder ? 'PENDING_INVITE' : Boolean(s.isActive) ? 'LINKED' : 'REVOKED',
          createdAt: tsToIso(s.createdAt),
        };
      });

      const linkedEmailSet = new Set(linkedMembers.map((m) => normalizeEmailLower(m.email)).filter(Boolean));
      const inviteRows: StaffMember[] = [];
      if (user.role === 'SUPER_ADMIN' || user.id === ownerUid || user.role === 'MANAGER') {
        try {
          const invQuery =
            user.role === 'SUPER_ADMIN'
              ? fs.query(fs.collection(fs.db, 'staffInvites'), fs.where('tenantId', '==', tenantId))
              : user.id === ownerUid
                ? fs.query(fs.collection(fs.db, 'staffInvites'), fs.where('ownerUid', '==', ownerUid))
                : fs.query(fs.collection(fs.db, 'staffInvites'), fs.where('invitedByUid', '==', user.id));
          const invSnap = await fs.getDocs(invQuery);
          for (const d of invSnap.docs) {
            const inv = d.data();
            if (String(inv.tenantId) !== tenantId) continue;
            const statusStr = String(inv.status || 'PENDING');
            if (statusStr === 'CLAIMED' && linkedEmailSet.has(normalizeEmailLower(String(inv.emailLower)))) continue;
            inviteRows.push({
              id: String(inv.id || d.id),
              tenantId,
              name: String(inv.name),
              email: String(inv.emailLower || ''),
              phone: String(inv.phone || ''),
              role: String(inv.role) as StaffMember['role'],
              isActive: statusStr === 'PENDING',
              shift: String(inv.shift || 'Morning (09:00–17:00)'),
              todayAttendance: 'OFF_DUTY',
              inviteStatus: statusStr === 'REVOKED' ? 'REVOKED' : 'PENDING_INVITE',
              createdAt: tsToIso(inv.createdAt),
            });
          }
        } catch {
          // Staff invites optional if caller is non-manager
        }
      }

      staff = [...linkedMembers, ...inviteRows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch {
      staff = [];
    }

    // Audit logs strictly restricted to ownerUid or Super Admin in firestore.rules
    let auditLogs: AuditLogEntry[] = [];
    if (user.id === ownerUid || user.role === 'SUPER_ADMIN') {
      try {
        const audQ =
          user.role === 'SUPER_ADMIN'
            ? fs.query(fs.collection(fs.db, 'tenants', tenantId, 'auditLogs'), fs.orderBy('createdAt', 'desc'), fs.limit(60))
            : fs.query(fs.collection(fs.db, 'tenants', tenantId, 'auditLogs'), fs.where('ownerUid', '==', user.id));
        const audSnap = await fs.getDocs(audQ);
        auditLogs = audSnap.docs
          .map((d) => {
            const a = d.data();
            return {
              id: String(a.id),
              tenantId: a.tenantId ? String(a.tenantId) : null,
              actorId: String(a.actorId),
              actorName: String(a.actorName),
              actorRole: String(a.actorRole) as UserRole,
              action: String(a.action),
              entityType: String(a.entityType),
              entityId: String(a.entityId),
              details: String(a.details),
              createdAt: tsToIso(a.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      } catch {
        auditLogs = [];
      }
    }

    const categories: MenuCategory[] = catDocs
      .map((d) => {
        const c = d.data();
        return { id: String(c.id), tenantId, name: String(c.name), sortOrder: Number(c.sortOrder || 0), isActive: Boolean(c.isActive) };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const ingredients: Ingredient[] = ingDocs
      .map((d) => {
        const i = d.data();
        return {
          id: String(i.id),
          tenantId,
          name: String(i.name),
          unit: String(i.unit),
          currentStock: Number(i.currentStock || 0),
          minStockLevel: Number(i.minStockLevel || 0),
          costPerUnitMinor: Number(i.costPerUnitMinor || 0),
          updatedAt: tsToIso(i.updatedAt),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const ingMap = new Map(ingredients.map((i) => [i.id, i]));

    const products: MenuProduct[] = prodDocs
      .map((d) => {
        const p = d.data();
        const rawRecipe = Array.isArray(p.recipe) ? (p.recipe as Array<{ ingredientId: string; ingredientName?: string; unit?: string; quantity: number }>) : [];
        const mappedRecipe = rawRecipe.map((r) => {
          const ing = ingMap.get(String(r.ingredientId));
          return {
            ingredientId: String(r.ingredientId),
            ingredientName: r.ingredientName || ing?.name || '',
            unit: typeof r.unit === 'string' && r.unit.trim() ? r.unit.trim() : ing?.unit || '',
            quantity: Number(r.quantity || 0),
          };
        });
        return {
          id: String(p.id),
          tenantId,
          categoryId: String(p.categoryId),
          name: String(p.name),
          description: String(p.description || ''),
          sku: String(p.sku || ''),
          regularPriceMinor: Number(p.regularPriceMinor || 0),
          sellingPriceMinor: Number(p.sellingPriceMinor || 0),
          costPriceMinor: Number(p.costPriceMinor || 0),
          variations: Array.isArray(p.variations) ? p.variations : [],
          addons: Array.isArray(p.addons) ? p.addons : [],
          recipe: mappedRecipe,
          recipeVersion: computeRecipeVersion(
            mappedRecipe,
            typeof p.recipeVersion === 'string' ? p.recipeVersion : undefined
          ),
          isAvailable: Boolean(p.isAvailable),
          isArchived: Boolean(p.isArchived),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const tables: RestaurantTable[] = tblDocs
      .map((d) => {
        const t = d.data();
        return {
          id: String(t.id),
          tenantId,
          tableNumber: String(t.tableNumber),
          section: String(t.section || 'Main Dining'),
          capacity: Number(t.capacity || 4),
          status: String(t.status || 'AVAILABLE') as RestaurantTable['status'],
          guestCount: Number(t.guestCount || 0),
          activeOrderId: t.activeOrderId ? String(t.activeOrderId) : null,
          reservationName: t.reservationName ? String(t.reservationName) : undefined,
          reservationTime: t.reservationTime ? String(t.reservationTime) : undefined,
        };
      })
      .sort((a, b) => a.tableNumber.localeCompare(b.tableNumber));

    const orders = ordDocs.map((d) => hydrateOrderDoc(d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const movements: InventoryMovement[] = movDocs
      .map((d) => {
        const m = d.data();
        return {
          id: String(m.id),
          tenantId,
          ingredientId: String(m.ingredientId),
          ingredientName: String(m.ingredientName),
          type: String(m.type) as InventoryMovement['type'],
          quantityDelta: Number(m.quantityDelta || 0),
          unit: String(m.unit),
          referenceId: String(m.referenceId),
          reason: String(m.reason),
          createdBy: String(m.createdBy),
          createdAt: tsToIso(m.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const suppliers: Supplier[] = supDocs
      .map((d) => {
        const s = d.data();
        return {
          id: String(s.id),
          tenantId,
          name: String(s.name),
          contactPerson: String(s.contactPerson || ''),
          phone: String(s.phone || ''),
          email: String(s.email || ''),
          address: String(s.address || ''),
          outstandingBalanceMinor: Number(s.outstandingBalanceMinor || 0),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const purchaseOrders: PurchaseOrder[] = poDocs
      .map((d) => {
        const po = d.data();
        return {
          id: String(po.id),
          poNumber: String(po.poNumber),
          tenantId,
          supplierId: String(po.supplierId),
          supplierName: String(po.supplierName),
          items: Array.isArray(po.items) ? po.items : [],
          totalMinor: Number(po.totalMinor || 0),
          paidMinor: Number(po.paidMinor || 0),
          status: String(po.status || 'ORDERED') as PurchaseOrder['status'],
          createdAt: tsToIso(po.createdAt),
          receivedAt: po.receivedAt ? tsToIso(po.receivedAt) : undefined,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const customers: CustomerProfile[] = cusDocs
      .map((d) => {
        const c = d.data();
        return {
          id: String(c.id),
          tenantId,
          name: String(c.name),
          phone: String(c.phone),
          email: String(c.email || ''),
          notes: String(c.notes || ''),
          loyaltyPoints: Number(c.loyaltyPoints || 0),
          segment: String(c.segment || 'NEW') as CustomerProfile['segment'],
          createdAt: tsToIso(c.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const expenses: ExpenseRecord[] = expDocs
      .map((d) => {
        const e = d.data();
        return {
          id: String(e.id),
          tenantId,
          category: String(e.category || 'OTHER') as ExpenseRecord['category'],
          title: String(e.title),
          amountMinor: Number(e.amountMinor || 0),
          notes: String(e.notes || ''),
          recordedBy: String(e.recordedBy || ''),
          incurredAt: tsToIso(e.incurredAt),
        };
      })
      .sort((a, b) => b.incurredAt.localeCompare(a.incurredAt));

    return {
      tenant,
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
  } catch (err) {
    rethrowFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createOrderAtomicInFirestore(
  user: UserAccount,
  tenantId: string,
  body: Record<string, unknown>
) {
  requireRole(user, ['OWNER', 'MANAGER', 'CASHIER'], 'Kitchen display roles cannot create counter orders.');
  const clientUuid = typeof body.clientUuid === 'string' && body.clientUuid.trim() ? body.clientUuid.trim() : crypto.randomUUID();
  const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
  if (rawItems.length === 0) {
    throw new ApiError('Order must contain at least one item.', 400);
  }

  const orderType = ['DINE_IN', 'TAKEAWAY', 'DELIVERY'].includes(String(body.orderType)) ? String(body.orderType) : 'DINE_IN';
  const tableId = typeof body.tableId === 'string' && body.tableId ? body.tableId : null;
  const guestCount = Math.max(1, Math.min(50, Number(body.guestCount) || 1));
  const customerId = typeof body.customerId === 'string' && body.customerId ? body.customerId : null;
  const billDiscountMinor = Math.max(0, Math.round(Number(body.billDiscountMinor) || 0));
  const notes = typeof body.notes === 'string' ? body.notes.slice(0, 400) : '';
  const priority = body.priority === 'HIGH' ? 'HIGH' : 'NORMAL';
  // Payment input is intentionally ignored here. New orders are always created unpaid;
  // all payment writes must go through the authenticated server settlement endpoint.

  const path = `tenants/${tenantId}/orders`;
  const idempRef = fs.doc(fs.db, 'tenants', tenantId, 'idempotency', clientUuid);

  try {
    return await fs.runTransaction(fs.db, async (tx) => {
      // 1. Atomic Idempotency Check FIRST
      const idempSnap = await tx.get(idempRef);
      if (idempSnap.exists()) {
        const prev = idempSnap.data();
        const prevOrdSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'orders', String(prev.orderId)));
        const prevOrd = prevOrdSnap.exists() ? prevOrdSnap.data() : null;
        return {
          orderId: String(prev.orderId),
          clientUuid,
          orderNumber: String(prev.orderNumber),
          status: prevOrd ? String(prevOrd.status) : 'PAID',
          totalMinor: prevOrd ? Number(prevOrd.totalMinor) : 0,
          warnings: [],
          deduplicated: true,
          syncedAt: new Date().toISOString(),
        };
      }

      // 2. Read authoritative tenant, products, table, customer, and ingredients INSIDE transaction
      const tenantSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId));
      if (!tenantSnap.exists()) throw new ApiError('Tenant workspace not found.', 404);
      const tData = tenantSnap.data();
      if (tData.subscriptionStatus === 'SUSPENDED' || tData.subscriptionStatus === 'EXPIRED') {
        throw new ApiError(`Workspace subscription is ${String(tData.subscriptionStatus)}. Contact Central Super Admin to reactivate.`, 403);
      }
      if (
        tData.subscriptionStatus === 'TRIAL' &&
        typeof tData.trialEndDate === 'string' &&
        Number.isFinite(Date.parse(tData.trialEndDate)) &&
        Date.parse(tData.trialEndDate) < Date.now()
      ) {
        throw new ApiError('Your 14-day free trial has expired. Contact Central Super Admin to activate your subscription.', 403);
      }
      const ownerUid = String(tData.ownerUid);
      const memberUids = Array.isArray(tData.memberUids) ? tData.memberUids.map(String) : [ownerUid];
      const invitedEmails = Array.isArray(tData.invitedEmails)
        ? tData.invitedEmails.map((e) => normalizeEmailLower(String(e))).filter(Boolean)
        : [];
      const vatRateBps = Number(tData.vatRateBps ?? 500);
      const serviceChargeBps = orderType === 'DINE_IN' ? Number(tData.serviceChargeBps ?? 500) : 0;

      const uniqueProdIds = Array.from(new Set(rawItems.map((it) => String(it.productId || '')).filter(Boolean)));
      const prodMap = new Map<string, DocumentData>();
      const requiredIngredientIds = new Set<string>();
      for (const pid of uniqueProdIds) {
        const pSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'products', pid));
        if (!pSnap.exists()) {
          throw new ApiError(`Menu item ${pid} not found for this workspace.`, 400);
        }
        const pData = pSnap.data();
        if (pData.tenantId && String(pData.tenantId) !== tenantId) {
          throw new ApiError(`Menu item ${pid} does not belong to this workspace.`, 403);
        }
        prodMap.set(pid, pData);
        const rawRecipe = Array.isArray(pData.recipe) ? (pData.recipe as Array<{ ingredientId?: string }>) : [];
        for (const r of rawRecipe) {
          if (r && typeof r.ingredientId === 'string' && r.ingredientId.trim()) {
            requiredIngredientIds.add(r.ingredientId.trim());
          }
        }
      }

      // Read all required ingredients INSIDE the same transaction before ANY writes
      const ingRawMap = new Map<string, DocumentData>();
      const ingModelMap = new Map<string, Ingredient>();
      for (const ingId of requiredIngredientIds) {
        const iSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', ingId));
        if (iSnap.exists()) {
          const iData = iSnap.data();
          if (iData.tenantId && String(iData.tenantId) !== tenantId) {
            throw new ApiError(`Ingredient ${ingId} does not belong to this workspace.`, 403);
          }
          ingRawMap.set(ingId, iData);
          ingModelMap.set(ingId, {
            id: String(iData.id || ingId),
            tenantId: String(iData.tenantId || tenantId),
            name: String(iData.name || ingId),
            unit: String(iData.unit || ''),
            currentStock: Number(iData.currentStock || 0),
            minStockLevel: Number(iData.minStockLevel || 0),
            costPerUnitMinor: Number(iData.costPerUnitMinor ?? 0),
            updatedAt: tsToIso(iData.updatedAt),
          });
        }
      }

      let tableNumber: string | null = null;
      if (tableId) {
        const tblSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'tables', tableId));
        if (tblSnap.exists()) tableNumber = String(tblSnap.data().tableNumber);
      }

      let customerSnapData: DocumentData | null = null;
      if (customerId) {
        const cusSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'customers', customerId));
        if (cusSnap.exists()) customerSnapData = cusSnap.data();
      }

      // Compute deterministic pricing, historical cost snapshots, and unit-converted stock deductions from the SAME recipe version
      const nowIso = new Date().toISOString();
      const currency = String(tData.currency || 'BDT');
      const ingredientDeductions = new Map<string, number>();
      const warnings: string[] = [];
      let grossSubtotalMinor = 0;
      let itemDiscountsMinor = 0;

      const preparedItems = rawItems.map((rawItem, idx) => {
        const productId = String(rawItem.productId || '');
        const qty = Math.max(1, Math.floor(Number(rawItem.quantity) || 1));
        const prod = prodMap.get(productId)!;

        const variations = Array.isArray(prod.variations) ? prod.variations : [];
        const addons = Array.isArray(prod.addons) ? prod.addons : [];
        const recipe = Array.isArray(prod.recipe) ? prod.recipe : [];

        const reqVarName = typeof rawItem.variationName === 'string' ? rawItem.variationName : '';
        const matchedVar = variations.find((v: { name: string; priceDeltaMinor: number }) => v.name === reqVarName);
        const unitPriceMinor = Number(prod.sellingPriceMinor) + (matchedVar ? Number(matchedVar.priceDeltaMinor) : 0);

        const reqAddonNames = Array.isArray(rawItem.addonNames) ? rawItem.addonNames.map(String) : [];
        let addonTotalMinor = 0;
        const validAddonNames: string[] = [];
        for (const aName of reqAddonNames) {
          const matchedAddon = addons.find((a: { name: string; priceMinor: number }) => a.name === aName);
          if (matchedAddon) {
            addonTotalMinor += Number(matchedAddon.priceMinor);
            validAddonNames.push(String(matchedAddon.name));
          }
        }

        const lineGross = (unitPriceMinor + addonTotalMinor) * qty;
        const itemDiscountMinor = Math.min(lineGross, Math.max(0, Math.round(Number(rawItem.itemDiscountMinor) || 0)));
        const lineTotalMinor = lineGross - itemDiscountMinor;

        const mappedRecipe = recipe.map((r: { ingredientId?: string; ingredientName?: string; unit?: string; quantity?: number }) => {
          const ingId = String(r.ingredientId || '').trim();
          const ing = ingModelMap.get(ingId);
          return {
            ingredientId: ingId,
            ingredientName: r.ingredientName || ing?.name,
            unit: typeof r.unit === 'string' && r.unit.trim() ? r.unit.trim() : ing?.unit,
            quantity: Number(r.quantity || 0),
          };
        });

        const evaluation = evaluateProductRecipeCost(
          {
            id: productId,
            tenantId: String(prod.tenantId || tenantId),
            name: String(prod.name),
            costPriceMinor: Number(prod.costPriceMinor || 0),
            recipe: mappedRecipe,
            recipeVersion: typeof prod.recipeVersion === 'string' ? prod.recipeVersion : undefined,
          },
          ingModelMap,
          {
            quantity: qty,
            currency,
            calculatedAt: nowIso,
            source: 'SERVER_TRANSACTION',
            tenantId,
          }
        );

        const reconciled = reconcileOfflineCostSnapshot(
          evaluation.snapshot,
          rawItem.clientCostSnapshot,
          qty,
          String(prod.name)
        );
        const finalSnapshot = stripUndefinedDeep(reconciled.snapshot);

        for (const w of finalSnapshot.warnings) {
          if (!warnings.includes(w)) warnings.push(w);
        }

        for (const ded of evaluation.stockDeductions) {
          ingredientDeductions.set(
            ded.ingredientId,
            roundIngredientQuantity((ingredientDeductions.get(ded.ingredientId) || 0) + ded.totalQuantity)
          );
        }

        const costEstimateMinor =
          finalSnapshot.method === 'RECIPE_BOM' || finalSnapshot.method === 'LEGACY_ESTIMATE'
            ? finalSnapshot.totalCostMinor
            : 0;

        grossSubtotalMinor += lineGross;
        itemDiscountsMinor += itemDiscountMinor;

        return {
          id: `oit_${idx}_${clientUuid.slice(0, 8)}`,
          productId,
          productName: String(prod.name),
          quantity: qty,
          unitPriceMinor,
          variationName: matchedVar ? String(matchedVar.name) : 'Standard',
          addonNames: validAddonNames,
          addonTotalMinor,
          itemDiscountMinor,
          lineTotalMinor,
          costEstimateMinor,
          costSnapshot: finalSnapshot,
          notes: typeof rawItem.notes === 'string' ? rawItem.notes.slice(0, 200) : '',
        };
      });

      // Compute deterministic totals
      const netAfterItemDiscounts = Math.max(0, grossSubtotalMinor - itemDiscountsMinor);
      const clampedBillDiscount = Math.min(netAfterItemDiscounts, billDiscountMinor);
      const taxableAmount = Math.max(0, netAfterItemDiscounts - clampedBillDiscount);
      const serviceChargeMinor = Math.round((taxableAmount * serviceChargeBps) / 10000);
      const taxMinor = Math.round((taxableAmount * vatRateBps) / 10000);
      const totalMinor = taxableAmount + serviceChargeMinor + taxMinor;

      let settlement;
      try {
        settlement = computeSettlementTransition({
          orderTotalMinor: totalMinor,
          existingPaidMinor: 0,
          currentOrderStatus: 'OPEN',
          holdOpen: true,
          customerId,
          loyaltyAwarded: false,
          payments: [],
          recordedByUid: user.id,
          recordedByName: user.name.slice(0, 120),
          idempotencyKey: clientUuid,
          recordedAtIso: nowIso,
        });
      } catch (err) {
        if (err instanceof SettlementValidationError) {
          throw new ApiError(err.message, err.status);
        }
        throw err;
      }

      const validPayments = settlement.newPayments;
      const paidMinor = settlement.nextPaidMinor;
      const orderStatus = settlement.nextOrderStatus;
      const paymentStatus = settlement.nextPaymentStatus;
      const changeMinor = settlement.nextChangeMinor;
      const orderId = `ord_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const orderNumber = `ORD-${Date.now().toString().slice(-5)}`;

      // 3. Execute atomic writes
      for (const [ingId, deductQty] of ingredientDeductions.entries()) {
        const ing = ingRawMap.get(ingId);
        if (!ing) continue;
        const nextStock = roundIngredientQuantity(Number(ing.currentStock) - deductQty);
        if (nextStock < 0) {
          warnings.push(`Inventory warning on ${ing.name}: deducted ${deductQty} ${ing.unit} below zero (${nextStock}).`);
        }
        tx.update(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', ingId), {
          currentStock: Math.max(0, nextStock),
          updatedAt: fs.serverTimestamp(),
        });
        const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        tx.set(fs.doc(fs.db, 'tenants', tenantId, 'movements', movId), {
          id: movId,
          tenantId,
          ownerUid,
          memberUids,
          invitedEmails,
          ingredientId: ingId,
          ingredientName: String(ing.name),
          type: 'ORDER_DEDUCTION',
          quantityDelta: -deductQty,
          unit: String(ing.unit),
          referenceId: orderNumber,
          reason: `Auto recipe deduction for ${orderNumber}`,
          createdBy: user.name.slice(0, 120),
          createdAt: fs.serverTimestamp(),
        });
      }

      tx.set(fs.doc(fs.db, 'tenants', tenantId, 'orders', orderId), {
        id: orderId,
        clientUuid,
        orderNumber,
        tenantId,
        ownerUid,
        memberUids,
        invitedEmails,
        orderType,
        tableId,
        tableNumber,
        guestCount,
        customerId,
        customerName: customerSnapData ? String(customerSnapData.name) : null,
        staffId: user.id,
        staffName: user.name.slice(0, 120),
        items: preparedItems,
        subtotalMinor: grossSubtotalMinor,
        itemDiscountsMinor,
        billDiscountMinor: clampedBillDiscount,
        taxMinor,
        serviceChargeMinor,
        totalMinor,
        paidMinor,
        changeMinor,
        payments: validPayments,
        paymentStatus,
        loyaltyAwarded: settlement.shouldAwardLoyalty,
        status: orderStatus,
        kitchenStatus: 'PENDING',
        priority,
        notes,
        stockDeducted: true,
        stockReversed: false,
        createdAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp(),
      });

      let remainingToApply = totalMinor;
      for (const p of validPayments) {
        const appliedMinor = Math.min(remainingToApply, p.amountMinor);
        remainingToApply = Math.max(0, remainingToApply - appliedMinor);
        const entryChangeMinor = Math.max(0, p.amountMinor - appliedMinor);
        const ledgerId = `led_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        tx.set(fs.doc(fs.db, 'tenants', tenantId, 'paymentLedger', ledgerId), {
          id: ledgerId,
          tenantId,
          ownerUid,
          memberUids,
          invitedEmails,
          orderId,
          orderNumber,
          idempotencyKey: clientUuid,
          method: p.method,
          amountMinor: p.amountMinor,
          appliedMinor,
          changeMinor: entryChangeMinor,
          reference: p.reference,
          verificationStatus: p.verificationStatus === 'PENDING' ? 'PENDING' : 'MANUAL_RECORDED',
          recordedByUid: user.id,
          recordedByName: user.name.slice(0, 120),
          source: 'COUNTER',
          createdAt: fs.serverTimestamp(),
        });
      }

      tx.set(idempRef, {
        clientUuid,
        tenantId,
        orderId,
        orderNumber,
        createdAt: fs.serverTimestamp(),
      });

      if (tableId && orderType === 'DINE_IN') {
        tx.update(fs.doc(fs.db, 'tenants', tenantId, 'tables', tableId), {
          status: orderStatus === 'PAID' ? 'AVAILABLE' : 'OCCUPIED',
          guestCount: orderStatus === 'PAID' ? 0 : guestCount,
          activeOrderId: orderStatus === 'PAID' ? null : orderId,
          updatedAt: fs.serverTimestamp(),
        });
      }

      if (settlement.shouldAwardLoyalty && customerId && customerSnapData) {
        tx.update(fs.doc(fs.db, 'tenants', tenantId, 'customers', customerId), {
          loyaltyPoints: Number(customerSnapData.loyaltyPoints || 0) + settlement.loyaltyPointsToAward,
          updatedAt: fs.serverTimestamp(),
        });
      }

      const audId = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      tx.set(fs.doc(fs.db, 'tenants', tenantId, 'auditLogs', audId), {
        id: audId,
        tenantId,
        ownerUid,
        actorId: user.id,
        actorName: user.name.slice(0, 120),
        actorRole: user.role,
        action: 'CREATE_ORDER',
        entityType: 'ORDER',
        entityId: orderId,
        details: `${orderNumber} (${orderType}) · Total ${totalMinor} minor · ${paymentStatus} · ${warnings.length ? warnings.join(' ') : 'OK'}`.slice(0, 500),
        createdAt: fs.serverTimestamp(),
      });

      return {
        orderId,
        clientUuid,
        orderNumber,
        status: orderStatus,
        paymentStatus,
        paidMinor,
        changeMinor,
        totalMinor,
        warnings,
        syncedAt: new Date().toISOString(),
      };
    });
  } catch (err) {
    rethrowFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function handleFirestoreRequest<T>(
  path: string,
  options: RequestInit,
  user: UserAccount
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? (JSON.parse(String(options.body)) as Record<string, unknown>) : {};
  const tenantId = user.tenantId;
  const opType =
    method === 'GET'
      ? OperationType.GET
      : method === 'POST'
        ? OperationType.CREATE
        : method === 'PATCH' || method === 'PUT'
          ? OperationType.UPDATE
          : OperationType.WRITE;

  try {
    if (path === '/auth/me') {
      let tenant: TenantBusiness | null = null;
      if (tenantId) {
        const snap = await fs.getDoc(fs.doc(fs.db, 'tenants', tenantId));
        if (snap.exists()) tenant = hydrateTenantDoc(snap.data());
      }
      return { user, tenant } as T;
    }

    if (path === '/auth/profile' && method === 'PATCH') {
      if (user.role === 'SUPER_ADMIN') {
        throw new ApiError('Super Admin identity is verified directly via Google Authentication and cannot be altered here.', 400);
      }
      const name = String(body.name || '').trim().slice(0, 120);
      const phone = String(body.phone || '').trim().slice(0, 40);
      if (!name) throw new ApiError('Name is required.', 400);
      const userSnap = await fs.getDoc(fs.doc(fs.db, 'users', user.id));
      if (!userSnap.exists()) {
        throw new ApiError('User profile record not found in Cloud Firestore.', 404);
      }
      const batch = fs.writeBatch(fs.db);
      batch.update(fs.doc(fs.db, 'users', user.id), { displayName: name, updatedAt: fs.serverTimestamp() });
      batch.update(fs.doc(fs.db, 'users', user.id, 'private', 'profile'), { phone, updatedAt: fs.serverTimestamp() });
      await batch.commit();
      return { ok: true } as T;
    }

    if (path === '/auth/change-password') {
      throw new ApiError('Authentication is managed securely by your verified Google Account.', 400);
    }

  if (path === '/pos/bootstrap' && method === 'GET') {
    return (await fetchTenantSnapshotFromFirestore(user)) as T;
  }

  if (path === '/pos/orders' && method === 'POST') {
    if (!tenantId) throw new ApiError('Missing tenant workspace.', 400);
    return (await createOrderAtomicInFirestore(user, tenantId, body)) as T;
  }

  const resolveOrderDocRef = async (idOrClientUuid: string) => {
    const directRef = fs.doc(fs.db, 'tenants', tenantId!, 'orders', idOrClientUuid);
    const directSnap = await fs.getDoc(directRef);
    if (directSnap.exists()) return directRef;
    const idempSnap = await fs.getDoc(fs.doc(fs.db, 'tenants', tenantId!, 'idempotency', idOrClientUuid));
    if (idempSnap.exists() && idempSnap.data()?.orderId) {
      return fs.doc(fs.db, 'tenants', tenantId!, 'orders', String(idempSnap.data().orderId));
    }
    throw new ApiError('Order not found in Cloud Firestore.', 404);
  };

  const settleOrderAtomicInFirestore = async (
    orderIdOrUuid: string,
    reqBody: Record<string, unknown>,
    source: 'SETTLE' | 'OFFLINE_SYNC'
  ) => {
    requireRole(user, ['OWNER', 'MANAGER', 'CASHIER'], 'Only Owners, Managers, or Cashiers can settle payments.');
    const orderRef = await resolveOrderDocRef(orderIdOrUuid);
    const idempotencyKeyRaw =
      typeof reqBody.idempotencyKey === 'string' && reqBody.idempotencyKey.trim()
        ? reqBody.idempotencyKey.trim()
        : `stl_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const idempotencyKey = idempotencyKeyRaw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
    if (idempotencyKey.length < 6) {
      throw new ApiError('Invalid settlement idempotency key.', 400);
    }

    const rawPayments = Array.isArray(reqBody.payments) ? (reqBody.payments as RawPaymentInput[]) : [];

    // Delegate to Firebase Cloud Function settlement endpoint when configured
    const serverRes = await callAuthoritativeSettlementFunction({
      tenantId: tenantId!,
      orderId: orderRef.id,
      payments: rawPayments.map((p) => ({
        method: String(p.method || 'CASH'),
        amountMinor: Math.round(Number(p.amountMinor) || 0),
        reference: typeof p.reference === 'string' ? p.reference : undefined,
      })),
      idempotencyKey,
    });
    // The server endpoint is mandatory. There is deliberately no client-side transaction fallback.
    return serverRes;

    // Legacy client-side settlement implementation is unreachable and will be removed after
    // compatibility tests confirm all callers use the server endpoint.
    const reqRef = fs.doc(fs.db, 'tenants', tenantId!, 'settlementRequests', idempotencyKey);

    return fs.runTransaction(fs.db, async (tx) => {
      const [reqSnap, oSnap, tSnap] = await Promise.all([
        tx.get(reqRef),
        tx.get(orderRef),
        tx.get(fs.doc(fs.db, 'tenants', tenantId!)),
      ]);
      if (!oSnap.exists()) throw new ApiError('Order not found.', 404);
      const order = oSnap.data();

      if (reqSnap.exists()) {
        const prevReq = reqSnap.data();
        return {
          ok: true,
          deduplicated: true,
          status: String(prevReq.nextStatus || order.status),
          paymentStatus: String(prevReq.nextPaymentStatus || order.paymentStatus || 'PAID'),
          paidMinor: Number(order.paidMinor || 0),
          changeMinor: Number(order.changeMinor || 0),
        };
      }

      if (tSnap.exists()) {
        const td = tSnap.data();
        if (td.subscriptionStatus === 'SUSPENDED' || td.subscriptionStatus === 'EXPIRED') {
          throw new ApiError(`Workspace subscription is ${String(td.subscriptionStatus)}.`, 403);
        }
        if (
          td.subscriptionStatus === 'TRIAL' &&
          typeof td.trialEndDate === 'string' &&
          Date.parse(td.trialEndDate) < Date.now()
        ) {
          throw new ApiError('Your 14-day free trial has ended. Renew subscription to continue.', 403);
        }
      }

      let customerSnapData: DocumentData | null = null;
      const customerId = order.customerId ? String(order.customerId) : null;
      if (customerId) {
        const cSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId!, 'customers', customerId));
        if (cSnap.exists()) customerSnapData = cSnap.data();
      }

      const nowIso = new Date().toISOString();
      let settlement;
      try {
        settlement = computeSettlementTransition({
          orderTotalMinor: Number(order.totalMinor || 0),
          existingPaidMinor: Number(order.paidMinor || 0),
          currentOrderStatus: String(order.status || 'OPEN') as 'OPEN' | 'PAID' | 'REFUNDED' | 'VOIDED' | 'PARTIAL',
          holdOpen: false,
          customerId,
          loyaltyAwarded: Boolean(order.loyaltyAwarded),
          payments: rawPayments,
          recordedByUid: user.id,
          recordedByName: user.name.slice(0, 120),
          idempotencyKey,
          recordedAtIso: nowIso,
        });
      } catch (err) {
        if (err instanceof SettlementValidationError) {
          throw new ApiError(err.message, err.status);
        }
        throw err;
      }

      const existingPayments = Array.isArray(order.payments) ? [...order.payments] : [];
      const mergedPayments = [...existingPayments, ...settlement.newPayments];
      const ownerUid = String(order.ownerUid || tSnap.data()?.ownerUid || '');
      const memberUids = Array.isArray(order.memberUids) ? order.memberUids : [ownerUid];
      const invitedEmails = Array.isArray(order.invitedEmails) ? order.invitedEmails : [];

      tx.update(orderRef, {
        payments: mergedPayments,
        paidMinor: settlement.nextPaidMinor,
        changeMinor: settlement.nextChangeMinor,
        status: settlement.nextOrderStatus,
        paymentStatus: settlement.nextPaymentStatus,
        loyaltyAwarded: Boolean(order.loyaltyAwarded) || settlement.shouldAwardLoyalty,
        updatedAt: fs.serverTimestamp(),
      });

      tx.set(reqRef, {
        id: idempotencyKey,
        tenantId: tenantId!,
        orderId: orderRef.id,
        idempotencyKey,
        addedMinor: settlement.addedTenderMinor,
        nextStatus: settlement.nextOrderStatus,
        nextPaymentStatus: settlement.nextPaymentStatus,
        createdAt: fs.serverTimestamp(),
      });

      let remainingToApply = Math.max(0, Number(order.totalMinor || 0) - Number(order.paidMinor || 0));
      for (const p of settlement.newPayments) {
        const appliedMinor = Math.min(remainingToApply, p.amountMinor);
        remainingToApply = Math.max(0, remainingToApply - appliedMinor);
        const entryChangeMinor = Math.max(0, p.amountMinor - appliedMinor);
        const ledgerId = `led_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        tx.set(fs.doc(fs.db, 'tenants', tenantId!, 'paymentLedger', ledgerId), {
          id: ledgerId,
          tenantId: tenantId!,
          ownerUid,
          memberUids,
          invitedEmails,
          orderId: orderRef.id,
          orderNumber: String(order.orderNumber || ''),
          idempotencyKey,
          method: p.method,
          amountMinor: p.amountMinor,
          appliedMinor,
          changeMinor: entryChangeMinor,
          reference: p.reference,
          verificationStatus: p.verificationStatus === 'PENDING' ? 'PENDING' : 'MANUAL_RECORDED',
          recordedByUid: user.id,
          recordedByName: user.name.slice(0, 120),
          source,
          createdAt: fs.serverTimestamp(),
        });
      }

      if (settlement.nextOrderStatus === 'PAID' && order.tableId) {
        tx.update(fs.doc(fs.db, 'tenants', tenantId!, 'tables', String(order.tableId)), {
          status: 'AVAILABLE',
          guestCount: 0,
          activeOrderId: null,
          updatedAt: fs.serverTimestamp(),
        });
      }

      if (settlement.shouldAwardLoyalty && customerId && customerSnapData) {
        tx.update(fs.doc(fs.db, 'tenants', tenantId!, 'customers', customerId), {
          loyaltyPoints: Number(customerSnapData.loyaltyPoints || 0) + settlement.loyaltyPointsToAward,
          updatedAt: fs.serverTimestamp(),
        });
      }

      const audId = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      tx.set(fs.doc(fs.db, 'tenants', tenantId!, 'auditLogs', audId), {
        id: audId,
        tenantId: tenantId!,
        ownerUid,
        actorId: user.id,
        actorName: user.name.slice(0, 120),
        actorRole: user.role,
        action: source === 'OFFLINE_SYNC' ? 'SETTLE_PAYMENT_SYNC' : 'SETTLE_PAYMENT',
        entityType: 'ORDER',
        entityId: orderRef.id,
        details: `${String(order.orderNumber || orderRef.id)} settled +${settlement.addedTenderMinor} minor (${settlement.nextPaymentStatus}) · key ${idempotencyKey}`.slice(0, 500),
        createdAt: fs.serverTimestamp(),
      });

      return {
        ok: true,
        deduplicated: false,
        status: settlement.nextOrderStatus,
        paymentStatus: settlement.nextPaymentStatus,
        paidMinor: settlement.nextPaidMinor,
        changeMinor: settlement.nextChangeMinor,
      };
    });
  };

  if (path === '/sync' && method === 'POST') {
    if (!tenantId) throw new ApiError('Missing tenant workspace.', 400);
    const type = String(body.type || '');
    const clientUuid = String(body.clientUuid || '');
    const payload = (body.payload || {}) as Record<string, unknown>;
    if (!type || !clientUuid) throw new ApiError('clientUuid and sync type are required.', 400);

    if (type === 'CREATE_ORDER') {
      return (await createOrderAtomicInFirestore(user, tenantId, { ...payload, clientUuid })) as T;
    }

    if (type === 'UPDATE_KITCHEN_STATUS') {
      requireRole(user, ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'], 'Unauthorized to update kitchen ticket status.');
      const orderId = String(payload.orderId || '');
      const kitchenStatus = String(payload.kitchenStatus || '');
      if (!['PENDING', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'].includes(kitchenStatus)) {
        throw new ApiError('Invalid kitchen status.', 400);
      }
      const orderRef = await resolveOrderDocRef(orderId);
      await fs.updateDoc(orderRef, {
        kitchenStatus,
        updatedAt: fs.serverTimestamp(),
      });
      return { ok: true, syncedAt: new Date().toISOString() } as T;
    }

    if (type === 'SETTLE_ORDER') {
      const orderId = String(payload.orderId || '');
      if (!orderId) throw new ApiError('orderId is required for SETTLE_ORDER sync.', 400);
      return (await settleOrderAtomicInFirestore(
        orderId,
        {
          payments: payload.payments,
          idempotencyKey: typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey : clientUuid,
        },
        'OFFLINE_SYNC'
      )) as T;
    }

    throw new ApiError(`Unsupported sync operation: ${type}`, 400);
  }

  // Kitchen Display
  const kdsMatch = path.match(/^\/pos\/orders\/([^/]+)\/kitchen-status$/);
  if (kdsMatch && method === 'PATCH' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'], 'Unauthorized to update kitchen ticket status.');
    const kitchenStatus = String(body.kitchenStatus || '');
    if (!['PENDING', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'].includes(kitchenStatus)) {
      throw new ApiError('Invalid kitchen status.', 400);
    }
    const orderRef = await resolveOrderDocRef(kdsMatch[1]);
    await fs.updateDoc(orderRef, {
      kitchenStatus,
      updatedAt: fs.serverTimestamp(),
    });
    return { ok: true, kitchenStatus, updatedAt: new Date().toISOString() } as T;
  }

  // Settle Order
  const settleMatch = path.match(/^\/pos\/orders\/([^/]+)\/settle$/);
  if (settleMatch && method === 'POST' && tenantId) {
    return (await settleOrderAtomicInFirestore(settleMatch[1], body, 'SETTLE')) as T;
  }

  // Refund / Void
  const refundMatch = path.match(/^\/pos\/orders\/([^/]+)\/refund-void$/);
  if (refundMatch && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only restaurant Owners or Managers can process refunds or voids.');
    const action = body.action === 'REFUNDED' ? 'REFUNDED' : 'VOIDED';
    const orderRef = await resolveOrderDocRef(refundMatch[1]);
    return (await fs.runTransaction(fs.db, async (tx) => {
      const oSnap = await tx.get(orderRef);
      if (!oSnap.exists()) throw new ApiError('Order not found.', 404);
      const order = oSnap.data();
      if (order.status === 'REFUNDED' || order.status === 'VOIDED') {
        throw new ApiError(`Order is already ${order.status}.`, 409);
      }

      const shouldReverse = Boolean(body.reverseStock) && Boolean(order.stockDeducted) && !Boolean(order.stockReversed);
      const ownerUid = String(order.ownerUid);
      const memberUids = Array.isArray(order.memberUids) ? order.memberUids : [ownerUid];

      const reversals = new Map<string, number>();
      const legacyItemsToInspect: Array<{ productId: string; quantity: number }> = [];

      if (shouldReverse && Array.isArray(order.items)) {
        for (const it of order.items as Array<{
          productId: string;
          quantity: number;
          costSnapshot?: {
            ingredientBreakdown?: Array<{
              ingredientId?: string;
              convertedQuantity?: number | null;
            }>;
          };
        }>) {
          const itemQty = Math.max(1, Math.floor(Number(it.quantity) || 1));
          if (it.costSnapshot) {
            const snapshotLines = it.costSnapshot.ingredientBreakdown || [];
            // Reverse using exact historical unit-converted quantities from the order's frozen recipe version
            for (const line of snapshotLines) {
              if (
                line &&
                typeof line.ingredientId === 'string' &&
                line.ingredientId &&
                typeof line.convertedQuantity === 'number' &&
                Number.isFinite(line.convertedQuantity) &&
                line.convertedQuantity > 0
              ) {
                reversals.set(
                  line.ingredientId,
                  roundIngredientQuantity((reversals.get(line.ingredientId) || 0) + line.convertedQuantity * itemQty)
                );
              }
            }
          } else {
            legacyItemsToInspect.push({ productId: it.productId, quantity: itemQty });
          }
        }
      }

      const legacyRecipePairs: Array<{ ingredientId: string; quantity: number; recipeUnit?: string }> = [];
      for (const leg of legacyItemsToInspect) {
        const pSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'products', leg.productId));
        if (!pSnap.exists()) continue;
        const recs = Array.isArray(pSnap.data().recipe) ? pSnap.data().recipe : [];
        for (const r of recs as Array<{ ingredientId: string; unit?: string; quantity: number }>) {
          if (r.ingredientId && Number(r.quantity) > 0) {
            legacyRecipePairs.push({
              ingredientId: r.ingredientId,
              quantity: Number(r.quantity) * leg.quantity,
              recipeUnit: typeof r.unit === 'string' ? r.unit : undefined,
            });
          }
        }
      }

      const allReverseIngredientIds = new Set<string>([
        ...reversals.keys(),
        ...legacyRecipePairs.map((p) => p.ingredientId),
      ]);

      const ingDocs = new Map<string, DocumentData>();
      for (const ingId of allReverseIngredientIds) {
        const iSnap = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', ingId));
        if (iSnap.exists()) ingDocs.set(ingId, iSnap.data());
      }

      for (const pair of legacyRecipePairs) {
        const ing = ingDocs.get(pair.ingredientId);
        if (!ing) continue;
        const conv = convertRecipeQuantityToIngredientUnit(
          pair.quantity,
          pair.recipeUnit || String(ing.unit || ''),
          String(ing.unit || '')
        );
        if (conv.ok && conv.convertedQuantity !== null) {
          reversals.set(
            pair.ingredientId,
            roundIngredientQuantity((reversals.get(pair.ingredientId) || 0) + conv.convertedQuantity)
          );
        }
      }

      for (const [ingId, delta] of reversals.entries()) {
        const ing = ingDocs.get(ingId);
        if (!ing) continue;
        tx.update(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', ingId), {
          currentStock: roundIngredientQuantity(Number(ing.currentStock) + delta),
          updatedAt: fs.serverTimestamp(),
        });
        const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        tx.set(fs.doc(fs.db, 'tenants', tenantId, 'movements', movId), {
          id: movId,
          tenantId,
          ownerUid,
          memberUids,
          ingredientId: ingId,
          ingredientName: String(ing.name),
          type: 'REFUND_REVERSAL',
          quantityDelta: delta,
          unit: String(ing.unit),
          referenceId: String(order.orderNumber),
          reason: `Stock reversal on ${action}: ${String(body.reason || 'Policy approved')}`.slice(0, 240),
          createdBy: user.name.slice(0, 120),
          createdAt: fs.serverTimestamp(),
        });
      }

      tx.update(orderRef, {
        status: action,
        kitchenStatus: 'CANCELLED',
        stockReversed: shouldReverse ? true : Boolean(order.stockReversed),
        updatedAt: fs.serverTimestamp(),
      });

      if (order.tableId) {
        tx.update(fs.doc(fs.db, 'tenants', tenantId, 'tables', String(order.tableId)), {
          status: 'AVAILABLE',
          guestCount: 0,
          activeOrderId: null,
          updatedAt: fs.serverTimestamp(),
        });
      }

      const audId = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      tx.set(fs.doc(fs.db, 'tenants', tenantId, 'auditLogs', audId), {
        id: audId,
        tenantId,
        ownerUid,
        actorId: user.id,
        actorName: user.name.slice(0, 120),
        actorRole: user.role,
        action: `ORDER_${action}`,
        entityType: 'ORDER',
        entityId: String(order.id),
        details: `${order.orderNumber} marked ${action}. Stock reversed: ${shouldReverse}`.slice(0, 500),
        createdAt: fs.serverTimestamp(),
      });

      return { ok: true, status: action, stockReversed: shouldReverse };
    })) as T;
  }

  // Tables
  if (path === '/pos/tables/transfer' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER', 'CASHIER'], 'Unauthorized to transfer dining tables.');
    const fromRef = fs.doc(fs.db, 'tenants', tenantId, 'tables', String(body.fromTableId));
    const toRef = fs.doc(fs.db, 'tenants', tenantId, 'tables', String(body.toTableId));
    await fs.runTransaction(fs.db, async (tx) => {
      const [fromSnap, toSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
      if (!fromSnap.exists() || !toSnap.exists()) throw new ApiError('Source or target table not found.', 404);
      const fromTbl = fromSnap.data();
      const toTbl = toSnap.data();
      if (toTbl.status !== 'AVAILABLE') throw new ApiError('Target table is not available.', 409);

      tx.update(toRef, {
        status: fromTbl.status,
        guestCount: Number(fromTbl.guestCount || 0),
        activeOrderId: fromTbl.activeOrderId || null,
        updatedAt: fs.serverTimestamp(),
      });
      tx.update(fromRef, {
        status: 'AVAILABLE',
        guestCount: 0,
        activeOrderId: null,
        updatedAt: fs.serverTimestamp(),
      });
    });
    return { ok: true } as T;
  }

  if (path === '/pos/tables' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can add dining tables.');
    const meta = await getTenantMeta(tenantId);
    const tableNumber = String(body.tableNumber || '').trim().slice(0, 32);
    const section = String(body.section || 'Main Dining').trim().slice(0, 80);
    const capacity = Math.max(1, Math.min(40, Math.round(Number(body.capacity) || 4)));
    if (!tableNumber) throw new ApiError('Table number is required.', 400);
    const id = `tbl_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    await fs.setDoc(fs.doc(fs.db, 'tenants', tenantId, 'tables', id), {
      id,
      tenantId,
      ownerUid: meta.ownerUid,
      memberUids: meta.memberUids,
      invitedEmails: meta.invitedEmails,
      tableNumber,
      section: section || 'Main Dining',
      capacity,
      status: 'AVAILABLE',
      guestCount: 0,
      activeOrderId: null,
      reservationName: null,
      reservationTime: null,
      updatedAt: fs.serverTimestamp(),
    });
    return { ok: true, id } as T;
  }

  const tblMatch = path.match(/^\/pos\/tables\/([^/]+)$/);
  if (tblMatch && method === 'PATCH' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER', 'CASHIER'], 'Unauthorized to update dining table status.');
    const tblRef = fs.doc(fs.db, 'tenants', tenantId, 'tables', tblMatch[1]);
    const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
    if (typeof body.status === 'string') patch.status = body.status;
    if (typeof body.guestCount === 'number') patch.guestCount = Math.max(0, Math.round(body.guestCount));
    if (body.reservationName !== undefined) patch.reservationName = body.reservationName ? String(body.reservationName).slice(0, 120) : null;
    if (body.reservationTime !== undefined) patch.reservationTime = body.reservationTime ? String(body.reservationTime).slice(0, 64) : null;
    await fs.updateDoc(tblRef, patch);
    return { ok: true } as T;
  }

  // Categories CRUD
  if (path === '/pos/categories' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can manage menu categories.');
    const meta = await getTenantMeta(tenantId);
    const name = String(body.name || '').trim().slice(0, 100);
    if (!name) throw new ApiError('Category name is required.', 400);
    const id = `cat_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    await fs.setDoc(fs.doc(fs.db, 'tenants', tenantId, 'categories', id), {
      id,
      tenantId,
      ownerUid: meta.ownerUid,
      memberUids: meta.memberUids,
      invitedEmails: meta.invitedEmails,
      name,
      sortOrder: Math.max(0, Math.round(Number(body.sortOrder) || 10)),
      isActive: true,
      updatedAt: fs.serverTimestamp(),
    });
    return { ok: true, id } as T;
  }

  // Menu CRUD
  if (path === '/pos/menu' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can create or edit menu items.');
    const meta = await getTenantMeta(tenantId);
    const productId = typeof body.id === 'string' && body.id ? body.id : `prd_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const prodRef = fs.doc(fs.db, 'tenants', tenantId, 'products', productId);
    const existing = await fs.getDoc(prodRef);

    const recipe = Array.isArray(body.recipe)
      ? (body.recipe as Array<{ ingredientId: string; unit?: string; quantity: number }>)
          .filter((r) => r.ingredientId && Number(r.quantity) > 0)
          .slice(0, 30)
          .map((r) => ({
            ingredientId: String(r.ingredientId).slice(0, 128),
            quantity: roundIngredientQuantity(Number(r.quantity)),
            ...(typeof r.unit === 'string' && r.unit.trim() ? { unit: r.unit.trim().slice(0, 24) } : {}),
          }))
      : [];

    if (existing.exists()) {
      await fs.updateDoc(prodRef, {
        categoryId: String(body.categoryId),
        name: String(body.name || '').trim().slice(0, 140),
        description: String(body.description || '').slice(0, 400),
        sku: String(body.sku || existing.data().sku || '').slice(0, 64),
        regularPriceMinor: Math.max(0, Math.round(Number(body.regularPriceMinor) || 0)),
        sellingPriceMinor: Math.max(0, Math.round(Number(body.sellingPriceMinor) || 0)),
        costPriceMinor: Math.max(0, Math.round(Number(body.costPriceMinor) || 0)),
        variations: Array.isArray(body.variations) ? body.variations : [],
        addons: Array.isArray(body.addons) ? body.addons : [],
        recipe,
        isAvailable: body.isAvailable !== false,
        updatedAt: fs.serverTimestamp(),
      });
    } else {
      await fs.setDoc(prodRef, {
        id: productId,
        tenantId,
        ownerUid: meta.ownerUid,
        memberUids: meta.memberUids,
        invitedEmails: meta.invitedEmails,
        categoryId: String(body.categoryId),
        name: String(body.name || '').trim().slice(0, 140),
        description: String(body.description || '').slice(0, 400),
        sku: String(body.sku || `SKU-${Date.now().toString().slice(-4)}`).slice(0, 64),
        regularPriceMinor: Math.max(0, Math.round(Number(body.regularPriceMinor) || 0)),
        sellingPriceMinor: Math.max(0, Math.round(Number(body.sellingPriceMinor) || 0)),
        costPriceMinor: Math.max(0, Math.round(Number(body.costPriceMinor) || 0)),
        variations: Array.isArray(body.variations) ? body.variations : [],
        addons: Array.isArray(body.addons) ? body.addons : [],
        recipe,
        isAvailable: body.isAvailable !== false,
        isArchived: false,
        updatedAt: fs.serverTimestamp(),
      });
    }
    return { ok: true, id: productId } as T;
  }

  const menuToggleMatch = path.match(/^\/pos\/menu\/([^/]+)\/toggle$/);
  if (menuToggleMatch && method === 'PATCH' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can toggle menu availability.');
    const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
    if (typeof body.isAvailable === 'boolean') patch.isAvailable = body.isAvailable;
    if (typeof body.isArchived === 'boolean') patch.isArchived = body.isArchived;
    await fs.updateDoc(fs.doc(fs.db, 'tenants', tenantId, 'products', menuToggleMatch[1]), patch);
    return { ok: true } as T;
  }

  // Inventory
  if (path === '/pos/inventory/ingredients' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can add inventory ingredients.');
    const meta = await getTenantMeta(tenantId);
    const id = `ing_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const qty = Math.max(0, Number(body.currentStock) || 0);
    const batch = fs.writeBatch(fs.db);
    batch.set(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', id), {
      id,
      tenantId,
      ownerUid: meta.ownerUid,
      memberUids: meta.memberUids,
      invitedEmails: meta.invitedEmails,
      name: String(body.name).trim().slice(0, 120),
      unit: String(body.unit).trim().slice(0, 24),
      currentStock: qty,
      minStockLevel: Math.max(0, Number(body.minStockLevel) || 0),
      costPerUnitMinor: Math.max(0, Math.round(Number(body.costPerUnitMinor) || 0)),
      updatedAt: fs.serverTimestamp(),
    });
    if (qty > 0) {
      const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      batch.set(fs.doc(fs.db, 'tenants', tenantId, 'movements', movId), {
        id: movId,
        tenantId,
        ownerUid: meta.ownerUid,
        memberUids: meta.memberUids,
        invitedEmails: meta.invitedEmails,
        ingredientId: id,
        ingredientName: String(body.name).trim().slice(0, 120),
        type: 'STOCK_IN',
        quantityDelta: qty,
        unit: String(body.unit).trim().slice(0, 24),
        referenceId: 'INIT',
        reason: 'Initial stock entry',
        createdBy: user.name.slice(0, 120),
        createdAt: fs.serverTimestamp(),
      });
    }
    await batch.commit();
    return { ok: true, id } as T;
  }

  const ingEditMatch = path.match(/^\/pos\/inventory\/ingredients\/([^/]+)$/);
  if (ingEditMatch && method === 'PATCH' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can edit inventory ingredients.');
    const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 120);
    if (typeof body.unit === 'string' && body.unit.trim()) patch.unit = body.unit.trim().slice(0, 24);
    if (typeof body.minStockLevel === 'number' && Number.isFinite(body.minStockLevel)) {
      patch.minStockLevel = Math.max(0, Number(body.minStockLevel));
    }
    if (typeof body.costPerUnitMinor === 'number' && Number.isFinite(body.costPerUnitMinor)) {
      patch.costPerUnitMinor = Math.max(0, Math.round(Number(body.costPerUnitMinor)));
    }
    await fs.updateDoc(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', ingEditMatch[1]), patch);
    return { ok: true } as T;
  }

  if (path === '/pos/inventory/adjust' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER', 'KITCHEN_STAFF'], 'Unauthorized to adjust inventory levels.');
    const ingId = String(body.ingredientId);
    const type = String(body.type || 'ADJUSTMENT') as 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'WASTE';
    const qty = Number(body.quantity) || 0;
    const delta = type === 'STOCK_OUT' || type === 'WASTE' ? -Math.abs(qty) : type === 'STOCK_IN' ? Math.abs(qty) : qty;

    return (await fs.runTransaction(fs.db, async (tx) => {
      const ingRef = fs.doc(fs.db, 'tenants', tenantId, 'ingredients', ingId);
      const ingSnap = await tx.get(ingRef);
      if (!ingSnap.exists()) throw new ApiError('Ingredient not found.', 404);
      const ing = ingSnap.data();
      const nextStock = Math.max(0, Number((Number(ing.currentStock) + delta).toFixed(3)));
      tx.update(ingRef, { currentStock: nextStock, updatedAt: fs.serverTimestamp() });
      const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      tx.set(fs.doc(fs.db, 'tenants', tenantId, 'movements', movId), {
        id: movId,
        tenantId,
        ownerUid: String(ing.ownerUid),
        memberUids: Array.isArray(ing.memberUids) ? ing.memberUids : [String(ing.ownerUid)],
        ingredientId: ingId,
        ingredientName: String(ing.name),
        type,
        quantityDelta: delta,
        unit: String(ing.unit),
        referenceId: `ADJ-${Date.now().toString().slice(-4)}`,
        reason: String(body.reason || type).slice(0, 240),
        createdBy: user.name.slice(0, 120),
        createdAt: fs.serverTimestamp(),
      });
      return { ok: true, currentStock: nextStock };
    })) as T;
  }

  // Suppliers & Purchase Orders
  if (path === '/pos/suppliers' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can add suppliers.');
    const meta = await getTenantMeta(tenantId);
    const id = `sup_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    await fs.setDoc(fs.doc(fs.db, 'tenants', tenantId, 'suppliers', id), {
      id,
      tenantId,
      ownerUid: meta.ownerUid,
      memberUids: meta.memberUids,
      invitedEmails: meta.invitedEmails,
      name: String(body.name).trim().slice(0, 140),
      contactPerson: String(body.contactPerson || '').slice(0, 120),
      phone: String(body.phone || '').slice(0, 40),
      email: String(body.email || '').slice(0, 160),
      address: String(body.address || '').slice(0, 240),
      outstandingBalanceMinor: 0,
      updatedAt: fs.serverTimestamp(),
    });
    return { ok: true, id } as T;
  }

  const supPayMatch = path.match(/^\/pos\/suppliers\/([^/]+)\/pay$/);
  if (supPayMatch && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can record supplier payments.');
    const amt = Math.max(0, Math.round(Number(body.amountMinor) || 0));
    await fs.runTransaction(fs.db, async (tx) => {
      const ref = fs.doc(fs.db, 'tenants', tenantId, 'suppliers', supPayMatch[1]);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new ApiError('Supplier not found.', 404);
      tx.update(ref, {
        outstandingBalanceMinor: Math.max(0, Number(snap.data().outstandingBalanceMinor || 0) - amt),
        updatedAt: fs.serverTimestamp(),
      });
    });
    return { ok: true } as T;
  }

  const supEditMatch = path.match(/^\/pos\/suppliers\/([^/]+)$/);
  if (supEditMatch && method === 'PATCH' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can edit suppliers.');
    await fs.updateDoc(fs.doc(fs.db, 'tenants', tenantId, 'suppliers', supEditMatch[1]), {
      name: String(body.name || '').trim().slice(0, 140),
      contactPerson: String(body.contactPerson || '').slice(0, 120),
      phone: String(body.phone || '').slice(0, 40),
      email: String(body.email || '').slice(0, 160),
      address: String(body.address || '').slice(0, 240),
      updatedAt: fs.serverTimestamp(),
    });
    return { ok: true } as T;
  }

  if (path === '/pos/purchase-orders' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can create purchase orders.');
    const meta = await getTenantMeta(tenantId);
    const supSnap = await fs.getDoc(fs.doc(fs.db, 'tenants', tenantId, 'suppliers', String(body.supplierId)));
    const items = Array.isArray(body.items) ? (body.items as Array<{ ingredientId: string; ingredientName: string; unit: string; quantity: number; unitCostMinor: number }>) : [];
    if (!supSnap.exists() || items.length === 0) throw new ApiError('Valid supplier and purchase items are required.', 400);
    const enriched = items.map((it) => ({ ...it, totalMinor: Math.round(it.quantity * it.unitCostMinor) }));
    const id = `po_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const poNumber = `PO-${Date.now().toString().slice(-6)}`;
    await fs.setDoc(fs.doc(fs.db, 'tenants', tenantId, 'purchaseOrders', id), {
      id,
      poNumber,
      tenantId,
      ownerUid: meta.ownerUid,
      memberUids: meta.memberUids,
      invitedEmails: meta.invitedEmails,
      supplierId: String(body.supplierId),
      supplierName: String(supSnap.data().name),
      items: enriched,
      totalMinor: enriched.reduce((a, b) => a + b.totalMinor, 0),
      paidMinor: 0,
      status: 'ORDERED',
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp(),
    });
    return { ok: true, id, poNumber } as T;
  }

  const poReceiveMatch = path.match(/^\/pos\/purchase-orders\/([^/]+)\/receive$/);
  if (poReceiveMatch && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can receive purchase orders.');
    const poRef = fs.doc(fs.db, 'tenants', tenantId, 'purchaseOrders', poReceiveMatch[1]);
    await fs.runTransaction(fs.db, async (tx) => {
      const poSnap = await tx.get(poRef);
      if (!poSnap.exists()) throw new ApiError('Purchase order not found.', 404);
      const po = poSnap.data();
      if (po.status === 'RECEIVED') throw new ApiError('Goods already received.', 409);

      const supRef = fs.doc(fs.db, 'tenants', tenantId, 'suppliers', String(po.supplierId));
      const supSnap = await tx.get(supRef);

      const items = (Array.isArray(po.items) ? po.items : []) as Array<{ ingredientId: string; ingredientName: string; unit: string; quantity: number }>;
      const ingSnaps = new Map<string, DocumentData>();
      for (const it of items) {
        const s = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', it.ingredientId));
        if (s.exists()) ingSnaps.set(it.ingredientId, s.data());
      }

      const nowIso = new Date().toISOString();
      for (const it of items) {
        const ing = ingSnaps.get(it.ingredientId);
        if (ing) {
          tx.update(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', it.ingredientId), {
            currentStock: Number((Number(ing.currentStock) + Number(it.quantity)).toFixed(3)),
            updatedAt: fs.serverTimestamp(),
          });
        }
        const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        tx.set(fs.doc(fs.db, 'tenants', tenantId, 'movements', movId), {
          id: movId,
          tenantId,
          ownerUid: String(po.ownerUid),
          memberUids: Array.isArray(po.memberUids) ? po.memberUids : [String(po.ownerUid)],
          ingredientId: it.ingredientId,
          ingredientName: it.ingredientName,
          type: 'PURCHASE_RECEIPT',
          quantityDelta: Number(it.quantity),
          unit: it.unit,
          referenceId: String(po.poNumber),
          reason: `Goods received from ${po.supplierName}`.slice(0, 240),
          createdBy: user.name.slice(0, 120),
          createdAt: fs.serverTimestamp(),
        });
      }

      tx.update(poRef, { status: 'RECEIVED', receivedAt: nowIso, updatedAt: fs.serverTimestamp() });
      if (supSnap.exists()) {
        tx.update(supRef, {
          outstandingBalanceMinor: Number(supSnap.data().outstandingBalanceMinor || 0) + Number(po.totalMinor || 0),
          updatedAt: fs.serverTimestamp(),
        });
      }
    });
    return { ok: true } as T;
  }

  const poReturnMatch = path.match(/^\/pos\/purchase-orders\/([^/]+)\/return$/);
  if (poReturnMatch && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can return purchase orders.');
    const poRef = fs.doc(fs.db, 'tenants', tenantId, 'purchaseOrders', poReturnMatch[1]);
    await fs.runTransaction(fs.db, async (tx) => {
      const poSnap = await tx.get(poRef);
      if (!poSnap.exists()) throw new ApiError('Purchase order not found.', 404);
      const po = poSnap.data();
      if (po.status !== 'RECEIVED') throw new ApiError('Only received POs can be returned.', 409);

      const supRef = fs.doc(fs.db, 'tenants', tenantId, 'suppliers', String(po.supplierId));
      const supSnap = await tx.get(supRef);
      const items = (Array.isArray(po.items) ? po.items : []) as Array<{ ingredientId: string; ingredientName: string; unit: string; quantity: number }>;
      const ingSnaps = new Map<string, DocumentData>();
      for (const it of items) {
        const s = await tx.get(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', it.ingredientId));
        if (s.exists()) ingSnaps.set(it.ingredientId, s.data());
      }

      for (const it of items) {
        const ing = ingSnaps.get(it.ingredientId);
        if (ing) {
          tx.update(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', it.ingredientId), {
            currentStock: Math.max(0, Number((Number(ing.currentStock) - Number(it.quantity)).toFixed(3))),
            updatedAt: fs.serverTimestamp(),
          });
        }
        const movId = `mov_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        tx.set(fs.doc(fs.db, 'tenants', tenantId, 'movements', movId), {
          id: movId,
          tenantId,
          ownerUid: String(po.ownerUid),
          memberUids: Array.isArray(po.memberUids) ? po.memberUids : [String(po.ownerUid)],
          ingredientId: it.ingredientId,
          ingredientName: it.ingredientName,
          type: 'PURCHASE_RETURN',
          quantityDelta: -Math.abs(Number(it.quantity)),
          unit: it.unit,
          referenceId: String(po.poNumber),
          reason: `Purchase return to ${po.supplierName}`.slice(0, 240),
          createdBy: user.name.slice(0, 120),
          createdAt: fs.serverTimestamp(),
        });
      }

      tx.update(poRef, { status: 'RETURNED', updatedAt: fs.serverTimestamp() });
      if (supSnap.exists()) {
        tx.update(supRef, {
          outstandingBalanceMinor: Math.max(0, Number(supSnap.data().outstandingBalanceMinor || 0) - Number(po.totalMinor || 0)),
          updatedAt: fs.serverTimestamp(),
        });
      }
    });
    return { ok: true } as T;
  }

  // Customers CRM
  if (path === '/pos/customers' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER', 'CASHIER'], 'Unauthorized to create customer profiles.');
    const meta = await getTenantMeta(tenantId);
    const id = `cus_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    await fs.setDoc(fs.doc(fs.db, 'tenants', tenantId, 'customers', id), {
      id,
      tenantId,
      ownerUid: meta.ownerUid,
      memberUids: meta.memberUids,
      invitedEmails: meta.invitedEmails,
      name: String(body.name).trim().slice(0, 120),
      phone: String(body.phone).trim().slice(0, 40),
      email: String(body.email || '').slice(0, 160),
      notes: String(body.notes || '').slice(0, 400),
      loyaltyPoints: 0,
      segment: ['VIP', 'REGULAR', 'NEW'].includes(String(body.segment)) ? String(body.segment) : 'NEW',
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp(),
    });
    return { ok: true, id } as T;
  }

  const cusEditMatch = path.match(/^\/pos\/customers\/([^/]+)$/);
  if (cusEditMatch && method === 'PATCH' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER', 'CASHIER'], 'Unauthorized to update customer profiles.');
    const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 120);
    if (typeof body.phone === 'string' && body.phone.trim()) patch.phone = body.phone.trim().slice(0, 40);
    if (typeof body.email === 'string') patch.email = body.email.trim().slice(0, 160);
    if (typeof body.notes === 'string') patch.notes = body.notes.slice(0, 400);
    if (typeof body.loyaltyPoints === 'number' && Number.isFinite(body.loyaltyPoints)) {
      patch.loyaltyPoints = Math.max(0, Math.round(body.loyaltyPoints));
    }
    if (typeof body.segment === 'string' && ['VIP', 'REGULAR', 'NEW'].includes(body.segment)) {
      patch.segment = body.segment;
    }
    await fs.updateDoc(fs.doc(fs.db, 'tenants', tenantId, 'customers', cusEditMatch[1]), patch);
    return { ok: true } as T;
  }

  // Staff Invitations & Auto-Link Onboarding
  if (path === '/pos/staff' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only restaurant Owners or Managers can invite staff members.');
    const meta = await getTenantMeta(tenantId);
    const name = String(body.name || '').trim().slice(0, 120);
    const emailLower = normalizeEmailLower(String(body.email || '')).slice(0, 160);
    const phone = String(body.phone || '').trim().slice(0, 40);
    if (!name || !emailLower.includes('@') || emailLower.length < 5) {
      throw new ApiError('Valid staff name and Google email address are required.', 400);
    }
    if (emailLower === normalizeEmailLower(meta.tenant.email)) {
      throw new ApiError('The restaurant owner email is already linked to this workspace.', 409);
    }
    const role = ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'].includes(String(body.role)) ? String(body.role) : 'CASHIER';
    if (role === 'OWNER' && user.role !== 'OWNER' && user.role !== 'SUPER_ADMIN') {
      throw new ApiError('Only the workspace Owner can invite another Owner.', 403);
    }
    const shift = String(body.shift || 'Morning (09:00–17:00)').slice(0, 80);
    const inviteId = `inv_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

    const batch = fs.writeBatch(fs.db);
    batch.set(fs.doc(fs.db, 'staffInvites', inviteId), {
      id: inviteId,
      tenantId,
      ownerUid: meta.ownerUid,
      tenantName: meta.tenant.name.slice(0, 160),
      emailLower,
      name,
      phone,
      role,
      shift,
      status: 'PENDING',
      invitedByUid: user.id,
      claimedUid: null,
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp(),
    });
    const audId = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    batch.set(fs.doc(fs.db, 'tenants', tenantId, 'auditLogs', audId), {
      id: audId,
      tenantId,
      ownerUid: meta.ownerUid,
      actorId: user.id,
      actorName: user.name.slice(0, 120),
      actorRole: user.role,
      action: 'STAFF_INVITED',
      entityType: 'STAFF',
      entityId: inviteId,
      details: `Invited ${name} (${emailLower}) as ${role} — auto-links on first Google Sign-In.`.slice(0, 500),
      createdAt: fs.serverTimestamp(),
    });
    await batch.commit();

    if (!meta.invitedEmails.includes(emailLower)) {
      const nextInvited = Array.from(new Set([...meta.invitedEmails, emailLower])).slice(0, 30);
      await syncAccessArraysAcrossTenant(tenantId, meta.memberUids, nextInvited);
    }

    return { ok: true, id: inviteId } as T;
  }

  const staffMatch = path.match(/^\/pos\/staff\/([^/]+)$/);
  if (staffMatch && method === 'PATCH' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only restaurant Owners or Managers can update staff records.');
    const targetId = staffMatch[1];
    const inviteRef = fs.doc(fs.db, 'staffInvites', targetId);
    const inviteSnap = await fs.getDoc(inviteRef);

    if (inviteSnap.exists()) {
      const inv = inviteSnap.data();
      if (String(inv.tenantId) !== tenantId) throw new ApiError('Staff invite belongs to another workspace.', 403);
      if ((inv.role === 'OWNER' || body.role === 'OWNER') && user.role !== 'OWNER' && user.role !== 'SUPER_ADMIN') {
        throw new ApiError('Only the workspace Owner can manage Owner-level invitations.', 403);
      }
      const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
      if (typeof body.role === 'string' && ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'].includes(body.role)) {
        patch.role = body.role;
      }
      if (typeof body.shift === 'string') patch.shift = body.shift.slice(0, 80);
      if (typeof body.isActive === 'boolean') {
        patch.status = body.isActive ? 'PENDING' : 'REVOKED';
      }
      await fs.updateDoc(inviteRef, patch);

      if (typeof body.isActive === 'boolean') {
        const meta = await getTenantMeta(tenantId);
        const emailLower = normalizeEmailLower(String(inv.emailLower));
        const nextInvited = body.isActive
          ? Array.from(new Set([...meta.invitedEmails, emailLower])).slice(0, 30)
          : meta.invitedEmails.filter((e) => e !== emailLower);
        await syncAccessArraysAcrossTenant(tenantId, meta.memberUids, nextInvited);
      }
      return { ok: true } as T;
    }

    const memberRef = fs.doc(fs.db, 'tenants', tenantId, 'members', targetId);
    const memberSnap = await fs.getDoc(memberRef);
    if (!memberSnap.exists()) throw new ApiError('Staff member not found.', 404);
    const member = memberSnap.data();
    const meta = await getTenantMeta(tenantId);

    if (
      (member.role === 'OWNER' || targetId === meta.ownerUid || body.role === 'OWNER') &&
      user.role !== 'OWNER' &&
      user.role !== 'SUPER_ADMIN'
    ) {
      throw new ApiError('Only the workspace Owner can modify Owner access or assign the Owner role.', 403);
    }

    if (targetId === meta.ownerUid && body.isActive === false) {
      throw new ApiError('Cannot deactivate the primary restaurant owner.', 400);
    }

    const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
    if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;
    if (typeof body.todayAttendance === 'string') {
      const normalized = body.todayAttendance === 'ABSENT' ? 'OFF_DUTY' : body.todayAttendance;
      if (['PRESENT', 'OFF_DUTY', 'LATE'].includes(normalized)) {
        patch.todayAttendance = normalized;
      }
    }
    if (typeof body.role === 'string' && ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_STAFF'].includes(body.role)) {
      patch.role = body.role;
    }
    if (typeof body.shift === 'string') patch.shift = body.shift.slice(0, 80);
    await fs.updateDoc(memberRef, patch);

    if (typeof body.isActive === 'boolean') {
      const emailLower = normalizeEmailLower(String(member.email || ''));
      const nextMembers = body.isActive
        ? Array.from(new Set([...meta.memberUids, targetId])).slice(0, 50)
        : meta.memberUids.filter((u) => u === meta.ownerUid || u !== targetId);
      const nextInvited = body.isActive
        ? meta.invitedEmails
        : meta.invitedEmails.filter((e) => e !== emailLower);
      await syncAccessArraysAcrossTenant(tenantId, nextMembers, nextInvited);

      if (member.inviteId) {
        try {
          await fs.updateDoc(fs.doc(fs.db, 'staffInvites', String(member.inviteId)), {
            status: body.isActive ? 'CLAIMED' : 'REVOKED',
            updatedAt: fs.serverTimestamp(),
          });
        } catch {
          // Ignore optional invite status sync failure
        }
      }
    }
    return { ok: true } as T;
  }

  // Expenses & Settings
  if (path === '/pos/expenses' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can record operating expenses.');
    const meta = await getTenantMeta(tenantId);
    const id = `exp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const allowedCats = ['UTILITIES', 'RENT', 'SALARIES', 'INGREDIENTS', 'MAINTENANCE', 'OTHER'];
    const category = allowedCats.includes(String(body.category)) ? String(body.category) : 'OTHER';
    await fs.setDoc(fs.doc(fs.db, 'tenants', tenantId, 'expenses', id), {
      id,
      tenantId,
      ownerUid: meta.ownerUid,
      memberUids: meta.memberUids,
      invitedEmails: meta.invitedEmails,
      category,
      title: String(body.title).trim().slice(0, 160),
      amountMinor: Math.max(0, Math.round(Number(body.amountMinor) || 0)),
      notes: String(body.notes || '').slice(0, 400),
      recordedBy: user.name.slice(0, 120),
      incurredAt: fs.serverTimestamp(),
    });
    return { ok: true, id } as T;
  }

  if (path === '/pos/settings' && method === 'PATCH' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only Owners or Managers can update store settings.');
    const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 160);
    if (typeof body.phone === 'string') patch.phone = body.phone.trim().slice(0, 40);
    if (typeof body.address === 'string' && body.address.trim()) patch.address = body.address.trim().slice(0, 240);
    if (typeof body.vatRateBps === 'number' && Number.isFinite(body.vatRateBps)) {
      patch.vatRateBps = Math.max(0, Math.min(3000, Math.round(body.vatRateBps)));
    }
    if (typeof body.serviceChargeBps === 'number' && Number.isFinite(body.serviceChargeBps)) {
      patch.serviceChargeBps = Math.max(0, Math.min(2500, Math.round(body.serviceChargeBps)));
    }
    if (typeof body.businessHours === 'string') patch.businessHours = body.businessHours.trim().slice(0, 160);
    if (typeof body.receiptFooter === 'string') patch.receiptFooter = body.receiptFooter.trim().slice(0, 300);
    await fs.updateDoc(fs.doc(fs.db, 'tenants', tenantId), patch);
    return { ok: true } as T;
  }

  if (path === '/pos/subscription/renewal-request' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only restaurant Owners or Managers can request subscription renewal.');
    const meta = await getTenantMeta(tenantId);
    const tenantSnap = await fs.getDoc(fs.doc(fs.db, 'tenants', tenantId));
    const tenantData = tenantSnap.exists() ? tenantSnap.data() : {};
    const requestedPlanId = (['starter', 'growth', 'professional', 'enterprise'].includes(String(body.planId))
      ? String(body.planId)
      : String(tenantData.planId || 'growth')) as SubscriptionPlanId;
    const requestedCycle = (body.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY') as 'MONTHLY' | 'YEARLY';
    const paymentReference = typeof body.paymentReference === 'string' ? body.paymentReference.trim().slice(0, 120) : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 160) : '';

    const cfgSnap = await fs.getDoc(fs.doc(fs.db, 'platformConfig', 'default'));
    const annualDiscountPct = cfgSnap.exists() ? Math.max(0, Math.min(50, Number(cfgSnap.data().annualDiscountPercent ?? 0))) : 0;
    const monthlyPrices: Record<SubscriptionPlanId, number> = {
      starter: 49900,
      growth: 99900,
      professional: 199900,
      enterprise: 0,
    };
    const baseMonthly = monthlyPrices[requestedPlanId];
    const amountMinor =
      requestedCycle === 'YEARLY'
        ? Math.round(baseMonthly * 12 * ((100 - annualDiscountPct) / 100))
        : baseMonthly;

    const now = new Date();
    const due = new Date(now.getTime() + 7 * 86400000);
    const batch = fs.writeBatch(fs.db);
    let invoiceNumber: string | null = null;
    let invoiceId: string | null = null;

    if (meta.ownerUid === user.id || isStrictBootstrappedOwnerEmail(user.email, true)) {
      invoiceId = `inv_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      invoiceNumber = `INV-${Date.now().toString().slice(-6)}`;
      batch.set(fs.doc(fs.db, 'billingInvoices', invoiceId), {
        id: invoiceId,
        invoiceNumber,
        tenantId,
        ownerUid: meta.ownerUid,
        tenantName: String(tenantData.name || tenantId).slice(0, 160),
        planId: requestedPlanId,
        billingCycle: requestedCycle,
        amountMinor,
        status: 'PENDING',
        issuedAt: fs.serverTimestamp(),
        dueDate: due.toISOString(),
      });
    }

    const ticketId = `tkt_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const subjectParts = [
      `Renewal Request: ${requestedPlanId.toUpperCase()} (${requestedCycle})`,
      invoiceNumber ? `Invoice ${invoiceNumber}` : null,
      paymentReference ? `Ref: ${paymentReference}` : null,
      notes ? notes : null,
    ].filter(Boolean);

    batch.set(fs.doc(fs.db, 'supportTickets', ticketId), {
      id: ticketId,
      tenantId,
      ownerUid: user.id,
      tenantName: String(tenantData.name || tenantId).slice(0, 160),
      subject: subjectParts.join(' · ').slice(0, 200),
      priority: 'HIGH',
      status: 'OPEN',
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp(),
    });

    const audId = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    batch.set(fs.doc(fs.db, 'tenants', tenantId, 'auditLogs', audId), {
      id: audId,
      tenantId,
      ownerUid: meta.ownerUid,
      actorId: user.id,
      actorName: user.name.slice(0, 120),
      actorRole: user.role,
      action: 'SUBSCRIPTION_RENEWAL_REQUESTED',
      entityType: 'SUBSCRIPTION',
      entityId: invoiceId || ticketId,
      details: `Requested ${requestedPlanId} (${requestedCycle}) renewal${invoiceNumber ? ` · ${invoiceNumber}` : ''}${paymentReference ? ` · Ref: ${paymentReference}` : ''}`.slice(0, 500),
      createdAt: fs.serverTimestamp(),
    });

    await batch.commit();

    return {
      ok: true,
      ticketId,
      invoiceId,
      invoiceNumber,
      amountMinor,
      planId: requestedPlanId,
      billingCycle: requestedCycle,
      status: 'PENDING',
    } as T;
  }

  if (path === '/pos/restore-catalog' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only authorized restaurant Owners or Managers can restore catalog backups.');
    const meta = await getTenantMeta(tenantId);
    const categories = Array.isArray(body.categories) ? (body.categories as Array<Record<string, unknown>>).slice(0, 60) : [];
    const ingredients = Array.isArray(body.ingredients) ? (body.ingredients as Array<Record<string, unknown>>).slice(0, 120) : [];
    const products = Array.isArray(body.products) ? (body.products as Array<Record<string, unknown>>).slice(0, 150) : [];
    const tables = Array.isArray(body.tables) ? (body.tables as Array<Record<string, unknown>>).slice(0, 60) : [];

    const batch = fs.writeBatch(fs.db);
    let restoredCategories = 0;
    let restoredIngredients = 0;
    let restoredProducts = 0;
    let restoredTables = 0;

    for (const c of categories) {
      const name = String(c.name || '').trim().slice(0, 100);
      if (!name) continue;
      const rawId = typeof c.id === 'string' ? c.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) : '';
      const id = rawId || `cat_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const ref = fs.doc(fs.db, 'tenants', tenantId, 'categories', id);
      const snap = await fs.getDoc(ref);
      if (snap.exists()) {
        batch.update(ref, {
          name,
          sortOrder: Math.max(0, Math.round(Number(c.sortOrder) || 0)),
          isActive: c.isActive !== false,
          updatedAt: fs.serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          id,
          tenantId,
          ownerUid: meta.ownerUid,
          memberUids: meta.memberUids,
          invitedEmails: meta.invitedEmails,
          name,
          sortOrder: Math.max(0, Math.round(Number(c.sortOrder) || 0)),
          isActive: c.isActive !== false,
          updatedAt: fs.serverTimestamp(),
        });
      }
      restoredCategories++;
    }

    for (const ing of ingredients) {
      const name = String(ing.name || '').trim().slice(0, 120);
      const unit = String(ing.unit || 'pcs').trim().slice(0, 24);
      if (!name || !unit) continue;
      const rawId = typeof ing.id === 'string' ? ing.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) : '';
      const id = rawId || `ing_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const ref = fs.doc(fs.db, 'tenants', tenantId, 'ingredients', id);
      const snap = await fs.getDoc(ref);
      const payloadIng = {
        name,
        unit,
        currentStock: Math.max(0, Number(ing.currentStock) || 0),
        minStockLevel: Math.max(0, Number(ing.minStockLevel) || 0),
        costPerUnitMinor: Math.max(0, Math.round(Number(ing.costPerUnitMinor) || 0)),
        updatedAt: fs.serverTimestamp(),
      };
      if (snap.exists()) {
        batch.update(ref, payloadIng);
      } else {
        batch.set(ref, {
          id,
          tenantId,
          ownerUid: meta.ownerUid,
          memberUids: meta.memberUids,
          invitedEmails: meta.invitedEmails,
          ...payloadIng,
        });
      }
      restoredIngredients++;
    }

    for (const prod of products) {
      const name = String(prod.name || '').trim().slice(0, 140);
      const categoryId = String(prod.categoryId || '').trim().slice(0, 128);
      if (!name || !categoryId) continue;
      const rawId = typeof prod.id === 'string' ? prod.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) : '';
      const id = rawId || `prd_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const ref = fs.doc(fs.db, 'tenants', tenantId, 'products', id);
      const snap = await fs.getDoc(ref);
      const recipe = Array.isArray(prod.recipe)
        ? (prod.recipe as Array<{ ingredientId: string; unit?: string; quantity: number }>)
            .filter((r) => r.ingredientId && Number(r.quantity) > 0)
            .slice(0, 30)
            .map((r) => ({
              ingredientId: String(r.ingredientId).slice(0, 128),
              quantity: roundIngredientQuantity(Number(r.quantity)),
              ...(typeof r.unit === 'string' && r.unit.trim() ? { unit: r.unit.trim().slice(0, 24) } : {}),
            }))
        : [];
      const payloadProd = {
        categoryId,
        name,
        description: String(prod.description || '').slice(0, 400),
        sku: String(prod.sku || `SKU-${Date.now().toString().slice(-4)}`).slice(0, 64),
        regularPriceMinor: Math.max(0, Math.round(Number(prod.regularPriceMinor) || 0)),
        sellingPriceMinor: Math.max(0, Math.round(Number(prod.sellingPriceMinor) || 0)),
        costPriceMinor: Math.max(0, Math.round(Number(prod.costPriceMinor) || 0)),
        variations: Array.isArray(prod.variations) ? prod.variations.slice(0, 30) : [],
        addons: Array.isArray(prod.addons) ? prod.addons.slice(0, 30) : [],
        recipe,
        isAvailable: prod.isAvailable !== false,
        isArchived: Boolean(prod.isArchived),
        updatedAt: fs.serverTimestamp(),
      };
      if (snap.exists()) {
        batch.update(ref, payloadProd);
      } else {
        batch.set(ref, {
          id,
          tenantId,
          ownerUid: meta.ownerUid,
          memberUids: meta.memberUids,
          invitedEmails: meta.invitedEmails,
          ...payloadProd,
        });
      }
      restoredProducts++;
    }

    for (const tbl of tables) {
      const tableNumber = String(tbl.tableNumber || '').trim().slice(0, 32);
      if (!tableNumber) continue;
      const rawId = typeof tbl.id === 'string' ? tbl.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) : '';
      const id = rawId || `tbl_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const ref = fs.doc(fs.db, 'tenants', tenantId, 'tables', id);
      const snap = await fs.getDoc(ref);
      if (!snap.exists()) {
        batch.set(ref, {
          id,
          tenantId,
          ownerUid: meta.ownerUid,
          memberUids: meta.memberUids,
          invitedEmails: meta.invitedEmails,
          tableNumber,
          section: String(tbl.section || 'Main Dining').slice(0, 80),
          capacity: Math.max(1, Math.min(40, Math.round(Number(tbl.capacity) || 4))),
          status: 'AVAILABLE',
          guestCount: 0,
          activeOrderId: null,
          reservationName: null,
          reservationTime: null,
          updatedAt: fs.serverTimestamp(),
        });
        restoredTables++;
      }
    }

    if (restoredCategories + restoredIngredients + restoredProducts + restoredTables === 0) {
      throw new ApiError('No valid categories, ingredients, products, or tables found in the backup file.', 400);
    }

    const audId = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    batch.set(fs.doc(fs.db, 'tenants', tenantId, 'auditLogs', audId), {
      id: audId,
      tenantId,
      ownerUid: meta.ownerUid,
      actorId: user.id,
      actorName: user.name.slice(0, 120),
      actorRole: user.role,
      action: 'CATALOG_RESTORE',
      entityType: 'TENANT',
      entityId: tenantId,
      details: `Restored ${restoredCategories} categories, ${restoredIngredients} ingredients, ${restoredProducts} menu items, ${restoredTables} tables from verified backup.`.slice(0, 500),
      createdAt: fs.serverTimestamp(),
    });

    await batch.commit();
    return {
      ok: true,
      restoredCategories,
      restoredIngredients,
      restoredProducts,
      restoredTables,
    } as T;
  }

  if (path === '/pos/starter-menu' && method === 'POST' && tenantId) {
    requireRole(user, ['OWNER', 'MANAGER'], 'Only restaurant Owners or Managers can load the starter menu.');
    const existingProducts = await fs.getDocs(fs.query(fs.collection(fs.db, 'tenants', tenantId, 'products'), fs.limit(1)));
    if (!existingProducts.empty) {
      return {
        ok: true,
        alreadyPopulated: true,
        categoriesCreated: 0,
        ingredientsCreated: 0,
        productsCreated: 0,
      } as T;
    }

    const meta = await getTenantMeta(tenantId);
    const existingCatsSnap = await fs.getDocs(fs.collection(fs.db, 'tenants', tenantId, 'categories'));
    const categoryByLowerName = new Map<string, string>();
    for (const d of existingCatsSnap.docs) {
      const catName = String(d.data().name || '').trim().toLowerCase();
      if (catName) categoryByLowerName.set(catName, d.id);
    }

    const batch = fs.writeBatch(fs.db);
    let categoriesCreated = 0;

    const ensureCategory = (name: string, sortOrder: number): string => {
      const existingId = categoryByLowerName.get(name.toLowerCase());
      if (existingId) return existingId;
      const catId = `cat_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      batch.set(fs.doc(fs.db, 'tenants', tenantId, 'categories', catId), {
        id: catId,
        tenantId,
        ownerUid: meta.ownerUid,
        memberUids: meta.memberUids,
        invitedEmails: meta.invitedEmails,
        name,
        sortOrder,
        isActive: true,
        updatedAt: fs.serverTimestamp(),
      });
      categoryByLowerName.set(name.toLowerCase(), catId);
      categoriesCreated++;
      return catId;
    };

    const burgersCatId = ensureCategory('Burgers', 5);
    const biryaniCatId = ensureCategory('Biryani', 6);
    const pizzaCatId = ensureCategory('Pizza', 7);
    const beveragesCatId = ensureCategory('Beverages', 3);

    const starterIngredients = [
      { key: 'chicken', name: 'Chicken Breast Fillet', unit: 'kg', currentStock: 15, minStockLevel: 4, costPerUnitMinor: 48000 },
      { key: 'buns', name: 'Brioche Burger Buns', unit: 'pcs', currentStock: 60, minStockLevel: 15, costPerUnitMinor: 2500 },
      { key: 'rice', name: 'Chinigura Basmati Rice', unit: 'kg', currentStock: 25, minStockLevel: 5, costPerUnitMinor: 16500 },
      { key: 'beef', name: 'Aged Beef Cubes', unit: 'kg', currentStock: 12, minStockLevel: 3, costPerUnitMinor: 82000 },
      { key: 'cheese', name: 'Mozzarella Cheese', unit: 'kg', currentStock: 8, minStockLevel: 2, costPerUnitMinor: 95000 },
      { key: 'coffee', name: 'Roasted Coffee Beans', unit: 'kg', currentStock: 4, minStockLevel: 1, costPerUnitMinor: 140000 },
    ] as const;

    const ingIds: Record<string, string> = {};
    for (const ing of starterIngredients) {
      const ingId = `ing_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      ingIds[ing.key] = ingId;
      batch.set(fs.doc(fs.db, 'tenants', tenantId, 'ingredients', ingId), {
        id: ingId,
        tenantId,
        ownerUid: meta.ownerUid,
        memberUids: meta.memberUids,
        invitedEmails: meta.invitedEmails,
        name: ing.name,
        unit: ing.unit,
        currentStock: ing.currentStock,
        minStockLevel: ing.minStockLevel,
        costPerUnitMinor: ing.costPerUnitMinor,
        updatedAt: fs.serverTimestamp(),
      });
    }

    const starterProducts = [
      {
        categoryId: burgersCatId,
        name: 'Signature Chicken Burger',
        description: 'Crispy spiced chicken fillet in brioche bun with house garlic sauce.',
        sku: 'SKU-STR-01',
        regularPriceMinor: 34000,
        sellingPriceMinor: 32000,
        costPriceMinor: 11140,
        recipe: [
          { ingredientId: ingIds.chicken, unit: 'kg', quantity: 0.18 },
          { ingredientId: ingIds.buns, unit: 'pcs', quantity: 1 },
        ],
      },
      {
        categoryId: biryaniCatId,
        name: 'Old Dhaka Kacchi Biryani',
        description: 'Traditional slow-cooked aromatic chinigura rice layered with tender beef.',
        sku: 'SKU-STR-02',
        regularPriceMinor: 52000,
        sellingPriceMinor: 48000,
        costPriceMinor: 22165,
        recipe: [
          { ingredientId: ingIds.rice, unit: 'kg', quantity: 0.25 },
          { ingredientId: ingIds.beef, unit: 'kg', quantity: 0.22 },
        ],
      },
      {
        categoryId: biryaniCatId,
        name: 'Chicken Dum Biryani',
        description: 'Fragrant spiced chicken dum biryani served with saffron rice.',
        sku: 'SKU-STR-03',
        regularPriceMinor: 38000,
        sellingPriceMinor: 36000,
        costPriceMinor: 13230,
        recipe: [
          { ingredientId: ingIds.rice, unit: 'kg', quantity: 0.22 },
          { ingredientId: ingIds.chicken, unit: 'kg', quantity: 0.2 },
        ],
      },
      {
        categoryId: pizzaCatId,
        name: 'BBQ Chicken Pizza',
        description: 'Wood-fired crust topped with smoky BBQ chicken and melted mozzarella.',
        sku: 'SKU-STR-04',
        regularPriceMinor: 82000,
        sellingPriceMinor: 79000,
        costPriceMinor: 20500,
        recipe: [
          { ingredientId: ingIds.chicken, unit: 'kg', quantity: 0.15 },
          { ingredientId: ingIds.cheese, unit: 'kg', quantity: 0.14 },
        ],
      },
      {
        categoryId: beveragesCatId,
        name: 'Caramel Velvet Latte',
        description: 'Freshly brewed espresso blended with steamed milk and salted caramel.',
        sku: 'SKU-STR-05',
        regularPriceMinor: 26000,
        sellingPriceMinor: 24000,
        costPriceMinor: 3500,
        recipe: [{ ingredientId: ingIds.coffee, unit: 'kg', quantity: 0.025 }],
      },
    ];

    for (const prod of starterProducts) {
      const prodId = `prd_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      batch.set(fs.doc(fs.db, 'tenants', tenantId, 'products', prodId), {
        id: prodId,
        tenantId,
        ownerUid: meta.ownerUid,
        memberUids: meta.memberUids,
        invitedEmails: meta.invitedEmails,
        categoryId: prod.categoryId,
        name: prod.name,
        description: prod.description,
        sku: prod.sku,
        regularPriceMinor: prod.regularPriceMinor,
        sellingPriceMinor: prod.sellingPriceMinor,
        costPriceMinor: prod.costPriceMinor,
        variations: [],
        addons: [],
        recipe: prod.recipe,
        isAvailable: true,
        isArchived: false,
        updatedAt: fs.serverTimestamp(),
      });
    }

    const audId = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    batch.set(fs.doc(fs.db, 'tenants', tenantId, 'auditLogs', audId), {
      id: audId,
      tenantId,
      ownerUid: meta.ownerUid,
      actorId: user.id,
      actorName: user.name.slice(0, 120),
      actorRole: user.role,
      action: 'STARTER_MENU_INITIALIZED',
      entityType: 'TENANT',
      entityId: tenantId,
      details: `Loaded ${categoriesCreated} categories, ${starterIngredients.length} ingredients, ${starterProducts.length} starter Bangladeshi menu items.`.slice(0, 500),
      createdAt: fs.serverTimestamp(),
    });

    await batch.commit();
    return {
      ok: true,
      alreadyPopulated: false,
      categoriesCreated,
      ingredientsCreated: starterIngredients.length,
      productsCreated: starterProducts.length,
    } as T;
  }

  // SUPER ADMIN PRODUCTION ROUTES (Strictly gated to hello.bugichugistudio@gmail.com)
  if (path.startsWith('/admin/')) {
    if (user.role !== 'SUPER_ADMIN' || !isStrictBootstrappedOwnerEmail(user.email, true)) {
      throw new ApiError('Central Super Admin access is strictly restricted to the verified platform owner.', 403);
    }

    if (path === '/admin/overview' && method === 'GET') {
      const ADMIN_OVERVIEW_LIMIT = 250;
      const [tSnap, invSnap, prodSnap, tktSnap, logSnap, usrSnap, cfgSnap, inqSnap] = await Promise.all([
        fs.getDocs(fs.query(fs.collection(fs.db, 'tenants'), fs.limit(ADMIN_OVERVIEW_LIMIT))),
        fs.getDocs(fs.query(fs.collection(fs.db, 'billingInvoices'), fs.limit(ADMIN_OVERVIEW_LIMIT))),
        fs.getDocs(fs.collection(fs.db, 'saasProducts')),
        fs.getDocs(fs.query(fs.collection(fs.db, 'supportTickets'), fs.limit(ADMIN_OVERVIEW_LIMIT))),
        fs.getDocs(fs.query(fs.collection(fs.db, 'globalAuditLogs'), fs.orderBy('createdAt', 'desc'), fs.limit(60))),
        fs.getDocs(fs.query(fs.collection(fs.db, 'users'), fs.limit(ADMIN_OVERVIEW_LIMIT))),
        fs.getDoc(fs.doc(fs.db, 'platformConfig', 'default')),
        fs.getDocs(fs.query(fs.collection(fs.db, 'contactInquiries'), fs.orderBy('createdAt', 'desc'), fs.limit(30))),
      ]);

      const tenants = tSnap.docs.map((d) => hydrateTenantDoc(d.data())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const invoices: BillingInvoice[] = invSnap.docs
        .map((d) => {
          const i = d.data();
          return {
            id: String(i.id),
            invoiceNumber: String(i.invoiceNumber),
            tenantId: String(i.tenantId),
            tenantName: String(i.tenantName),
            planId: String(i.planId) as SubscriptionPlanId,
            billingCycle: String(i.billingCycle) as 'MONTHLY' | 'YEARLY',
            amountMinor: Number(i.amountMinor || 0),
            status: (String(i.status) === 'DUE' ? 'OVERDUE' : String(i.status)) as BillingInvoice['status'],
            issuedAt: tsToIso(i.issuedAt),
            dueDate: String(i.dueDate),
          };
        })
        .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));

      const products = prodSnap.empty
        ? DEFAULT_SAAS_PRODUCTS
        : (prodSnap.docs.map((d) => d.data() as SaaSProduct).sort((a, b) => a.indexNumber.localeCompare(b.indexNumber)));

      const tickets: SupportTicket[] = tktSnap.docs
        .map((d) => {
          const t = d.data();
          return {
            id: String(t.id),
            tenantId: String(t.tenantId),
            tenantName: String(t.tenantName),
            subject: String(t.subject),
            priority: String(t.priority) as SupportTicket['priority'],
            status: String(t.status) as SupportTicket['status'],
            createdAt: tsToIso(t.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const auditLogs: AuditLogEntry[] = logSnap.docs.map((d) => {
        const a = d.data();
        return {
          id: String(a.id),
          tenantId: a.tenantId ? String(a.tenantId) : null,
          actorId: String(a.actorId),
          actorName: String(a.actorName),
          actorRole: String(a.actorRole) as UserRole,
          action: String(a.action),
          entityType: String(a.entityType),
          entityId: String(a.entityId),
          details: String(a.details),
          createdAt: tsToIso(a.createdAt),
        };
      });

      const users: UserAccount[] = usrSnap.docs.map((d) => {
        const u = d.data();
        return {
          id: String(u.uid),
          email: '',
          name: String(u.displayName),
          phone: '',
          role: String(u.role) as UserRole,
          tenantId: u.tenantId ? String(u.tenantId) : null,
          isActive: Boolean(u.isActive),
          createdAt: tsToIso(u.createdAt),
        };
      });

      const settings = cfgSnap.exists()
        ? ({
            annualDiscountPercent: Number(cfgSnap.data().annualDiscountPercent ?? 0),
            annualDiscountLabel: String(cfgSnap.data().annualDiscountLabel || DEFAULT_PLATFORM_SETTINGS.annualDiscountLabel),
            defaultTrialDays: Number(cfgSnap.data().defaultTrialDays ?? 14),
            maintenanceMode: Boolean(cfgSnap.data().maintenanceMode),
            supportEmail: String(cfgSnap.data().supportEmail || DEFAULT_PLATFORM_SETTINGS.supportEmail),
          } as PlatformSettings)
        : DEFAULT_PLATFORM_SETTINGS;

      const inquiries = inqSnap.docs.map((d) => {
        const q = d.data();
        return {
          id: String(q.id),
          name: String(q.name),
          email: String(q.email),
          company: String(q.company || ''),
          topic: String(q.topic || ''),
          message: String(q.message),
          created_at: tsToIso(q.createdAt),
        };
      });

      return { tenants, invoices, products, tickets, auditLogs, users, settings, inquiries } as T;
    }

    if (path === '/admin/clients' && method === 'POST') {
      const now = new Date();
      const trialEnd = new Date(now.getTime() + 14 * 86400000);
      const id = `tenant_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      const planId = (['starter', 'growth', 'professional', 'enterprise'].includes(String(body.planId)) ? String(body.planId) : 'starter') as SubscriptionPlanId;
      const status = (['TRIAL', 'ACTIVE', 'SUSPENDED', 'EXPIRED'].includes(String(body.subscriptionStatus)) ? String(body.subscriptionStatus) : 'TRIAL') as SubscriptionStatus;
      const cycle = body.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
      const batch = fs.writeBatch(fs.db);
      batch.set(fs.doc(fs.db, 'tenants', id), {
        id,
        name: String(body.name).trim().slice(0, 160),
        ownerUid: user.id,
        ownerName: String(body.ownerName).trim().slice(0, 120),
        email: String(body.email).trim().toLowerCase().slice(0, 160),
        phone: String(body.phone || '+880 1700-000000').slice(0, 40),
        industryId: String(body.industryId || 'restaurant-pos').slice(0, 64),
        address: String(body.address || 'Dhaka, Bangladesh').slice(0, 240),
        currency: 'BDT',
        planId,
        billingCycle: cycle,
        subscriptionStatus: status,
        trialStartDate: now.toISOString(),
        trialEndDate: trialEnd.toISOString(),
        renewalDate: trialEnd.toISOString(),
        vatRateBps: 500,
        serviceChargeBps: 500,
        memberUids: [user.id],
        createdAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp(),
      });
      const invId = `inv_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      const planPrices: Record<SubscriptionPlanId, number> = { starter: 49900, growth: 99900, professional: 199900, enterprise: 0 };
      batch.set(fs.doc(fs.db, 'billingInvoices', invId), {
        id: invId,
        invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
        tenantId: id,
        ownerUid: user.id,
        tenantName: String(body.name).trim().slice(0, 160),
        planId,
        billingCycle: cycle,
        amountMinor: status === 'TRIAL' ? 0 : planPrices[planId],
        status: status === 'TRIAL' ? 'TRIAL' : 'PAID',
        issuedAt: fs.serverTimestamp(),
        dueDate: trialEnd.toISOString(),
      });
      await batch.commit();
      return { ok: true, tenantId: id } as T;
    }

    const adminClientMatch = path.match(/^\/admin\/clients\/([^/]+)$/);
    if (adminClientMatch && method === 'PATCH') {
      const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
      if (typeof body.subscriptionStatus === 'string') patch.subscriptionStatus = body.subscriptionStatus;
      if (typeof body.planId === 'string') patch.planId = body.planId;
      if (typeof body.industryId === 'string') patch.industryId = body.industryId;
      if (typeof body.billingCycle === 'string') patch.billingCycle = body.billingCycle;
      await fs.updateDoc(fs.doc(fs.db, 'tenants', adminClientMatch[1]), patch);
      return { ok: true } as T;
    }

    const adminProdMatch = path.match(/^\/admin\/products\/([^/]+)$/);
    if (adminProdMatch && method === 'PATCH') {
      const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
      if (typeof body.isEnabled === 'boolean') patch.isEnabled = body.isEnabled;
      if (typeof body.status === 'string') patch.status = body.status;
      await fs.updateDoc(fs.doc(fs.db, 'saasProducts', adminProdMatch[1]), patch);
      return { ok: true } as T;
    }

    if (path === '/admin/settings' && method === 'PATCH') {
      const cfgRef = fs.doc(fs.db, 'platformConfig', 'default');
      const cfgSnap = await fs.getDoc(cfgRef);
      const patch: Record<string, unknown> = { updatedAt: fs.serverTimestamp() };
      if (typeof body.annualDiscountPercent === 'number') patch.annualDiscountPercent = Math.max(0, Math.min(50, Math.round(body.annualDiscountPercent)));
      if (typeof body.defaultTrialDays === 'number') patch.defaultTrialDays = Math.max(1, Math.min(60, Math.round(body.defaultTrialDays)));
      if (typeof body.annualDiscountLabel === 'string') patch.annualDiscountLabel = body.annualDiscountLabel.slice(0, 160);
      if (cfgSnap.exists()) {
        await fs.updateDoc(cfgRef, patch);
      } else {
        await fs.setDoc(cfgRef, { ...DEFAULT_PLATFORM_SETTINGS, ...patch });
      }
      return { ok: true } as T;
    }

    const adminTicketMatch = path.match(/^\/admin\/tickets\/([^/]+)$/);
    if (adminTicketMatch && method === 'PATCH') {
      await fs.updateDoc(fs.doc(fs.db, 'supportTickets', adminTicketMatch[1]), {
        status: String(body.status),
        updatedAt: fs.serverTimestamp(),
      });
      return { ok: true } as T;
    }

    const adminInvoiceMatch = path.match(/^\/admin\/invoices\/([^/]+)$/);
    if (adminInvoiceMatch && method === 'PATCH') {
      const invRef = fs.doc(fs.db, 'billingInvoices', adminInvoiceMatch[1]);
      const invSnap = await fs.getDoc(invRef);
      if (!invSnap.exists()) {
        throw new ApiError('Billing invoice not found.', 404);
      }
      const inv = invSnap.data();
      const nextStatus = String(body.status || 'PAID') as 'PAID' | 'PENDING' | 'DUE' | 'TRIAL';
      if (!['PAID', 'PENDING', 'DUE', 'TRIAL'].includes(nextStatus)) {
        throw new ApiError('Invalid invoice status.', 400);
      }
      const batch = fs.writeBatch(fs.db);
      batch.update(invRef, { status: nextStatus });

      if (nextStatus === 'PAID' && body.activateTenant !== false && typeof inv.tenantId === 'string') {
        const tenantRef = fs.doc(fs.db, 'tenants', inv.tenantId);
        const tenantSnap = await fs.getDoc(tenantRef);
        if (tenantSnap.exists()) {
          const days = String(inv.billingCycle) === 'YEARLY' ? 365 : 30;
          const nextRenewal = new Date(Date.now() + days * 86400000).toISOString();
          batch.update(tenantRef, {
            subscriptionStatus: 'ACTIVE',
            planId: String(inv.planId || tenantSnap.data().planId || 'growth'),
            billingCycle: String(inv.billingCycle || 'MONTHLY'),
            renewalDate: nextRenewal,
            updatedAt: fs.serverTimestamp(),
          });
        }
      }

      await batch.commit();
      return { ok: true } as T;
    }
  }

    throw new ApiError(`Unsupported cloud operation: ${method} ${path}`, 404);
  } catch (err) {
    rethrowFirestoreError(err, opType, path);
  }
}
