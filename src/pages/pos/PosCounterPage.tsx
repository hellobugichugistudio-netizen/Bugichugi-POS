import { useMemo, useState, useEffect } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Receipt,
  CheckCircle2,
  RotateCcw,
  SlidersHorizontal,
  X,
  PauseCircle,
  Play,
  UserPlus,
  Printer,
  Edit3,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePos } from '../../context/PosContext';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/api';
import { bdtToMinor, calculateOrderTotals, formatBDT } from '../../utils/money';
import { ReceiptModal } from '../../components/ui/ReceiptModal';
import { listUniversalCashAccounts, listUniversalRefunds, type UniversalCashAccount, type UniversalRefundRecord } from '../../services/universalBusiness';
import type { MenuProduct, OrderStatus, OrderType, PaymentMethod, PosOrder } from '../../types/domain';

interface CartLine {
  lineId: string;
  product: MenuProduct;
  quantity: number;
  variationName: string;
  unitPriceMinor: number;
  addonNames: string[];
  addonTotalMinor: number;
  itemDiscountMinor: number;
  notes: string;
}

interface ParkedCart {
  id: string;
  label: string;
  orderType: OrderType;
  tableId: string;
  guestCount: number;
  customerId: string;
  billDiscountInput: string;
  orderNotes: string;
  priority: 'NORMAL' | 'HIGH';
  parkedAt: string;
  lines: Array<{
    productId: string;
    quantity: number;
    variationName: string;
    unitPriceMinor: number;
    addonNames: string[];
    addonTotalMinor: number;
    itemDiscountMinor: number;
    notes: string;
  }>;
}

export function PosCounterPage() {
  const { user } = useAuth();
  const {
    tenant,
    categories,
    products,
    tables,
    customers,
    orders,
    activeTableForPos,
    setActiveTableForPos,
    createOrder,
    settleOrder,
    refreshData,
  } = usePos();

  const [viewTab, setViewTab] = useState<'TERMINAL' | 'HISTORY'>('TERMINAL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Order config
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [selectedTableId, setSelectedTableId] = useState<string>(activeTableForPos || '');
  const [guestCount, setGuestCount] = useState<number>(2);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [billDiscountInput, setBillDiscountInput] = useState<string>('0');
  const [orderNotes, setOrderNotes] = useState<string>('');
  const [priority, setPriority] = useState<'NORMAL' | 'HIGH'>('NORMAL');

  // Cart & Modifiers
  const [cart, setCart] = useState<CartLine[]>([]);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [modifierProduct, setModifierProduct] = useState<MenuProduct | null>(null);
  const [modVarName, setModVarName] = useState<string>('');
  const [modAddons, setModAddons] = useState<string[]>([]);
  const [modItemDiscount, setModItemDiscount] = useState<string>('0');
  const [modNotes, setModNotes] = useState<string>('');

  // Parked carts (browser-local per workspace)
  const parkedStorageKey = `bugichugi_parked_carts_${tenant?.id || 'default'}`;
  const [parkedCarts, setParkedCarts] = useState<ParkedCart[]>(() => {
    try {
      const raw = localStorage.getItem(`bugichugi_parked_carts_${tenant?.id || 'default'}`);
      return raw ? (JSON.parse(raw) as ParkedCart[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(parkedStorageKey);
      setParkedCarts(raw ? (JSON.parse(raw) as ParkedCart[]) : []);
    } catch {
      setParkedCarts([]);
    }
  }, [parkedStorageKey]);

  const persistParkedCarts = (next: ParkedCart[]) => {
    setParkedCarts(next);
    try {
      localStorage.setItem(parkedStorageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  // Payments (Split Payment support)
  const [payments, setPayments] = useState<Array<{ method: PaymentMethod; amountBdt: string; reference: string; accountId: string }>>([
    { method: 'CASH', amountBdt: '', reference: '', accountId: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<PosOrder | null>(null);
  const [receiptMode, setReceiptMode] = useState<'RECEIPT' | 'KOT'>('RECEIPT');

  // Quick Guest modal
  const [quickGuestOpen, setQuickGuestOpen] = useState(false);
  const [quickGuestForm, setQuickGuestForm] = useState({ name: '', phone: '', segment: 'NEW' as 'NEW' | 'REGULAR' | 'VIP' });
  const [quickGuestSubmitting, setQuickGuestSubmitting] = useState(false);

  // Refund / Void modal
  const [refundTarget, setRefundTarget] = useState<PosOrder | null>(null);
  const [refundAction, setRefundAction] = useState<'REFUNDED' | 'VOIDED'>('REFUNDED');
  const [reverseStock, setReverseStock] = useState<boolean>(true);
  const [refundReason, setRefundReason] = useState<string>('');
  const [refundAmountBdt, setRefundAmountBdt] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('CASH');
  const [refundAccountId, setRefundAccountId] = useState('');
  const [refundIdempotencyKey, setRefundIdempotencyKey] = useState('');
  const [refundReturnQuantities, setRefundReturnQuantities] = useState<Record<string, string>>({});
  const [refundRecords, setRefundRecords] = useState<UniversalRefundRecord[]>([]);
  const [refundRecordsLoading, setRefundRecordsLoading] = useState(false);
  const [refundRecordsError, setRefundRecordsError] = useState('');
  const [refundHistorySearch, setRefundHistorySearch] = useState('');
  const [refundAccountFilter, setRefundAccountFilter] = useState('ALL');

  const [refundSubmitting, setRefundSubmitting] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'ALL' | OrderType>('ALL');

  // Open Order settlement modal (for Delivery COD, Takeaway, or unseated Open tabs)
  const [settleTarget, setSettleTarget] = useState<PosOrder | null>(null);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('CASH');
  const [cashAccounts, setCashAccounts] = useState<UniversalCashAccount[]>([]);
  const [settleAccountId, setSettleAccountId] = useState('');
  const [cashAccountsLoading, setCashAccountsLoading] = useState(false);
  const [settleAmountBdt, setSettleAmountBdt] = useState<string>('');
  const [settleReference, setSettleReference] = useState<string>('');
  const [settleIdempotencyKey, setSettleIdempotencyKey] = useState<string>('');
  const [settleSubmitting, setSettleSubmitting] = useState(false);

  useEffect(() => {
    if (!tenant?.id) { setCashAccounts([]); return; }
    let active = true;
    setCashAccountsLoading(true);
    void listUniversalCashAccounts(tenant.id)
      .then((accounts) => { if (active) setCashAccounts(accounts.filter((account) => account.isActive)); })
      .catch(() => { if (active) setCashAccounts([]); })
      .finally(() => { if (active) setCashAccountsLoading(false); });
    return () => { active = false; };
  }, [tenant?.id]);


  useEffect(() => {
    if (!tenant?.id) { setRefundRecords([]); return; }
    let active = true;
    setRefundRecordsLoading(true);
    setRefundRecordsError('');
    void listUniversalRefunds(tenant.id)
      .then((records) => { if (active) setRefundRecords(records.sort((a, b) => b.createdAt.localeCompare(a.createdAt))); })
      .catch((error) => { if (active) setRefundRecordsError(error instanceof Error ? error.message : 'Refund history could not be loaded.'); })
      .finally(() => { if (active) setRefundRecordsLoading(false); });
    return () => { active = false; };
  }, [tenant?.id, viewTab, orders.length]);

  const accountTypeForMethod = (method: PaymentMethod): UniversalCashAccount['accountType'] =>
    method === 'CASH' ? 'CASH' : method === 'BKASH' || method === 'NAGAD' ? 'MOBILE_WALLET' : 'BANK';

  const eligibleSettlementAccounts = cashAccounts.filter((account) => account.accountType === accountTypeForMethod(settleMethod));
  const eligibleRefundAccounts = cashAccounts.filter((account) => account.accountType === accountTypeForMethod(refundMethod));
  const refundStockLines = refundTarget ? refundTarget.items.reduce<Array<{ productId: string; name: string; quantity: number }>>((lines, item) => {
    const product = products.find((candidate) => candidate.id === item.productId);
    if (!product?.sourceUniversalCatalog || product.universalKind !== 'PRODUCT' || product.trackStock !== true) return lines;
    const existing = lines.find((line) => line.productId === item.productId);
    if (existing) existing.quantity += item.quantity;
    else lines.push({ productId: item.productId, name: item.productName, quantity: item.quantity });
    return lines;
  }, []) : [];
  const remainingRefundableMinor = Math.max(0, refundTarget ? refundTarget.paidMinor - (refundTarget.refundedMinor || 0) : 0);

  useEffect(() => {
    if (cashAccounts.length === 0) return;
    setPayments((previous) => previous.map((payment) => payment.accountId && cashAccounts.some((account) => account.id === payment.accountId && account.accountType === accountTypeForMethod(payment.method))
      ? payment
      : { ...payment, accountId: cashAccounts.find((account) => account.accountType === accountTypeForMethod(payment.method))?.id || '' }));
  }, [cashAccounts]);

  const openSettleModal = (order: PosOrder) => {
    const dueMinor = Math.max(0, order.totalMinor - order.paidMinor);
    setSettleMethod('CASH');
    setSettleAccountId(cashAccounts.find((account) => account.accountType === 'CASH')?.id || '');
    setSettleAmountBdt(dueMinor > 0 ? String(Number((dueMinor / 100).toFixed(2))) : '');
    setSettleReference('');
    setSettleIdempotencyKey(`stl_${order.clientUuid.slice(0, 8)}_${Date.now().toString(36)}`);
    setSettleTarget(order);
  };

  useEffect(() => {
    if (activeTableForPos) {
      setOrderType('DINE_IN');
      setSelectedTableId(activeTableForPos);
    }
  }, [activeTableForPos]);

  const openTabs = useMemo(
    () => orders.filter((o) => o.status === 'OPEN').slice(0, 8),
    [orders]
  );

  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => !p.isArchived)
      .filter((p) => (selectedCategory === 'ALL' ? true : p.categoryId === selectedCategory))
      .filter((p) =>
        searchQuery.trim()
          ? p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.sku.toLowerCase().includes(searchQuery.toLowerCase())
          : true
      );
  }, [products, selectedCategory, searchQuery]);

  const totals = useMemo(() => {
    const vatBps = tenant?.vatRateBps ?? 500;
    const svcBps = orderType === 'DINE_IN' ? tenant?.serviceChargeBps ?? 500 : 0;
    return calculateOrderTotals({
      items: cart.map((c) => ({
        unitPriceMinor: c.unitPriceMinor,
        addonTotalMinor: c.addonTotalMinor,
        quantity: c.quantity,
        itemDiscountMinor: c.itemDiscountMinor,
      })),
      billDiscountMinor: bdtToMinor(Number(billDiscountInput) || 0),
      vatRateBps: vatBps,
      serviceChargeBps: svcBps,
    });
  }, [cart, billDiscountInput, tenant, orderType]);

  const totalTenderedMinor = useMemo(
    () => payments.reduce((acc, p) => acc + bdtToMinor(Number(p.amountBdt) || 0), 0),
    [payments]
  );
  const changeMinor = Math.max(0, totalTenderedMinor - totals.totalMinor);

  const quickAddProduct = (prod: MenuProduct) => {
    if (!prod.isAvailable) return;
    const defaultVar = prod.variations[0];
    const unitPriceMinor = prod.sellingPriceMinor + (defaultVar ? defaultVar.priceDeltaMinor : 0);
    const varName = defaultVar ? defaultVar.name : 'Standard';

    setCart((prev) => {
      const existing = prev.find(
        (c) => c.product.id === prod.id && c.variationName === varName && c.addonNames.length === 0 && c.itemDiscountMinor === 0
      );
      if (existing) {
        return prev.map((c) => (c.lineId === existing.lineId ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          lineId: crypto.randomUUID(),
          product: prod,
          quantity: 1,
          variationName: varName,
          unitPriceMinor,
          addonNames: [],
          addonTotalMinor: 0,
          itemDiscountMinor: 0,
          notes: '',
        },
      ];
    });
  };

  const openModifiersModal = (prod: MenuProduct, existingLine?: CartLine) => {
    setModifierProduct(prod);
    if (existingLine) {
      setEditingLineId(existingLine.lineId);
      setModVarName(existingLine.variationName);
      setModAddons(existingLine.addonNames);
      setModItemDiscount(String(Math.round(existingLine.itemDiscountMinor / 100)));
      setModNotes(existingLine.notes);
    } else {
      setEditingLineId(null);
      setModVarName(prod.variations[0]?.name || 'Standard');
      setModAddons([]);
      setModItemDiscount('0');
      setModNotes('');
    }
  };

  const confirmModifierAdd = () => {
    if (!modifierProduct) return;
    const matchedVar = modifierProduct.variations.find((v) => v.name === modVarName);
    const unitPriceMinor = modifierProduct.sellingPriceMinor + (matchedVar ? matchedVar.priceDeltaMinor : 0);
    const addonTotalMinor = modAddons.reduce((acc, aName) => {
      const a = modifierProduct.addons.find((x) => x.name === aName);
      return acc + (a ? a.priceMinor : 0);
    }, 0);
    if (editingLineId) {
      setCart((prev) =>
        prev.map((line) =>
          line.lineId === editingLineId
            ? {
                ...line,
                variationName: modVarName,
                unitPriceMinor,
                addonNames: modAddons,
                addonTotalMinor,
                itemDiscountMinor: bdtToMinor(Number(modItemDiscount) || 0),
                notes: modNotes.trim(),
              }
            : line
        )
      );
    } else {
      setCart((prev) => [
        ...prev,
        {
          lineId: crypto.randomUUID(),
          product: modifierProduct,
          quantity: 1,
          variationName: modVarName,
          unitPriceMinor,
          addonNames: modAddons,
          addonTotalMinor,
          itemDiscountMinor: bdtToMinor(Number(modItemDiscount) || 0),
          notes: modNotes.trim(),
        },
      ]);
    }
    setEditingLineId(null);
    setModifierProduct(null);
  };

  const handleParkCart = () => {
    if (cart.length === 0) return;
    const tbl = tables.find((t) => t.id === selectedTableId);
    const cus = customers.find((c) => c.id === selectedCustomerId);
    const label = tbl
      ? `Table ${tbl.tableNumber}`
      : cus
        ? cus.name
        : `${orderType.replace('_', '-')} · ${cart.reduce((a, b) => a + b.quantity, 0)} items`;
    const entry: ParkedCart = {
      id: `park_${Date.now().toString(36)}`,
      label,
      orderType,
      tableId: selectedTableId,
      guestCount,
      customerId: selectedCustomerId,
      billDiscountInput,
      orderNotes,
      priority,
      parkedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      lines: cart.map((c) => ({
        productId: c.product.id,
        quantity: c.quantity,
        variationName: c.variationName,
        unitPriceMinor: c.unitPriceMinor,
        addonNames: c.addonNames,
        addonTotalMinor: c.addonTotalMinor,
        itemDiscountMinor: c.itemDiscountMinor,
        notes: c.notes,
      })),
    };
    persistParkedCarts([entry, ...parkedCarts].slice(0, 8));
    setCart([]);
    setBillDiscountInput('0');
    setOrderNotes('');
    setPayments([{ method: 'CASH', amountBdt: '', reference: '', accountId: cashAccounts.find((account) => account.accountType === 'CASH')?.id || '' }]);
    setFeedback({ type: 'success', text: `Parked order "${label}" locally. Resume anytime from the parked bar.` });
  };

  const handleResumeParkedCart = (parked: ParkedCart) => {
    const restoredLines: CartLine[] = [];
    for (const l of parked.lines) {
      const prod = products.find((p) => p.id === l.productId);
      if (!prod) continue;
      restoredLines.push({
        lineId: crypto.randomUUID(),
        product: prod,
        quantity: l.quantity,
        variationName: l.variationName,
        unitPriceMinor: l.unitPriceMinor,
        addonNames: l.addonNames,
        addonTotalMinor: l.addonTotalMinor,
        itemDiscountMinor: l.itemDiscountMinor,
        notes: l.notes,
      });
    }
    setOrderType(parked.orderType);
    setSelectedTableId(parked.tableId);
    setGuestCount(parked.guestCount);
    setSelectedCustomerId(parked.customerId);
    setBillDiscountInput(parked.billDiscountInput);
    setOrderNotes(parked.orderNotes);
    setPriority(parked.priority);
    setCart(restoredLines);
    persistParkedCarts(parkedCarts.filter((p) => p.id !== parked.id));
  };

  const handleQuickGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quickGuestSubmitting || !quickGuestForm.name.trim() || !quickGuestForm.phone.trim()) return;
    setQuickGuestSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; id?: string }>('/pos/customers', {
        method: 'POST',
        body: JSON.stringify(quickGuestForm),
      });
      await refreshData();
      if (res.id) setSelectedCustomerId(res.id);
      setQuickGuestOpen(false);
      setQuickGuestForm({ name: '', phone: '', segment: 'NEW' });
      setFeedback({ type: 'success', text: `Guest ${quickGuestForm.name.trim()} added and selected for this order.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save guest.' });
    } finally {
      setQuickGuestSubmitting(false);
    }
  };

  const handleCheckout = async (holdOpen: boolean) => {
    if (cart.length === 0) return;
    setFeedback(null);

    const refPrefix = 'MANUAL';
    const parsedPayments = holdOpen
      ? []
      : payments
          .map((p) => ({
            method: p.method,
            amountMinor: bdtToMinor(Number(p.amountBdt) || 0),
            reference: p.reference.trim() || `${refPrefix}-${p.method}`,
            accountId: p.accountId,
          }))
          .filter((p) => p.amountMinor > 0);

    // If single payment row left blank when completing payment, default to exact total for fast cashier flow
    if (!holdOpen && parsedPayments.length === 0) {
      parsedPayments.push({
        method: payments[0]?.method || 'CASH',
        amountMinor: totals.totalMinor,
        reference: `${refPrefix}-${payments[0]?.method || 'CASH'}`,
        accountId: payments[0]?.accountId || '',
      });
    }

    if (!holdOpen && parsedPayments.some((payment) => !payment.accountId || !cashAccounts.some((account) => account.id === payment.accountId && account.accountType === accountTypeForMethod(payment.method)))) {
      setFeedback({ type: 'error', text: 'Create or select an active matching Cash, Bank or Mobile Wallet account for every payment line.' });
      return;
    }

    const totalPaying = parsedPayments.reduce((acc, p) => acc + p.amountMinor, 0);
    const nonCashPaying = parsedPayments
      .filter((p) => p.method !== 'CASH')
      .reduce((acc, p) => acc + p.amountMinor, 0);
    if (!holdOpen && nonCashPaying > totals.totalMinor) {
      setFeedback({
        type: 'error',
        text: `Non-cash tenders (${formatBDT(nonCashPaying)}) cannot exceed bill total (${formatBDT(totals.totalMinor)}). Only Cash may tender change.`,
      });
      return;
    }
    if (!holdOpen && totalPaying < totals.totalMinor) {
      setFeedback({ type: 'error', text: `Payment amount (${formatBDT(totalPaying)}) is less than bill total (${formatBDT(totals.totalMinor)}).` });
      return;
    }

    setSubmitting(true);
    try {
      const order = await createOrder({
        orderType,
        tableId: orderType === 'DINE_IN' && selectedTableId ? selectedTableId : null,
        guestCount,
        customerId: selectedCustomerId || null,
        billDiscountMinor: totals.billDiscountMinor,
        notes: orderNotes.trim(),
        priority,
        holdOpen,
        items: cart.map((c) => ({
          productId: c.product.id,
          productName: c.product.name,
          quantity: c.quantity,
          unitPriceMinor: c.unitPriceMinor,
          variationName: c.variationName,
          addonNames: c.addonNames,
          addonTotalMinor: c.addonTotalMinor,
          itemDiscountMinor: c.itemDiscountMinor,
          costPriceMinor: c.product.costPriceMinor,
          notes: c.notes,
        })),
        payments: parsedPayments,
      });

      setCart([]);
      setBillDiscountInput('0');
      setOrderNotes('');
      setPayments([{ method: 'CASH', amountBdt: '', reference: '', accountId: cashAccounts.find((account) => account.accountType === 'CASH')?.id || '' }]);
      setActiveTableForPos(null);
      setReceiptMode('RECEIPT');
      setReceiptOrder(order);
      setFeedback({
        type: 'success',
        text: `${order.orderNumber} recorded (${order.syncState === 'SYNCED' ? 'Synced to Server' : 'Saved Offline in IndexedDB Queue'}).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Checkout failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefundVoidSubmit = async () => {
    if (!refundTarget || refundSubmitting) return;
    setRefundSubmitting(true);
    try {
      if (refundAction === 'REFUNDED') {
        const amountMinor = bdtToMinor(Number(refundAmountBdt) || 0);
        const refundableMinor = Math.max(0, refundTarget.paidMinor - (refundTarget.refundedMinor || 0));
        if (amountMinor <= 0 || amountMinor > refundableMinor) {
          setFeedback({ type: 'error', text: `Refund must be greater than zero and no more than collected amount (${formatBDT(refundableMinor)}).` });
          return;
        }
        if (!refundAccountId || !eligibleRefundAccounts.some((account) => account.id === refundAccountId)) {
          setFeedback({ type: 'error', text: 'Select an active Cash/Bank/Wallet account matching the refund method.' });
          return;
        }
        if (!refundIdempotencyKey) throw new Error('Refund reference is missing. Close and reopen the refund dialog.');
        await apiRequest(`/pos/orders/${refundTarget.id}/refunds`, {
          method: 'POST',
          body: JSON.stringify({
            amountMinor,
            method: refundMethod,
            accountId: refundAccountId,
            idempotencyKey: refundIdempotencyKey,
            reason: refundReason,
            returnedItems: refundStockLines.map((line) => ({ productId: line.productId, quantity: Number(refundReturnQuantities[line.productId] || 0) })).filter((line) => line.quantity > 0),
          }),
        });
        setFeedback({ type: 'success', text: `Refund of ${formatBDT(amountMinor)} recorded for ${refundTarget.orderNumber}.` });
      } else {
        await apiRequest(`/pos/orders/${refundTarget.id}/refund-void`, {
          method: 'POST',
          body: JSON.stringify({ action: refundAction, reverseStock, reason: refundReason }),
        });
        setFeedback({ type: 'success', text: `Order ${refundTarget.orderNumber} marked VOIDED.` });
      }
      setRefundTarget(null);
      setRefundReason('');
      await refreshData();
      if (tenant?.id) setRefundRecords((await listUniversalRefunds(tenant.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Refund/Void failed.' });
    } finally {
      setRefundSubmitting(false);
    }
  };

  const handleSettleOrderSubmit = async () => {
    if (!settleTarget || settleSubmitting) return;
    const balanceDueMinor = Math.max(0, settleTarget.totalMinor - settleTarget.paidMinor);
    if (balanceDueMinor <= 0) {
      setSettleTarget(null);
      return;
    }
    const enteredMinor = bdtToMinor(Number(settleAmountBdt) || 0);
    const amountMinor = enteredMinor > 0 ? enteredMinor : balanceDueMinor;
    if (settleMethod !== 'CASH' && amountMinor > balanceDueMinor) {
      setFeedback({
        type: 'error',
        text: `Non-cash tender (${formatBDT(amountMinor)}) cannot exceed remaining balance (${formatBDT(balanceDueMinor)}).`,
      });
      return;
    }

    if (!settleAccountId || !eligibleSettlementAccounts.some((account) => account.id === settleAccountId)) {
      setFeedback({ type: 'error', text: 'Select an active account matching the payment method before settling.' });
      return;
    }

    setSettleSubmitting(true);
    try {
      const refValue = settleReference.trim() || `MANUAL-SETTLE-${settleMethod}`;
      const res = await settleOrder(
        settleTarget.id || settleTarget.clientUuid,
        [
          {
            method: settleMethod,
            amountMinor,
            reference: refValue,
            accountId: settleAccountId,
          },
        ],
        settleIdempotencyKey
      );
      const syncLabel = res.syncState === 'SYNCED' ? 'Synced to Cloudflare D1' : 'Queued Offline in IndexedDB';
      setFeedback({
        type: 'success',
        text: `Order ${settleTarget.orderNumber} recorded ${formatBDT(amountMinor)} via ${settleMethod} (${res.paymentStatus.replace('_', ' ')} · ${syncLabel}).`,
      });
      setSettleTarget(null);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Order settlement failed.' });
    } finally {
      setSettleSubmitting(false);
    }
  };

  const canRefundVoid = user?.role === 'OWNER' || user?.role === 'MANAGER' || user?.role === 'SUPER_ADMIN';

  return (
    <div className="space-y-4 max-w-[1440px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Restaurant POS Counter</h1>
          <p className="text-xs text-neutral-500">
            Deterministic BDT billing · VAT {((tenant?.vatRateBps ?? 500) / 100).toFixed(1)}% · Service{' '}
            {orderType === 'DINE_IN' ? ((tenant?.serviceChargeBps ?? 500) / 100).toFixed(1) : '0.0'}%
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700">
          <button
            type="button"
            onClick={() => setViewTab('TERMINAL')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              viewTab === 'TERMINAL' ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'
            }`}
          >
            POS Terminal
          </button>
          <button
            type="button"
            onClick={() => setViewTab('HISTORY')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              viewTab === 'HISTORY' ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'
            }`}
          >
            Order History ({orders.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
              : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss notification" className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {viewTab === 'TERMINAL' ? (
        <div className="space-y-4">
          {(openTabs.length > 0 || parkedCarts.length > 0) && (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs">
              {openTabs.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-neutral-500">Open Tabs:</span>
                  {openTabs.map((tab) => (
                    <button
                      key={tab.clientUuid}
                      type="button"
                      onClick={() => openSettleModal(tab)}
                      className="px-2.5 py-1 rounded-md border border-neutral-200 dark:border-neutral-700 hover:border-emerald-500 text-left font-mono tabular-nums"
                    >
                      {tab.orderNumber}
                      {tab.tableNumber ? ` · ${tab.tableNumber}` : ''} · Due {formatBDT(Math.max(0, tab.totalMinor - tab.paidMinor))}
                    </button>
                  ))}
                </div>
              )}
              {parkedCarts.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-amber-700 dark:text-amber-400">Parked:</span>
                  {parkedCarts.map((pk) => (
                    <span key={pk.id} className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-800 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => handleResumeParkedCart(pk)}
                        className="inline-flex items-center gap-1 font-medium hover:text-violet-600"
                      >
                        <Play className="w-3 h-3" /> {pk.label} ({pk.parkedAt})
                      </button>
                      <button
                        type="button"
                        aria-label={`Discard parked ${pk.label}`}
                        onClick={() => persistParkedCarts(parkedCarts.filter((x) => x.id !== pk.id))}
                        className="text-neutral-400 hover:text-red-600 ml-1"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Menu Selection Grid */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search menu items or SKU..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategory === 'ALL'
                    ? 'bg-neutral-950 dark:bg-violet-600 text-white'
                    : 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                All Items
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === cat.id
                      ? 'bg-neutral-950 dark:bg-violet-600 text-white'
                      : 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredProducts.length === 0 ? (
                <div className="sm:col-span-2 xl:col-span-3 p-8 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-center space-y-2.5">
                  <div className="font-display font-semibold text-sm">
                    {products.length === 0 ? 'Your Restaurant Menu Is Empty' : 'No Matching Menu Items'}
                  </div>
                  <p className="text-xs text-neutral-500 max-w-md mx-auto">
                    {products.length === 0
                      ? 'Your restaurant menu is currently empty. Add your dishes and pricing in Menu Manager to begin taking orders.'
                      : 'Try clearing the search query or switching categories.'}
                  </p>
                  {products.length === 0 && (user?.role === 'OWNER' || user?.role === 'MANAGER' || user?.role === 'SUPER_ADMIN') && (
                    <Link
                      to="/pos/menu"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Menu Items
                    </Link>
                  )}
                </div>
              ) : (
                filteredProducts.map((prod) => (
                  <div
                    key={prod.id}
                    className={`p-4 rounded-xl border bg-white dark:bg-neutral-900 flex flex-col justify-between gap-3 ${
                      prod.isAvailable
                        ? 'border-neutral-200 dark:border-neutral-800 hover:border-violet-400'
                        : 'border-neutral-200 dark:border-neutral-800 opacity-55'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-neutral-500 font-mono">
                        <span>{prod.sku}</span>
                        <span>{prod.trackStock ? (prod.isAvailable ? `In stock · ${Number(prod.currentStock || 0)} ${prod.unit || 'units'}` : 'Out of stock') : prod.isAvailable ? 'Available' : 'Unavailable'}</span>
                      </div>
                      <h3 className="font-display font-semibold text-sm leading-snug">{prod.name}</h3>
                      {prod.sourceUniversalCatalog && <span className="inline-flex rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">{prod.universalKind === 'SERVICE' ? 'Service' : 'Universal catalog'}</span>}
                      <p className="text-xs text-neutral-500 line-clamp-2">{prod.description}</p>
                      {prod.trackStock && <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Stock is deducted automatically when this product is sold. Current balance: {Number(prod.currentStock || 0)} {prod.unit || 'units'}.</p>}
                      {(prod.variations.length > 0 || prod.addons.length > 0) && (
                        <div className="text-[11px] text-neutral-500">
                          {prod.variations.length > 0 ? `${prod.variations.length} sizes` : ''}
                          {prod.variations.length > 0 && prod.addons.length > 0 ? ' · ' : ''}
                          {prod.addons.length > 0 ? `${prod.addons.length} add-ons` : ''}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-neutral-800">
                      <span className="font-mono tabular-nums font-bold text-sm text-violet-700 dark:text-violet-400">
                        {formatBDT(prod.sellingPriceMinor)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!prod.isAvailable}
                          onClick={() => openModifiersModal(prod)}
                          aria-label={`Customize ${prod.name}`}
                          className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!prod.isAvailable}
                          onClick={() => quickAddProduct(prod)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-violet-700 disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Interactive Cart & Checkout Panel */}
          <div className="lg:col-span-5 xl:col-span-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 sm:p-5 space-y-4">
            {/* Order Type Selector */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800">
              {(['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOrderType(t)}
                  className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    orderType === t ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'
                  }`}
                >
                  {t === 'DINE_IN' ? 'Dine-In' : t === 'TAKEAWAY' ? 'Takeaway' : 'Delivery'}
                </button>
              ))}
            </div>

            {/* Table & Customer Selectors */}
            <div className="grid grid-cols-2 gap-2.5">
              {orderType === 'DINE_IN' ? (
                <select
                  aria-label="Select Table"
                  value={selectedTableId}
                  onChange={(e) => setSelectedTableId(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
                >
                  <option value="">Select Table (Optional)</option>
                  {tables.map((tbl) => (
                    <option key={tbl.id} value={tbl.id}>
                      {tbl.tableNumber} ({tbl.status})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={guestCount}
                  onChange={(e) => setGuestCount(Number(e.target.value) || 1)}
                  className="px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
                  placeholder="Guests"
                />
              )}

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Select Customer"
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
                >
                  <option value="">Walk-in Guest</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setQuickGuestOpen(true)}
                  aria-label="Add new guest"
                  title="Add Guest to CRM"
                  className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {cart.length > 0 && (
              <div className="flex items-center justify-between text-[11px] text-neutral-500">
                <span className="font-mono tabular-nums">
                  {cart.length} line{cart.length > 1 ? 's' : ''} · {cart.reduce((s, c) => s + c.quantity, 0)} units
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleParkCart}
                    className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    <PauseCircle className="w-3 h-3" /> Park Order
                  </button>
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="font-medium text-red-600 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            {/* Cart Items */}
            <div className="border-y border-neutral-200 dark:border-neutral-800 py-3 max-h-[240px] overflow-y-auto space-y-3">
              {cart.length === 0 ? (
                <div className="text-center py-6 text-xs text-neutral-500">Cart is empty. Select menu items to start an order.</div>
              ) : (
                cart.map((line) => {
                  const lineTotal = Math.round((line.unitPriceMinor + line.addonTotalMinor) * line.quantity) - line.itemDiscountMinor;
                  const fractionalQuantity = line.product.sourceUniversalCatalog === true;
                  const quantityStep = fractionalQuantity ? 0.1 : 1;
                  return (
                    <div key={line.lineId} className="flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold truncate">{line.product.name}</div>
                        <div className="text-[11px] text-neutral-500">
                          {line.variationName}
                          {line.product.unit ? ` · per ${line.product.unit}` : ''}
                          {line.addonNames.length > 0 ? ` · +${line.addonNames.join(', ')}` : ''}
                        </div>
                        {line.notes && <div className="text-[11px] text-violet-600 dark:text-violet-400">Note: {line.notes}</div>}
                        {line.itemDiscountMinor > 0 && (
                          <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Item Disc: -{formatBDT(line.itemDiscountMinor)}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openModifiersModal(line.product, line)}
                          aria-label={`Edit ${line.product.name}`}
                          className="p-1 text-neutral-400 hover:text-violet-600"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev
                                .map((c) => (c.lineId === line.lineId ? { ...c, quantity: Number((c.quantity - quantityStep).toFixed(6)) } : c))
                                .filter((c) => c.quantity > 0)
                            )
                          }
                          className="p-1 rounded border border-neutral-200 dark:border-neutral-700"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        {fractionalQuantity ? (
                          <input aria-label={`Quantity of ${line.product.name}`} type="number" min={0.001} max={10000} step={0.001} value={line.quantity}
                            onChange={(event) => { const value=event.target.value; if (value==='') return; const parsed=Number(value); if (Number.isFinite(parsed)&&parsed>0&&parsed<=10000&&Number(parsed.toFixed(6))===parsed) setCart((prev)=>prev.map((c)=>(c.lineId===line.lineId?{...c,quantity:parsed}:c))); }}
                            className="w-16 rounded border border-neutral-200 dark:border-neutral-700 bg-transparent px-1 py-1 text-center font-mono tabular-nums" />
                        ) : <span className="font-mono w-5 text-center tabular-nums">{line.quantity}</span>}
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) => prev.map((c) => (c.lineId === line.lineId ? { ...c, quantity: Number((c.quantity + quantityStep).toFixed(6)) } : c)))
                          }
                          className="p-1 rounded border border-neutral-200 dark:border-neutral-700"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <span className="font-mono tabular-nums font-semibold w-14 text-right">{formatBDT(lineTotal)}</span>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((c) => c.lineId !== line.lineId))}
                          className="p-1 text-neutral-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Discount & Order Notes */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Bill Discount (BDT ৳)</label>
                <input
                  type="number"
                  min={0}
                  value={billDiscountInput}
                  onChange={(e) => setBillDiscountInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500 block mb-1">Kitchen Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as 'NORMAL' | 'HIGH')}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
                >
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High Priority</option>
                </select>
              </div>
            </div>

            <input
              type="text"
              placeholder={
                orderType === 'DELIVERY'
                  ? 'Delivery address, guest phone & kitchen notes...'
                  : 'Kitchen / Order notes (e.g. less spicy, no onions)...'
              }
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
            />

            {/* Totals Breakdown */}
            <div className="space-y-1.5 text-xs border-t border-neutral-200 dark:border-neutral-800 pt-3">
              <div className="flex justify-between text-neutral-500">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatBDT(totals.grossSubtotalMinor)}</span>
              </div>
              {(totals.itemDiscountsMinor > 0 || totals.billDiscountMinor > 0) && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Discounts</span>
                  <span className="font-mono tabular-nums">-{formatBDT(totals.itemDiscountsMinor + totals.billDiscountMinor)}</span>
                </div>
              )}
              <div className="flex justify-between text-neutral-500">
                <span>Service Charge</span>
                <span className="font-mono tabular-nums">{formatBDT(totals.serviceChargeMinor)}</span>
              </div>
              <div className="flex justify-between text-neutral-500">
                <span>VAT ({((tenant?.vatRateBps ?? 500) / 100).toFixed(1)}%)</span>
                <span className="font-mono tabular-nums">{formatBDT(totals.taxMinor)}</span>
              </div>
              <div className="flex justify-between text-base font-bold pt-1 border-t border-neutral-200 dark:border-neutral-800">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatBDT(totals.totalMinor)}</span>
              </div>
            </div>

            {/* Split Payment Builder */}
            <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                  Payment Tenders (Counter / Manual Records)
                </span>
                <button
                  type="button"
                  onClick={() => setPayments((p) => [...p, { method: 'BKASH', amountBdt: '', reference: '', accountId: cashAccounts.find((account) => account.accountType === 'MOBILE_WALLET')?.id || '' }])}
                  className="text-[11px] text-violet-700 dark:text-violet-400 font-medium hover:underline"
                >
                  + Split Payment
                </button>
              </div>
              {payments.map((pay, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <select
                    value={pay.method}
                    onChange={(e) =>
                      setPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, method: e.target.value as PaymentMethod, accountId: cashAccounts.find((account) => account.accountType === accountTypeForMethod(e.target.value as PaymentMethod))?.id || '' } : x)))
                    }
                    className="col-span-5 px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
                  >
                    <option value="CASH">Cash</option>
                    <option value="BKASH">bKash (Manual)</option>
                    <option value="NAGAD">Nagad (Manual)</option>
                    <option value="CARD">Card (Manual)</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                  <select
                    aria-label={`Deposit account for payment line ${idx + 1}`}
                    value={pay.accountId}
                    onChange={(e) => setPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, accountId: e.target.value } : x)))}
                    className="col-span-12 px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
                  >
                    <option value="">Select matching account</option>
                    {cashAccounts.filter((account) => account.accountType === accountTypeForMethod(pay.method)).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                  </select>
                  <input
                    type="number"
                    min={0}
                    placeholder={String(Math.round(totals.totalMinor / 100))}
                    value={pay.amountBdt}
                    onChange={(e) =>
                      setPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, amountBdt: e.target.value } : x)))
                    }
                    className="col-span-6 px-2 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs font-mono"
                  />
                  {payments.length > 1 && (
                    <button
                      type="button"
                      aria-label="Remove payment line"
                      onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-neutral-400 hover:text-red-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {totals.totalMinor > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Exact', amountBdt: String(Math.round(totals.totalMinor / 100)) },
                    { label: '৳500', amountBdt: '500' },
                    { label: '৳1,000', amountBdt: '1000' },
                    { label: '৳2,000', amountBdt: '2000' },
                    { label: '৳5,000', amountBdt: '5000' },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setPayments((prev) =>
                          prev.map((x, idx) => (idx === 0 ? { ...x, amountBdt: preset.amountBdt } : x))
                        )
                      }
                      className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 text-[11px] font-mono tabular-nums hover:border-violet-500"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
              {totalTenderedMinor > 0 && (
                <div className="flex justify-between text-xs text-neutral-600 dark:text-neutral-300">
                  <span>Cash / Tendered Change</span>
                  <span className="font-mono tabular-nums font-semibold">{formatBDT(changeMinor)}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={() => void handleCheckout(true)}
                className="py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
              >
                Send Open Tab
              </button>
              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={() => void handleCheckout(false)}
                className="py-2.5 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-40"
              >
                {submitting ? 'Processing...' : 'Confirm Payment'}
              </button>
            </div>
          </div>
          </div>
        </div>
      ) : (
        /* Order History Tab */
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          
          <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-sm">Refund History & Return Register</h2>
                <p className="text-[11px] text-neutral-500 mt-1">Financial refunds, refund accounts and approved returned stock from this workspace.</p>
              </div>
              <span className="text-xs text-neutral-500">{refundRecords.length} refund records</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3">
                <div className="text-[10px] uppercase tracking-wide text-neutral-500">Total refunded</div>
                <div className="text-lg font-bold font-mono tabular-nums">{formatBDT(refundRecords.reduce((sum, item) => sum + Number(item.amountMinor || 0), 0))}</div>
              </div>
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3">
                <div className="text-[10px] uppercase tracking-wide text-neutral-500">Refund transactions</div>
                <div className="text-lg font-bold font-mono tabular-nums">{refundRecords.length}</div>
              </div>
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3">
                <div className="text-[10px] uppercase tracking-wide text-neutral-500">Returned stock units</div>
                <div className="text-lg font-bold font-mono tabular-nums">{refundRecords.reduce((sum, item) => sum + (item.returnedItems || []).reduce((lineSum, line) => lineSum + Number(line.quantity || 0), 0), 0).toLocaleString()}</div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_220px] gap-2">
              <input value={refundHistorySearch} onChange={(event) => setRefundHistorySearch(event.target.value)} placeholder="Search order, reason, reference or staff..." className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs" />
              <select value={refundAccountFilter} onChange={(event) => setRefundAccountFilter(event.target.value)} aria-label="Filter refunds by account" className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs">
                <option value="ALL">All refund accounts</option>
                {cashAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </div>
            {refundRecordsError && <p className="text-xs text-red-600">{refundRecordsError}</p>}
            {refundRecordsLoading ? <p className="py-5 text-center text-xs text-neutral-500">Loading refund history...</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-neutral-500 border-b border-neutral-200 dark:border-neutral-800">
                    <tr><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Order</th><th className="py-2 pr-3">Refund method / account</th><th className="py-2 pr-3">Returned items</th><th className="py-2 pr-3 text-right">Amount</th><th className="py-2">Recorded by</th></tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {refundRecords.filter((item) => refundAccountFilter === 'ALL' || item.accountId === refundAccountFilter).filter((item) => !refundHistorySearch.trim() || [item.orderNumber, item.orderId, item.reason, item.reference, item.createdBy].some((value) => String(value || '').toLowerCase().includes(refundHistorySearch.trim().toLowerCase()))).map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3 whitespace-nowrap text-neutral-500">{new Date(item.createdAt).toLocaleString()}</td>
                        <td className="py-2.5 pr-3 font-mono font-semibold">{item.orderNumber || item.orderId}</td>
                        <td className="py-2.5 pr-3"><div className="font-medium">{item.method}</div><div className="text-[10px] text-neutral-500">{cashAccounts.find((account) => account.id === item.accountId)?.name || 'Account unavailable'}</div></td>
                        <td className="py-2.5 pr-3">{(item.returnedItems || []).length ? item.returnedItems.map((line) => `${line.quantity} × ${products.find((product) => product.id === line.productId)?.name || line.productId}`).join(', ') : <span className="text-neutral-400">No stock returned</span>}</td>
                        <td className="py-2.5 text-right font-mono font-semibold">{formatBDT(item.amountMinor)}</td>
                        <td className="py-2.5 text-neutral-500">{item.createdBy || '—'}</td>
                      </tr>
                    ))}
                    {!refundRecordsLoading && refundRecords.filter((item) => refundAccountFilter === 'ALL' || item.accountId === refundAccountFilter).filter((item) => !refundHistorySearch.trim() || [item.orderNumber, item.orderId, item.reason, item.reference, item.createdBy].some((value) => String(value || '').toLowerCase().includes(refundHistorySearch.trim().toLowerCase()))).length === 0 && <tr><td colSpan={6} className="py-6 text-center text-neutral-500">No refund records match this filter.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            <div className="border-t border-neutral-200 dark:border-neutral-800 pt-3">
              <div className="text-xs font-semibold mb-2">Refund totals by account</div>
              <div className="flex flex-wrap gap-2">
                {cashAccounts.map((account) => {
                  const total = refundRecords.filter((item) => item.accountId === account.id).reduce((sum, item) => sum + Number(item.amountMinor || 0), 0);
                  return total > 0 ? <span key={account.id} className="px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-800 text-xs">{account.name}: <strong className="font-mono">{formatBDT(total)}</strong></span> : null;
                })}
              </div>
            </div>
          </section>
<div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              placeholder="Filter by order number, guest, or table..."
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="max-w-xs w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by status"
                value={historyStatusFilter}
                onChange={(e) => setHistoryStatusFilter(e.target.value as 'ALL' | OrderStatus)}
                className="px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="OPEN">Open</option>
                <option value="PAID">Paid</option>
                <option value="REFUNDED">Refunded</option>
                <option value="VOIDED">Voided</option>
              </select>
              <select
                aria-label="Filter by order type"
                value={historyTypeFilter}
                onChange={(e) => setHistoryTypeFilter(e.target.value as 'ALL' | OrderType)}
                className="px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
              >
                <option value="ALL">All Channels</option>
                <option value="DINE_IN">Dine-In</option>
                <option value="TAKEAWAY">Takeaway</option>
                <option value="DELIVERY">Delivery</option>
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
                <tr>
                  <th className="py-3 px-4">Order #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Sync</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
                {(() => {
                  const matchedOrders = orders
                    .filter((o) => (historyStatusFilter === 'ALL' ? true : o.status === historyStatusFilter))
                    .filter((o) => (historyTypeFilter === 'ALL' ? true : o.orderType === historyTypeFilter))
                    .filter((o) =>
                      historySearch.trim()
                        ? o.orderNumber.toLowerCase().includes(historySearch.toLowerCase()) ||
                          (o.customerName || '').toLowerCase().includes(historySearch.toLowerCase()) ||
                          (o.tableNumber || '').toLowerCase().includes(historySearch.toLowerCase())
                        : true
                    );
                  if (matchedOrders.length === 0) {
                    return (
                      <tr>
                        <td colSpan={7} className="py-10 px-4 text-center text-xs text-neutral-500">
                          {orders.length === 0 ? 'No orders recorded yet.' : 'No orders match your filter.'}
                        </td>
                      </tr>
                    );
                  }
                  return matchedOrders.map((o) => (
                    <tr key={o.clientUuid} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                      <td className="py-3 px-4 font-mono font-semibold">{o.orderNumber}</td>
                      <td className="py-3 px-4 text-neutral-500">{new Date(o.createdAt).toLocaleString()}</td>
                      <td className="py-3 px-4">
                        {o.orderType.replace('_', '-')}
                        {o.tableNumber ? ` · ${o.tableNumber}` : ''}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold">{o.status}</span>
                        {o.paymentStatus && o.paymentStatus !== o.status ? (
                          <span className="text-[11px] text-amber-700 dark:text-amber-400"> ({o.paymentStatus.replace('_', ' ')})</span>
                        ) : null}
                        {' '}· {o.kitchenStatus}
                      </td>
                      <td className="py-3 px-4 font-mono">{o.syncState}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatBDT(o.totalMinor)}</td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {o.status === 'OPEN' && (
                          <button
                            type="button"
                            onClick={() => openSettleModal(o)}
                            className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                          >
                            Settle
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptMode('KOT');
                            setReceiptOrder(o);
                          }}
                          className="inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-300 hover:underline"
                        >
                          <Printer className="w-3.5 h-3.5" /> KOT
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptMode('RECEIPT');
                            setReceiptOrder(o);
                          }}
                          className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400 hover:underline"
                        >
                          <Receipt className="w-3.5 h-3.5" /> Receipt
                        </button>
                        {canRefundVoid && o.status !== 'REFUNDED' && o.status !== 'VOIDED' && o.syncState === 'SYNCED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundAction('REFUNDED');
                              setRefundAmountBdt(String((Math.max(0, o.paidMinor - (o.refundedMinor || 0)) / 100).toFixed(2)));
                              setRefundReturnQuantities({});
                              setRefundMethod('CASH');
                              setRefundAccountId(cashAccounts.find((account) => account.accountType === 'CASH')?.id || '');
                              setRefundIdempotencyKey(`rfd_${o.clientUuid.slice(0, 8)}_${Date.now().toString(36)}`);
                              setRefundTarget(o);
                            }}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Refund/Void
                          </button>
                        )}
                      </td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Item Modifiers Modal */}
      {modifierProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">{modifierProduct.name}</h3>
              <button type="button" onClick={() => setModifierProduct(null)} aria-label="Close item customization dialog" className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            {modifierProduct.variations.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-500">Variation</label>
                <div className="grid grid-cols-2 gap-2">
                  {modifierProduct.variations.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setModVarName(v.name)}
                      className={`p-2 rounded-lg border text-xs text-left ${
                        modVarName === v.name ? 'border-violet-600 bg-violet-50/50 dark:bg-violet-950/30' : 'border-neutral-200 dark:border-neutral-700'
                      }`}
                    >
                      <div className="font-medium">{v.name}</div>
                      <div className="font-mono text-[11px] text-neutral-500">
                        {v.priceDeltaMinor > 0 ? `+${formatBDT(v.priceDeltaMinor)}` : 'Base Price'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {modifierProduct.addons.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-500">Add-ons</label>
                <div className="space-y-1.5">
                  {modifierProduct.addons.map((a) => {
                    const checked = modAddons.includes(a.name);
                    return (
                      <label key={a.id} className="flex items-center justify-between p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setModAddons((prev) => (e.target.checked ? [...prev, a.name] : prev.filter((x) => x !== a.name)))
                            }
                          />
                          {a.name}
                        </span>
                        <span className="font-mono">+{formatBDT(a.priceMinor)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-neutral-500">Item Discount (BDT)</label>
                <input
                  type="number"
                  min={0}
                  value={modItemDiscount}
                  onChange={(e) => setModItemDiscount(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-neutral-500">Kitchen Note</label>
                <input
                  type="text"
                  placeholder="No cheese, extra spicy"
                  value={modNotes}
                  onChange={(e) => setModNotes(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingLineId(null);
                  setModifierProduct(null);
                }}
                className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button type="button" onClick={confirmModifierAdd} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold">
                {editingLineId ? 'Save Changes' : 'Add to Cart'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Refund / Void Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <h3 className="font-display font-bold text-base">Refund / Void Order {refundTarget.orderNumber}</h3>
            <div className="grid grid-cols-2 gap-2">
              {(['REFUNDED', 'VOIDED'] as const).map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => setRefundAction(act)}
                  className={`py-2 rounded-lg border text-xs font-semibold ${
                    refundAction === act ? 'border-red-600 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300' : 'border-neutral-200 dark:border-neutral-700'
                  }`}
                >
                  Mark {act}
                </button>
              ))}
            </div>
            {refundAction === 'REFUNDED' && (
              <div className="space-y-3 rounded-lg border border-neutral-200 dark:border-neutral-800 p-3">
                <div className="text-xs text-neutral-500">Collected: <strong className="text-neutral-900 dark:text-white">{formatBDT(refundTarget.paidMinor)}</strong> · Previously refunded: <strong>{formatBDT(refundTarget.refundedMinor || 0)}</strong> · Remaining: <strong>{formatBDT(remainingRefundableMinor)}</strong></div>
                <div>
                  <label className="text-xs font-medium text-neutral-500">Refund Amount (BDT)</label>
                  <input type="number" min="0.01" step="0.01" max={(remainingRefundableMinor / 100).toFixed(2)} value={refundAmountBdt} onChange={(e) => setRefundAmountBdt(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-medium text-neutral-500">Refund Method</label>
                    <select value={refundMethod} onChange={(e) => {
                      const method = e.target.value as PaymentMethod;
                      setRefundMethod(method);
                      setRefundAccountId(cashAccounts.find((account) => account.accountType === accountTypeForMethod(method))?.id || '');
                    }} className="w-full mt-1 px-2 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs">
                      {(['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK_TRANSFER'] as PaymentMethod[]).map((method) => <option key={method} value={method}>{method.replace('_', ' ')}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-neutral-500">Refund From Account</label>
                    <select value={refundAccountId} onChange={(e) => setRefundAccountId(e.target.value)} disabled={cashAccountsLoading || eligibleRefundAccounts.length === 0} className="w-full mt-1 px-2 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs">
                      <option value="">Select account</option>
                      {eligibleRefundAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                    </select>
                  </div>
                </div>
                {eligibleRefundAccounts.length === 0 && <p className="text-xs text-red-600">No active account matches this refund method. Add an account before refunding.</p>}
                {refundStockLines.length > 0 && (
                  <div className="space-y-2 border-t border-neutral-200 dark:border-neutral-800 pt-3">
                    <div className="text-xs font-semibold">Returned Stock (optional)</div>
                    <p className="text-[11px] text-neutral-500">Enter only the quantities physically received back and approved for resale. Leave zero for damaged, consumed or unreturned items.</p>
                    {refundStockLines.map((line) => (
                      <div key={line.productId} className="grid grid-cols-[1fr_100px] items-center gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{line.name}</div>
                          <div className="text-[11px] text-neutral-500">Sold: {line.quantity}</div>
                        </div>
                        <input type="number" min="0" max={line.quantity} step="0.000001" value={refundReturnQuantities[line.productId] || ''} onChange={(e) => setRefundReturnQuantities((current) => ({ ...current, [line.productId]: e.target.value }))} placeholder="Qty back" className="w-full px-2 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <label className="flex items-start gap-2.5 text-xs p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 cursor-pointer">
              <input type="checkbox" checked={reverseStock} onChange={(e) => setReverseStock(e.target.checked)} className="mt-0.5" disabled={refundAction === 'REFUNDED'} />
              <span>
                <strong>Reverse Inventory Stock?</strong> Applies to voids. Refund stock returns are handled separately after returned-item inspection.
              </span>
            </label>
            <input
              type="text"
              placeholder="Reason for refund or void..."
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRefundTarget(null)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">
                Cancel
              </button>
              <button
                type="button"
                disabled={refundSubmitting}
                onClick={() => void handleRefundVoidSubmit()}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {refundSubmitting ? 'Updating...' : `Confirm ${refundAction}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Open Order Settlement Modal */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Settle Open Order {settleTarget.orderNumber}</h3>
              <button type="button" onClick={() => setSettleTarget(null)} className="p-1" aria-label="Close settlement dialog">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1">
              <div>
                Type: <span className="font-semibold">{settleTarget.orderType.replace('_', '-')}</span>
                {settleTarget.tableNumber ? ` · ${settleTarget.tableNumber}` : ''}
                {settleTarget.paidMinor > 0 ? ` · Paid ${formatBDT(settleTarget.paidMinor)}` : ''}
              </div>
              <div className="flex justify-between pt-2 border-t border-neutral-200 dark:border-neutral-800 text-sm font-bold">
                <span>Balance Due</span>
                <span className="font-mono tabular-nums">{formatBDT(Math.max(0, settleTarget.totalMinor - settleTarget.paidMinor))}</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-neutral-500">Payment Method</label>
                <select
                  value={settleMethod}
                  onChange={(e) => {
                    const nextMethod = e.target.value as PaymentMethod;
                    setSettleMethod(nextMethod);
                    const nextType = nextMethod === 'CASH' ? 'CASH' : nextMethod === 'BKASH' || nextMethod === 'NAGAD' ? 'MOBILE_WALLET' : 'BANK';
                    setSettleAccountId(cashAccounts.find((account) => account.accountType === nextType)?.id || '');
                  }}
                  className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
                >
                  <option value="CASH">Cash</option>
                  <option value="BKASH">bKash (Manual)</option>
                  <option value="NAGAD">Nagad (Manual)</option>
                  <option value="CARD">Card (Manual)</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-neutral-500">Tender Amount (BDT)</label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={settleAmountBdt}
                  onChange={(e) => setSettleAmountBdt(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-neutral-500">Deposit to Account</label>
              <select
                value={settleAccountId}
                onChange={(e) => setSettleAccountId(e.target.value)}
                disabled={cashAccountsLoading}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
              >
                <option value="">{cashAccountsLoading ? 'Loading accounts…' : eligibleSettlementAccounts.length ? 'Select account' : 'No matching account — create one in Business & Cashbook'}</option>
                {eligibleSettlementAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
              <p className="mt-1 text-[10px] text-neutral-500">Cash → Cash account · bKash/Nagad → Mobile Wallet · Card/Bank Transfer → Bank account.</p>
            </div>
            <div>
              <label className="text-xs font-medium text-neutral-500">Transaction / Receipt Reference (Optional)</label>
              <input
                type="text"
                maxLength={80}
                placeholder={settleMethod === 'CASH' ? 'Counter cash' : `${settleMethod} TrxID / Terminal Slip`}
                value={settleReference}
                onChange={(e) => setSettleReference(e.target.value)}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
              />
            </div>
            {settleMethod !== 'CASH' && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300">
                Recorded as <strong>Manual Record</strong> for counter reconciliation until automated merchant gateway verification is connected.
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSettleTarget(null)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">
                Cancel
              </button>
              <button
                type="button"
                disabled={settleSubmitting || cashAccountsLoading || !settleAccountId || eligibleSettlementAccounts.length === 0}
                onClick={() => void handleSettleOrderSubmit()}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {settleSubmitting ? 'Settling...' : 'Confirm Settlement'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Guest Modal */}
      {quickGuestOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleQuickGuestSubmit(e)}
            className="w-full max-w-sm rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Quick Add Guest</h3>
              <button type="button" onClick={() => setQuickGuestOpen(false)} aria-label="Close quick add guest dialog" className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="text-xs font-medium">Guest Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Tariq Ahmed"
                value={quickGuestForm.name}
                onChange={(e) => setQuickGuestForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Phone Number</label>
              <input
                type="text"
                required
                placeholder="+880 1711-000000"
                value={quickGuestForm.phone}
                onChange={(e) => setQuickGuestForm((f) => ({ ...f, phone: e.target.value }))}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Segment</label>
              <select
                value={quickGuestForm.segment}
                onChange={(e) => setQuickGuestForm((f) => ({ ...f, segment: e.target.value as 'NEW' | 'REGULAR' | 'VIP' }))}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
              >
                <option value="NEW">NEW</option>
                <option value="REGULAR">REGULAR</option>
                <option value="VIP">VIP</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setQuickGuestOpen(false)}
                className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={quickGuestSubmitting}
                className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {quickGuestSubmitting ? 'Saving...' : 'Save & Select'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ReceiptModal
        order={receiptOrder}
        tenant={tenant}
        initialMode={receiptMode}
        onClose={() => setReceiptOrder(null)}
      />
    </div>
  );
}
