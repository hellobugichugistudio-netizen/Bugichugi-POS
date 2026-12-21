import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Boxes, BriefcaseBusiness, CheckCircle2, CirclePlus, LoaderCircle, Package, RefreshCw, Save, Settings2, Wrench } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  listUniversalCatalogCategories,
  listUniversalCatalogItems,
  adjustUniversalCatalogStock,
  listUniversalStockMovements,
  type UniversalStockMovement,
  getBusinessProfile,
  saveBusinessProfile,
  saveUniversalCatalogCategory,
  saveUniversalCatalogItem,
  listCustomFieldDefinitions,
  saveCustomFieldDefinition,
  listUniversalSuppliers,
  listUniversalPurchaseOrders,
  listUniversalSupplierPayments,
  listUniversalExpenses,
  listUniversalCashLedger,
  listUniversalCashAccounts,
  listUniversalCashClosings,
  createUniversalCashAccount,
  closeUniversalCashDay,
  createUniversalExpense,
  createUniversalSupplier,
  createUniversalPurchaseOrder,
  createUniversalSupplierPayment,
  receiveUniversalPurchaseOrder,
  returnUniversalPurchaseOrder,
  type UniversalSupplier,
  type UniversalPurchaseOrder,
  type UniversalSupplierPayment,
  type UniversalExpense,
  type UniversalCashLedgerEntry,
  type UniversalCashAccount,
  type UniversalCashClosing,
} from '../../services/universalBusiness';
import { formatMinorCurrency, getCurrencyFractionDigits, toMinorCurrencyUnits } from '../../types/universalBusiness';
import { BUSINESS_TEMPLATES } from '../../types/businessTemplates';
import type { BusinessTemplateId } from '../../types/businessTemplates';
import type {
  BusinessModel,
  BusinessProfile,
  UniversalCatalogCategory,
  UniversalCatalogItem,
  CustomFieldDefinition,
  CustomFieldType,
} from '../../types/universalBusiness';

// Purchase workflows support multi-line stock receipts and supplier payment reconciliation.
type Panel = 'business' | 'catalog' | 'purchases';
const inputClass = 'w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-3 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-100 dark:border-neutral-700 dark:bg-neutral-900 dark:focus:ring-violet-950';
const labelClass = 'mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block min-w-0"><span className={labelClass}>{label}</span>{children}</label>;
}

function UniversalStockAdjustment({ item, onUpdated }: { item: UniversalCatalogItem; onUpdated: (stock: number) => void }) {
  const [movementType, setMovementType] = useState<'STOCK_IN' | 'STOCK_OUT'>('STOCK_IN');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<UniversalStockMovement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  async function toggleHistory() {
    const next=!historyOpen; setHistoryOpen(next);
    if (next) {
      setHistoryLoading(true);
      try { setHistory(await listUniversalStockMovements(item.id)); }
      catch (err) { setError(err instanceof Error ? err.message : 'Stock history could not be loaded.'); }
      finally { setHistoryLoading(false); }
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await adjustUniversalCatalogStock({
        itemId: item.id, movementType, quantity: Number(quantity), reason: reason.trim(),
        idempotencyKey: `stock-${crypto.randomUUID()}`,
      });
      onUpdated(result.currentStock);
      if (historyOpen) setHistory(await listUniversalStockMovements(item.id));
      setQuantity(''); setReason('');
      setMessage('Stock balance updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock could not be updated.');
    } finally { setSaving(false); }
  }

  return <details className="mt-3 rounded-lg border border-neutral-200 p-3 dark:border-neutral-700">
    <summary className="cursor-pointer text-xs font-semibold">Adjust stock</summary>
    <form onSubmit={submit} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
      <select aria-label="Stock movement" className={inputClass} value={movementType} onChange={(event) => setMovementType(event.target.value as 'STOCK_IN' | 'STOCK_OUT')}>
        <option value="STOCK_IN">Stock In</option><option value="STOCK_OUT">Stock Out</option>
      </select>
      <input aria-label="Quantity" className={inputClass} type="number" min="0.001" step="0.001" required value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Quantity" />
      <input aria-label="Reason" className={inputClass} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={240} placeholder="Reason (optional)" />
      <button type="submit" disabled={saving || !quantity || Number(quantity) <= 0} className="rounded-xl bg-neutral-950 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-violet-600">{saving ? 'Saving…' : 'Update'}</button>
    </form>
    {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
    {message && <p role="status" className="mt-2 text-xs text-emerald-600">{message}</p>}
    <button type="button" onClick={() => void toggleHistory()} className="mt-3 text-xs font-semibold text-violet-700 dark:text-violet-300">{historyOpen ? 'Hide movement history' : 'View movement history'}</button>
    {historyOpen && <div className="mt-2 space-y-2">{historyLoading ? <p className="text-xs text-neutral-500">Loading history…</p> : history.length===0 ? <p className="text-xs text-neutral-500">No stock movements yet.</p> : history.map((movement) => <div key={movement.id} className="flex items-start justify-between gap-3 rounded-lg bg-neutral-50 px-3 py-2 text-[11px] dark:bg-neutral-800/70"><div><div className="font-semibold">{movement.type.replaceAll('_',' ')}</div><div className="mt-0.5 text-neutral-500">{movement.reason} · {movement.actorName}</div><div className="text-neutral-400">{new Date(movement.createdAt).toLocaleString()}</div></div><div className="shrink-0 text-right tabular-nums"><div className={movement.quantityDelta<0?'text-red-600':'text-emerald-600'}>{movement.quantityDelta>0?'+':''}{movement.quantityDelta}</div><div className="text-neutral-500">Balance {movement.resultingBalance}</div></div></div>)}</div>}
  </details>;
}

export function UniversalBusinessPage() {
  const { user, tenant } = useAuth();
  const [panel, setPanel] = useState<Panel>('business');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [categories, setCategories] = useState<UniversalCatalogCategory[]>([]);
  const [items, setItems] = useState<UniversalCatalogItem[]>([]);
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);
  const [customFieldLabel, setCustomFieldLabel] = useState('');
  const [customFieldType, setCustomFieldType] = useState<CustomFieldType>('TEXT');
  const [customFieldOptions, setCustomFieldOptions] = useState('');
  const [customAttributes, setCustomAttributes] = useState<Record<string, string | number | boolean | null>>({});
  const [businessName, setBusinessName] = useState(tenant?.name || '');
  const [businessCategory, setBusinessCategory] = useState('');
  const [templateId, setTemplateId] = useState<BusinessTemplateId>('GENERAL');
  const [businessModel, setBusinessModel] = useState<BusinessModel>('HYBRID');
  const [currency, setCurrency] = useState<string>(/^[A-Z]{3}$/.test(tenant?.currency || '') ? tenant!.currency : 'BDT');
  const [vatPercent, setVatPercent] = useState(String((tenant?.vatRateBps || 0) / 100));
  const [servicePercent, setServicePercent] = useState(String((tenant?.serviceChargeBps || 0) / 100));
  const [itemKind, setItemKind] = useState<'PRODUCT' | 'SERVICE'>('PRODUCT');
  const [itemName, setItemName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemCategory, setItemCategory] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemCost, setItemCost] = useState('');
  const [itemUnit, setItemUnit] = useState('piece');
  const [trackStock, setTrackStock] = useState(false);
  const [stock, setStock] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [suppliers, setSuppliers] = useState<UniversalSupplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<UniversalPurchaseOrder[]>([]);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [purchaseSupplierId, setPurchaseSupplierId] = useState('');
  const [purchaseLines, setPurchaseLines] = useState<Array<{ rowId: string; itemId: string; quantity: string; unitCost: string }>>([{ rowId: 'line-1', itemId: '', quantity: '1', unitCost: '' }]);
  const [supplierPayments, setSupplierPayments] = useState<UniversalSupplierPayment[]>([]);
  const [expenses, setExpenses] = useState<UniversalExpense[]>([]);
  const [cashLedger, setCashLedger] = useState<UniversalCashLedgerEntry[]>([]);
  const [cashAccounts, setCashAccounts] = useState<UniversalCashAccount[]>([]);
  const [cashClosings, setCashClosings] = useState<UniversalCashClosing[]>([]);
  const [cashAccountName, setCashAccountName] = useState('');
  const [cashAccountType, setCashAccountType] = useState<'CASH' | 'BANK' | 'MOBILE_WALLET'>('CASH');
  const [cashOpeningBalance, setCashOpeningBalance] = useState('');
  const [cashAccountRequestKey, setCashAccountRequestKey] = useState(() => crypto.randomUUID());
  const [selectedCashAccountId, setSelectedCashAccountId] = useState('');
  const [cashCountedBalance, setCashCountedBalance] = useState('');
  const [cashCloseDate, setCashCloseDate] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }));
  const [cashCloseRequestKey, setCashCloseRequestKey] = useState(() => crypto.randomUUID());
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('OPERATING');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseMethod, setExpenseMethod] = useState('CASH');
  const [expenseNotes, setExpenseNotes] = useState('');
  const [expenseRequestKey, setExpenseRequestKey] = useState(() => crypto.randomUUID());
  const [paymentSupplierId, setPaymentSupplierId] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentRequestKey, setPaymentRequestKey] = useState(() => crypto.randomUUID());
  const [statementSupplierId, setStatementSupplierId] = useState('');

  const refresh = useCallback(async () => {
    if (!user?.tenantId) return;
    setLoading(true);
    setError('');
    try {
      const [savedProfile, savedCategories, savedItems, savedCustomFields, savedSuppliers, savedPurchaseOrders, savedSupplierPayments, savedExpenses, savedCashLedger, savedCashAccounts, savedCashClosings] = await Promise.all([
        getBusinessProfile(user.tenantId),
        listUniversalCatalogCategories(user.tenantId),
        listUniversalCatalogItems(user.tenantId),
        listCustomFieldDefinitions(user.tenantId, 'CATALOG_ITEM'),
        listUniversalSuppliers(user.tenantId),
        listUniversalPurchaseOrders(user.tenantId),
        listUniversalSupplierPayments(user.tenantId),
        listUniversalExpenses(user.tenantId),
        listUniversalCashLedger(user.tenantId),
        listUniversalCashAccounts(user.tenantId),
        listUniversalCashClosings(user.tenantId),
      ]);
      setProfile(savedProfile);
      if (savedProfile) {
        setBusinessName(savedProfile.name);
        setBusinessCategory(savedProfile.customCategoryName || '');
        setTemplateId(savedProfile.templateId || 'GENERAL');
        setBusinessModel(savedProfile.businessModel);
        setItemKind(savedProfile.businessModel === 'SERVICE' ? 'SERVICE' : 'PRODUCT');
        setCurrency(savedProfile.currency);
        setVatPercent(String(savedProfile.vatRateBps / 100));
        setServicePercent(String(savedProfile.serviceChargeBps / 100));
      }
      setCategories(savedCategories);
      setItems(savedItems);
      setCustomFields(savedCustomFields);
      setSuppliers(savedSuppliers);
      setPurchaseOrders(savedPurchaseOrders);
      setSupplierPayments(savedSupplierPayments);
      setExpenses(savedExpenses);
      setCashLedger(savedCashLedger);
      setCashAccounts(savedCashAccounts);
      setCashClosings(savedCashClosings);
      setSelectedCashAccountId((current) => current || savedCashAccounts.find((account) => account.isActive)?.id || '');
      setPurchaseSupplierId((current) => current || savedSuppliers[0]?.id || '');
      setPurchaseLines((current) => current.map((line) => ({ ...line, itemId: line.itemId || savedItems.find((item) => item.kind === 'PRODUCT' && item.trackStock && item.isActive)?.id || '' })));
      setPaymentSupplierId((current) => current || savedSuppliers[0]?.id || '');
      setStatementSupplierId((current) => current || savedSuppliers[0]?.id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load business data.');
    } finally {
      setLoading(false);
    }
  }, [user?.tenantId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const currencyDigits = useMemo(() => { try { return getCurrencyFractionDigits(currency); } catch { return 2; } }, [currency]);
  const activeItems = useMemo(() => items.filter((item) => item.isActive), [items]);

  async function handleSaveBusiness(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.tenantId || !user.id) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const next: BusinessProfile = {
        id: 'primary',
        tenantId: user.tenantId,
        ownerUid: profile?.ownerUid || user.id,
        memberUids: profile?.memberUids?.length ? profile.memberUids : [user.id],
        name: businessName.trim(),
        categoryId: null,
        customCategoryName: businessCategory.trim(),
        templateId,
        businessModel,
        currency: currency.trim().toUpperCase(),
        timezone: profile?.timezone || 'Asia/Dhaka',
        vatRateBps: Math.round(Number(vatPercent || 0) * 100),
        serviceChargeBps: Math.round(Number(servicePercent || 0) * 100),
        enabledModules: profile?.enabledModules || ['BILLING', 'CUSTOMERS', 'EXPENSES', 'REPORTS', 'CATALOG'],
      };
      await saveBusinessProfile(next);
      setProfile(next);
      setNotice('Business profile saved securely to this workspace.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Business profile could not be saved.');
    } finally { setSaving(false); }
  }

  async function handleAddCustomField(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.tenantId || !user.id || !profile) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const options = customFieldType === 'SELECT' ? customFieldOptions.split(',').map((option) => option.trim()).filter(Boolean) : [];
      if (customFieldType === 'SELECT' && (options.length === 0 || options.length > 30)) throw new Error('Add between 1 and 30 comma-separated options.');
      const field: CustomFieldDefinition = {
        id: crypto.randomUUID(), tenantId: user.tenantId, ownerUid: profile.ownerUid,
        memberUids: profile.memberUids, entity: 'CATALOG_ITEM', label: customFieldLabel.trim(),
        fieldType: customFieldType, required: false, options, isActive: true,
      };
      await saveCustomFieldDefinition(field);
      setCustomFields((current) => [...current, field]);
      setCustomFieldLabel(''); setCustomFieldOptions('');
      setNotice('Custom field added to your catalog form.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Custom field could not be saved.');
    } finally { setSaving(false); }
  }

  async function handleAddItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.tenantId || !user.id) return;
    setSaving(true); setError(''); setNotice('');
    try {
      if (!profile) throw new Error('Save your business setup before adding catalog items.');
      if ((profile.businessModel === 'PRODUCT' && itemKind !== 'PRODUCT') || (profile.businessModel === 'SERVICE' && itemKind !== 'SERVICE')) throw new Error('This item type does not match your saved business model.');
      const attributes: Record<string, string | number | boolean | null> = {};
      for (const field of customFields) {
        const raw = customAttributes[field.id];
        if (field.required && (raw === undefined || raw === null || raw === '')) throw new Error(`${field.label} is required.`);
        if (raw === undefined || raw === null || raw === '') { attributes[field.id] = null; continue; }
        if (field.fieldType === 'NUMBER') {
          const numeric = Number(raw);
          if (!Number.isFinite(numeric)) throw new Error(`${field.label} must be a valid number.`);
          attributes[field.id] = numeric;
        } else if (field.fieldType === 'BOOLEAN') {
          attributes[field.id] = raw === true || raw === 'true';
        } else {
          attributes[field.id] = String(raw);
        }
      }
      let categoryId = itemCategory || null;
      if (newCategory.trim()) {
        const category: UniversalCatalogCategory = {
          id: crypto.randomUUID(), tenantId: user.tenantId, ownerUid: profile.ownerUid, memberUids: profile.memberUids,
          name: newCategory.trim(), description: '', sortOrder: categories.length, isActive: true,
        };
        await saveUniversalCatalogCategory(category);
        categoryId = category.id;
      }
      const price = toMinorCurrencyUnits(Number(itemPrice), currency);
      const cost = itemCost.trim() ? toMinorCurrencyUnits(Number(itemCost), currency) : null;
      const item: UniversalCatalogItem = {
        id: crypto.randomUUID(), tenantId: user.tenantId, ownerUid: profile.ownerUid, memberUids: profile.memberUids,
        kind: itemKind, categoryId, name: itemName.trim(), description: itemDescription.trim(), sku: '',
        unit: itemUnit.trim() || 'piece', sellingPriceMinor: price, costPriceMinor: cost,
        trackStock: itemKind === 'PRODUCT' && trackStock,
        currentStock: itemKind === 'PRODUCT' && trackStock ? Number(stock) : null,
        lowStockThreshold: itemKind === 'PRODUCT' && trackStock ? Number(lowStockThreshold) : null,
        customAttributes: attributes, isActive: true,
      };
      await saveUniversalCatalogItem(item);
      setItems((current) => [item, ...current]);
      if (newCategory.trim() && categoryId) {
        setCategories((current) => [...current, { id: categoryId!, tenantId: user.tenantId!, ownerUid: user.id, memberUids: [user.id], name: newCategory.trim(), description: '', sortOrder: current.length, isActive: true }]);
      }
      setItemName(''); setItemDescription(''); setItemPrice(''); setItemCost(''); setNewCategory(''); setStock('0'); setLowStockThreshold('5'); setCustomAttributes({});
      setNotice(itemKind === 'PRODUCT' ? 'Product added to your catalog.' : 'Service added to your catalog.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Catalog item could not be saved.');
    } finally { setSaving(false); }
  }


  async function handleCreateSupplier(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      await createUniversalSupplier({ name: supplierName.trim(), phone: supplierPhone.trim() });
      const next = user?.tenantId ? await listUniversalSuppliers(user.tenantId) : [];
      setSuppliers(next); if (next[0]) setPurchaseSupplierId(next[0].id);
      setSupplierName(''); setSupplierPhone(''); setNotice('Supplier saved to this workspace.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Supplier could not be saved.'); }
    finally { setSaving(false); }
  }

  async function handleCreatePurchase(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const items = purchaseLines.map((line) => {
        const item = activeItems.find((entry) => entry.id === line.itemId);
        const quantity = Number(line.quantity);
        const unitCostMinor = toMinorCurrencyUnits(Number(line.unitCost), currency);
        if (!item || item.kind !== 'PRODUCT' || !item.trackStock) throw new Error('Every purchase line must select an active stock-tracked product.');
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Every purchase line needs a positive quantity.');
        if (!line.unitCost.trim() || !Number.isSafeInteger(unitCostMinor) || unitCostMinor < 0) throw new Error('Enter a valid unit cost for every purchase line.');
        return { catalogItemId: item.id, quantity, unitCostMinor };
      });
      if (!purchaseSupplierId || items.length < 1 || items.length > 100) throw new Error('Choose a supplier and add at least one purchase item.');
      const created = await createUniversalPurchaseOrder({ supplierId: purchaseSupplierId, items });
      if (user?.tenantId) setPurchaseOrders(await listUniversalPurchaseOrders(user.tenantId));
      setPurchaseLines([{ rowId: crypto.randomUUID(), itemId: activeItems.find((item) => item.kind === 'PRODUCT' && item.trackStock)?.id || '', quantity: '1', unitCost: '' }]);
      setNotice(`Purchase order ${created.poNumber} created with ${items.length} item(s). Receive it when goods arrive to update stock.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Purchase order could not be created.'); }
    finally { setSaving(false); }
  }

  async function handleSupplierPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const amountMinor = toMinorCurrencyUnits(Number(paymentAmount), currency);
      const result = await createUniversalSupplierPayment({ supplierId: paymentSupplierId, accountId: selectedCashAccountId, amountMinor, idempotencyKey: paymentRequestKey, method: paymentMethod, reference: paymentReference.trim() });
      if (user?.tenantId) {
        const [nextSuppliers, nextOrders, nextPayments, nextLedger, nextAccounts] = await Promise.all([listUniversalSuppliers(user.tenantId), listUniversalPurchaseOrders(user.tenantId), listUniversalSupplierPayments(user.tenantId), listUniversalCashLedger(user.tenantId), listUniversalCashAccounts(user.tenantId)]);
        setSuppliers(nextSuppliers); setPurchaseOrders(nextOrders); setSupplierPayments(nextPayments); setCashLedger(nextLedger); setCashAccounts(nextAccounts);
      }
      setPaymentAmount(''); setPaymentReference(''); setPaymentRequestKey(crypto.randomUUID());
      setNotice(result.duplicate ? 'This payment was already recorded; no duplicate payment was created.' : `Supplier payment recorded: ${formatMinorCurrency(result.appliedMinor, currency)} applied to outstanding purchase orders.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Supplier payment could not be recorded.'); }
    finally { setSaving(false); }
  }

  async function handleCreateCashAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const result = await createUniversalCashAccount({
        name: cashAccountName.trim(), accountType: cashAccountType,
        openingBalanceMinor: toMinorCurrencyUnits(Number(cashOpeningBalance || 0), currency),
        idempotencyKey: cashAccountRequestKey,
      });
      if (user?.tenantId) {
        const [nextAccounts, nextLedger] = await Promise.all([listUniversalCashAccounts(user.tenantId), listUniversalCashLedger(user.tenantId)]);
        setCashAccounts(nextAccounts); setCashLedger(nextLedger);
        if (result.id) setSelectedCashAccountId(result.id);
      }
      setCashAccountName(''); setCashOpeningBalance(''); setCashAccountRequestKey(crypto.randomUUID());
      setNotice(result.duplicate ? 'This cash account was already created.' : 'Cash account created with its opening balance.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Cash account could not be created.'); }
    finally { setSaving(false); }
  }

  async function handleCashDayClose(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const result = await closeUniversalCashDay({
        accountId: selectedCashAccountId, businessDate: cashCloseDate,
        countedBalanceMinor: toMinorCurrencyUnits(Number(cashCountedBalance), currency),
        idempotencyKey: cashCloseRequestKey,
      });
      if (user?.tenantId) setCashClosings(await listUniversalCashClosings(user.tenantId));
      setCashCloseRequestKey(crypto.randomUUID());
      setNotice(`Daily close saved. Expected ${formatMinorCurrency(result.expectedBalanceMinor,currency)}; counted ${formatMinorCurrency(result.countedBalanceMinor,currency)}; variance ${formatMinorCurrency(result.varianceMinor,currency)}.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Daily closing could not be completed.'); }
    finally { setSaving(false); }
  }

  async function handleCreateExpense(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const result = await createUniversalExpense({
        title: expenseTitle.trim(), category: expenseCategory,
        amountMinor: toMinorCurrencyUnits(Number(expenseAmount), currency),
        method: expenseMethod, accountId: selectedCashAccountId, notes: expenseNotes.trim(), idempotencyKey: expenseRequestKey,
      });
      if (user?.tenantId) {
        const [nextExpenses, nextLedger] = await Promise.all([listUniversalExpenses(user.tenantId), listUniversalCashLedger(user.tenantId)]);
        setExpenses(nextExpenses); setCashLedger(nextLedger);
      }
      setExpenseTitle(''); setExpenseAmount(''); setExpenseNotes(''); setExpenseRequestKey(crypto.randomUUID());
      setNotice(result.duplicate ? 'This expense was already recorded; no duplicate cashbook entry was created.' : 'Expense recorded and cashbook updated.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Expense could not be recorded.'); }
    finally { setSaving(false); }
  }

  async function handlePurchaseAction(order: UniversalPurchaseOrder, action: 'receive' | 'return') {
    setSaving(true); setError(''); setNotice('');
    try {
      if (action === 'receive') await receiveUniversalPurchaseOrder(order.id);
      else await returnUniversalPurchaseOrder(order.id);
      if (user?.tenantId) {
        const [nextOrders, nextItems] = await Promise.all([listUniversalPurchaseOrders(user.tenantId), listUniversalCatalogItems(user.tenantId)]);
        setPurchaseOrders(nextOrders); setItems(nextItems);
      }
      setNotice(action === 'receive' ? `${order.poNumber} received. Stock ledger updated and any available supplier credit was applied automatically.` : `${order.poNumber} returned. Stock ledger reversed; any amount already paid is now supplier credit for future receipts.`);
    } catch (err) { setError(err instanceof Error ? err.message : `Purchase ${action} failed.`); }
    finally { setSaving(false); }
  }

  const cashOutflowMinor = cashLedger.filter((entry) => entry.direction === 'OUT').reduce((sum, entry) => sum + entry.amountMinor, 0);
  const supplierCashPaidMinor = cashLedger.filter((entry) => entry.entryType === 'SUPPLIER_PAYMENT').reduce((sum, entry) => sum + entry.amountMinor, 0);
  const operatingExpenseMinor = cashLedger.filter((entry) => entry.entryType === 'EXPENSE').reduce((sum, entry) => sum + entry.amountMinor, 0);
  const statementSupplier = suppliers.find((supplier) => supplier.id === statementSupplierId);
  const statementOrders = purchaseOrders.filter((order) => order.supplierId === statementSupplierId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const statementPayments = supplierPayments.filter((payment) => payment.supplierId === statementSupplierId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const statementPurchasedMinor = statementOrders.reduce((sum, order) => sum + order.totalMinor, 0);
  const statementPaidMinor = statementOrders.reduce((sum, order) => sum + (order.paidMinor || 0), 0);
  const statementDueMinor = statementOrders.reduce((sum, order) => sum + Math.max(0, order.totalMinor - (order.paidMinor || 0)), 0);
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300"><Settings2 className="h-3.5 w-3.5" /> Universal workspace</div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Business setup & catalog</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">Configure your business your way. Manage products, services, or both from one flexible workspace.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-xs font-semibold hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900"><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"><div className="flex items-center gap-2 text-xs text-neutral-500"><BriefcaseBusiness className="h-4 w-4" /> Business profile</div><div className="mt-2 text-lg font-bold">{profile ? 'Configured' : 'Not configured'}</div><div className="mt-1 text-[11px] text-neutral-500">Custom category · currency · tax</div></div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"><div className="flex items-center gap-2 text-xs text-neutral-500"><Boxes className="h-4 w-4" /> Catalog items</div><div className="mt-2 text-lg font-bold tabular-nums">{activeItems.length}</div><div className="mt-1 text-[11px] text-neutral-500">Products and services · {activeItems.filter((item) => item.trackStock && Number(item.currentStock||0) <= Number(item.lowStockThreshold||0)).length} low-stock alerts</div></div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"><div className="flex items-center gap-2 text-xs text-neutral-500"><Wrench className="h-4 w-4" /> Business model</div><div className="mt-2 text-lg font-bold">{profile?.businessModel || businessModel}</div><div className="mt-1 text-[11px] text-neutral-500">Locked after setup</div></div>
      </div>

      <div className="flex gap-2 border-b border-neutral-200 dark:border-neutral-800">
        <button type="button" onClick={() => { setPanel('business'); setError(''); setNotice(''); }} className={`border-b-2 px-3 py-3 text-sm font-semibold ${panel === 'business' ? 'border-violet-600 text-violet-700 dark:text-violet-300' : 'border-transparent text-neutral-500'}`}>Business setup</button>
        <button type="button" disabled={!profile} onClick={() => { setPanel('catalog'); setError(''); setNotice(''); }} className={`border-b-2 px-3 py-3 text-sm font-semibold ${panel === 'catalog' ? 'border-violet-600 text-violet-700 dark:text-violet-300' : 'border-transparent text-neutral-500'}`}>Universal catalog</button>
        <button type="button" disabled={!profile} onClick={() => { setPanel('purchases'); setError(''); setNotice(''); }} className={`border-b-2 px-3 py-3 text-sm font-semibold ${panel === 'purchases' ? 'border-violet-600 text-violet-700 dark:text-violet-300' : 'border-transparent text-neutral-500'}`}>Suppliers & purchases</button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">{error}</div>}
      {notice && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4 shrink-0" />{notice}</div>}

      {loading ? <div className="flex items-center gap-2 py-16 text-sm text-neutral-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading workspace data…</div> : panel === 'business' ? (
        <form onSubmit={(event) => void handleSaveBusiness(event)} className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 dark:border-neutral-800 dark:bg-neutral-900">
            <div><h2 className="font-display text-lg font-bold">Your business identity</h2><p className="mt-1 text-xs text-neutral-500">Choose a starting template. You can still customize your business category and model.</p></div>
            <Field label="Business name"><input className={inputClass} required maxLength={140} value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Your Business Name" /></Field>
            <Field label="Business template"><select className={inputClass} value={templateId} onChange={(e) => setTemplateId(e.target.value as BusinessTemplateId)}>{Object.values(BUSINESS_TEMPLATES).map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}</select><span className="mt-1 block text-[10px] text-neutral-500">{BUSINESS_TEMPLATES[templateId].description} Templates are setup presets; planned capabilities remain unavailable until implemented.</span></Field>
            <Field label="Business category (custom)"><input className={inputClass} value={businessCategory} onChange={(e) => setBusinessCategory(e.target.value)} maxLength={100} placeholder="e.g. Retail, consultancy, salon, repair shop…" /></Field>
            <div><span className={labelClass}>What do you sell?</span><div className="grid gap-2 sm:grid-cols-3">{([{value:'PRODUCT',title:'Products',desc:'Physical or digital goods'},{value:'SERVICE',title:'Services',desc:'Work, time or expertise'},{value:'HYBRID',title:'Both',desc:'Products and services'}] as const).map((option) => <button key={option.value} type="button" disabled={Boolean(profile)} onClick={() => { setBusinessModel(option.value); if (option.value === 'PRODUCT') setItemKind('PRODUCT'); if (option.value === 'SERVICE') setItemKind('SERVICE'); }} className={`rounded-xl border p-3 text-left transition ${businessModel === option.value ? 'border-violet-500 bg-violet-50 ring-1 ring-violet-200 dark:bg-violet-950/30 dark:ring-violet-900' : 'border-neutral-200 hover:border-neutral-300 dark:border-neutral-700'}`}><span className="block text-sm font-bold">{option.title}</span><span className="mt-1 block text-[11px] text-neutral-500">{option.desc}</span></button>)}</div></div>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Currency (ISO 4217)"><input className={inputClass} required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" value={currency} disabled={Boolean(profile)} onChange={(e) => setCurrency(e.target.value.toUpperCase())} placeholder="BDT" /><span className="mt-1 block text-[10px] text-neutral-500">Use a three-letter code, e.g. BDT, USD, EUR, JPY or BHD. Currency and business model lock after initial setup to protect historical amounts and catalog consistency.</span></Field><Field label="Timezone"><input className={inputClass} value="Asia/Dhaka" readOnly /></Field></div>
          </section>
          <section className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 dark:border-neutral-800 dark:bg-neutral-900">
            <div><h2 className="font-display text-lg font-bold">Tax & charges</h2><p className="mt-1 text-xs text-neutral-500">Set percentages to apply in billing workflows.</p></div>
            <Field label="VAT / tax rate (%)"><input className={inputClass} type="number" min="0" max="300" step="0.01" value={vatPercent} onChange={(e) => setVatPercent(e.target.value)} /></Field>
            <Field label="Service charge (%)"><input className={inputClass} type="number" min="0" max="300" step="0.01" value={servicePercent} onChange={(e) => setServicePercent(e.target.value)} /></Field>
            <div className="rounded-xl bg-neutral-50 p-4 text-xs leading-5 text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300">This setup saves your business profile, currency, and tax defaults. Universal catalog products and services are available to the POS counter; stock-tracked products use the inventory ledger for sale deductions and returned-stock reversals.</div>
            <button type="submit" disabled={saving || !businessName.trim()} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-violet-600 dark:hover:bg-violet-700"><Save className="h-4 w-4" />{saving ? 'Saving…' : 'Save business setup'}</button>
          </section>
        </form>
      ) : panel === 'catalog' ? (
        <div className="grid items-start gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <form onSubmit={(event) => void handleAddItem(event)} className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 dark:border-neutral-800 dark:bg-neutral-900">
            <div><h2 className="font-display text-lg font-bold">Add catalog item</h2><p className="mt-1 text-xs text-neutral-500">Create a product or service with a price and optional cost.</p></div>
            <div className="grid grid-cols-2 gap-2"><button type="button" disabled={businessModel === 'SERVICE'} onClick={() => { setItemKind('PRODUCT'); setTrackStock(false); }} className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${itemKind === 'PRODUCT' ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-300' : 'border-neutral-200 dark:border-neutral-700'}`}><Package className="mr-2 inline h-4 w-4" />Product</button><button type="button" disabled={businessModel === 'PRODUCT'} onClick={() => { setItemKind('SERVICE'); setTrackStock(false); }} className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${itemKind === 'SERVICE' ? 'border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-300' : 'border-neutral-200 dark:border-neutral-700'}`}><Wrench className="mr-2 inline h-4 w-4" />Service</button></div>
            <Field label="Name"><input className={inputClass} required maxLength={140} value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder={itemKind === 'PRODUCT' ? 'e.g. Wireless keyboard' : 'e.g. Consultation'} /></Field>
            <Field label="Description (optional)"><textarea className={inputClass} rows={2} maxLength={600} value={itemDescription} onChange={(e) => setItemDescription(e.target.value)} placeholder="Short details…" /></Field>
            <Field label="Category (optional)"><select className={inputClass} value={itemCategory} onChange={(e) => setItemCategory(e.target.value)}><option value="">No category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
            <Field label="Or create a new category"><input className={inputClass} value={newCategory} onChange={(e) => setNewCategory(e.target.value)} maxLength={100} placeholder="New category name" /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label={`Selling price (${currency})`}><input className={inputClass} type="number" required min="0" step={1 / (10 ** currencyDigits)} value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} /></Field><Field label={`Cost price (${currency})`}><input className={inputClass} type="number" min="0" step={1 / (10 ** currencyDigits)} value={itemCost} onChange={(e) => setItemCost(e.target.value)} /></Field></div>
            {customFields.length > 0 && <div className="space-y-3 rounded-xl border border-neutral-200 p-3 dark:border-neutral-800"><div><h3 className="text-xs font-bold">Custom details</h3><p className="mt-1 text-[10px] text-neutral-500">Optional fields defined for this business.</p></div>{customFields.map((field) => <Field key={field.id} label={field.label}>{field.fieldType === 'SELECT' ? <select className={inputClass} value={String(customAttributes[field.id] ?? '')} onChange={(e) => setCustomAttributes((current) => ({ ...current, [field.id]: e.target.value }))}><option value="">Choose…</option>{field.options.map((option) => <option key={option} value={option}>{option}</option>)}</select> : field.fieldType === 'BOOLEAN' ? <select className={inputClass} value={customAttributes[field.id] === true ? 'true' : customAttributes[field.id] === false ? 'false' : ''} onChange={(e) => setCustomAttributes((current) => ({ ...current, [field.id]: e.target.value }))}><option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option></select> : <input className={inputClass} type={field.fieldType === 'NUMBER' ? 'number' : field.fieldType === 'DATE' ? 'date' : 'text'} value={String(customAttributes[field.id] ?? '')} onChange={(e) => setCustomAttributes((current) => ({ ...current, [field.id]: e.target.value }))} />}</Field>)}</div>}
            <div className="grid grid-cols-2 gap-3"><Field label="Unit"><input className={inputClass} value={itemUnit} onChange={(e) => setItemUnit(e.target.value)} placeholder="piece, hour, visit…" /></Field>{itemKind === 'PRODUCT' && <Field label="Track stock"><select className={inputClass} value={trackStock ? 'yes' : 'no'} onChange={(e) => setTrackStock(e.target.value === 'yes')}><option value="no">No stock tracking</option><option value="yes">Track stock</option></select></Field>}</div>
            {itemKind === 'PRODUCT' && trackStock && <div className="grid grid-cols-2 gap-3"><Field label="Opening stock"><input className={inputClass} type="number" min="0" step="0.001" value={stock} onChange={(e) => setStock(e.target.value)} /></Field><Field label="Low-stock alert at"><input className={inputClass} type="number" min="0" step="0.001" value={lowStockThreshold} onChange={(e) => setLowStockThreshold(e.target.value)} /></Field></div>}
            <button type="submit" disabled={saving || !itemName.trim() || itemPrice === ''} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-violet-600 dark:hover:bg-violet-700"><CirclePlus className="h-4 w-4" />{saving ? 'Saving…' : 'Add to catalog'}</button>
          </form>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-display text-lg font-bold">Your catalog</h2><p className="mt-1 text-xs text-neutral-500">{activeItems.length} active items</p></div><span className="rounded-lg bg-neutral-100 px-2.5 py-1 text-[11px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">{currency}</span></div>
            {activeItems.length === 0 ? <div className="rounded-xl border border-dashed border-neutral-300 px-4 py-12 text-center dark:border-neutral-700"><Boxes className="mx-auto h-8 w-8 text-neutral-400" /><p className="mt-3 text-sm font-semibold">Your catalog is empty</p><p className="mt-1 text-xs text-neutral-500">Add your first product or service to get started.</p></div> : <div className="divide-y divide-neutral-100 dark:divide-neutral-800">{activeItems.map((item) => <div key={item.id} className="py-3"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><div className="truncate text-sm font-semibold">{item.name}</div><div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500"><span className="rounded-md bg-neutral-100 px-1.5 py-0.5 dark:bg-neutral-800">{item.kind}</span><span>{item.unit}</span>{item.trackStock && <span>Stock: {item.currentStock}</span>}{item.trackStock && Number(item.currentStock||0) <= Number(item.lowStockThreshold||0) && <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">Low stock</span>}</div></div><div className="shrink-0 text-right text-sm font-bold tabular-nums">{formatMinorCurrency(item.sellingPriceMinor, currency, undefined)}</div></div>{item.kind === 'PRODUCT' && item.trackStock && <UniversalStockAdjustment item={item} onUpdated={(stockValue) => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, currentStock: stockValue } : entry))} />}</div>)}</div>}
            <div className="mt-5 rounded-xl bg-violet-50 p-3 text-xs leading-5 text-violet-800 dark:bg-violet-950/30 dark:text-violet-200">Universal products and services are shared with the POS counter. Stock-tracked products deduct inventory at sale; refunds can restore returned quantities.</div>
            <div className="mt-6 border-t border-neutral-200 pt-5 dark:border-neutral-800">
              <div className="mb-3"><h3 className="text-sm font-bold">Custom item fields</h3><p className="mt-1 text-xs text-neutral-500">Add business-specific details such as colour, duration, size or warranty.</p></div>
              <form onSubmit={(event) => void handleAddCustomField(event)} className="space-y-3 rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/60">
                <Field label="Field name"><input className={inputClass} required maxLength={80} value={customFieldLabel} onChange={(e) => setCustomFieldLabel(e.target.value)} placeholder="e.g. Warranty period" /></Field>
                <Field label="Field type"><select className={inputClass} value={customFieldType} onChange={(e) => setCustomFieldType(e.target.value as CustomFieldType)}><option value="TEXT">Text</option><option value="NUMBER">Number</option><option value="BOOLEAN">Yes / No</option><option value="DATE">Date</option><option value="SELECT">Dropdown</option></select></Field>
                {customFieldType === 'SELECT' && <Field label="Dropdown options (comma-separated)"><input className={inputClass} required value={customFieldOptions} onChange={(e) => setCustomFieldOptions(e.target.value)} placeholder="Small, Medium, Large" /></Field>}
                <button type="submit" disabled={saving || !customFieldLabel.trim()} className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900"><CirclePlus className="h-3.5 w-3.5" />{saving ? 'Saving…' : 'Add custom field'}</button>
              </form>
              {customFields.length > 0 && <div className="mt-3 space-y-2">{customFields.map((field) => <div key={field.id} className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2 dark:border-neutral-800"><span className="text-xs font-medium">{field.label}</span><span className="text-[10px] uppercase text-neutral-500">{field.fieldType}</span></div>)}</div>}
            </div>
          </section>
        </div>

      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <form onSubmit={(event) => void handleCreateSupplier(event)} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
              <div><h2 className="font-display text-lg font-bold">Add supplier</h2><p className="mt-1 text-xs text-neutral-500">Create a workspace supplier record for purchasing.</p></div>
              <Field label="Supplier name"><input className={inputClass} required maxLength={120} value={supplierName} onChange={(event) => setSupplierName(event.target.value)} placeholder="Supplier or vendor name" /></Field>
              <Field label="Phone (optional)"><input className={inputClass} maxLength={40} value={supplierPhone} onChange={(event) => setSupplierPhone(event.target.value)} placeholder="Contact number" /></Field>
              <button type="submit" disabled={saving || !supplierName.trim()} className="rounded-xl bg-neutral-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-violet-600">{saving ? 'Saving…' : 'Save supplier'}</button>
            </form>
            <form onSubmit={(event) => void handleCreatePurchase(event)} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
              <div><h2 className="font-display text-lg font-bold">Create multi-item purchase</h2><p className="mt-1 text-xs text-neutral-500">Add up to 100 stock-tracked products to one supplier purchase order.</p></div>
              <Field label="Supplier"><select className={inputClass} required value={purchaseSupplierId} onChange={(event) => setPurchaseSupplierId(event.target.value)}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></Field>
              <div className="space-y-3">{purchaseLines.map((line, index) => <div key={line.rowId} className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-700">
                <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold">Item {index + 1}</span>{purchaseLines.length > 1 && <button type="button" onClick={() => setPurchaseLines((current) => current.filter((entry) => entry.rowId !== line.rowId))} className="text-xs font-semibold text-red-600">Remove</button>}</div>
                <Field label="Stock-tracked product"><select className={inputClass} required value={line.itemId} onChange={(event) => setPurchaseLines((current) => current.map((entry) => entry.rowId === line.rowId ? { ...entry, itemId: event.target.value } : entry))}><option value="">Select product</option>{activeItems.filter((item) => item.kind === 'PRODUCT' && item.trackStock).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.unit} · Stock {item.currentStock}</option>)}</select></Field>
                <div className="mt-2 grid grid-cols-2 gap-3"><Field label="Quantity"><input className={inputClass} required type="number" min="0.000001" step="0.000001" value={line.quantity} onChange={(event) => setPurchaseLines((current) => current.map((entry) => entry.rowId === line.rowId ? { ...entry, quantity: event.target.value } : entry))} /></Field><Field label={`Unit cost (${currency})`}><input className={inputClass} required type="number" min="0" step={1 / (10 ** currencyDigits)} value={line.unitCost} onChange={(event) => setPurchaseLines((current) => current.map((entry) => entry.rowId === line.rowId ? { ...entry, unitCost: event.target.value } : entry))} /></Field></div>
              </div>)}</div>
              <button type="button" disabled={purchaseLines.length >= 100} onClick={() => setPurchaseLines((current) => [...current, { rowId: crypto.randomUUID(), itemId: '', quantity: '1', unitCost: '' }])} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-neutral-700">+ Add another item</button>
              <button type="submit" disabled={saving || !suppliers.length || !purchaseLines.length || purchaseLines.some((line) => !line.itemId || !line.quantity || !line.unitCost)} className="block w-full rounded-xl bg-neutral-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-violet-600">{saving ? 'Saving…' : 'Create purchase order'}</button>
            </form>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <form onSubmit={(event) => void handleSupplierPayment(event)} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
              <div><h2 className="font-display text-lg font-bold">Record supplier payment</h2><p className="mt-1 text-xs text-neutral-500">Payment is allocated to received purchase orders, oldest first.</p></div>
              <Field label="Supplier"><select className={inputClass} required value={paymentSupplierId} onChange={(event) => setPaymentSupplierId(event.target.value)}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} · Due {formatMinorCurrency(supplier.outstandingBalanceMinor || 0, currency)}</option>)}</select></Field>
              <Field label="Paid from account"><select className={inputClass} required value={selectedCashAccountId} onChange={(event) => setSelectedCashAccountId(event.target.value)}><option value="">Select cash/bank account</option>{cashAccounts.filter((account) => account.isActive).map((account) => <option key={account.id} value={account.id}>{account.name} · {account.accountType}</option>)}</select></Field>
              <Field label={`Payment amount (${currency})`}><input className={inputClass} required type="number" min={1 / (10 ** currencyDigits)} step={1 / (10 ** currencyDigits)} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></Field>
              <div className="grid grid-cols-2 gap-3"><Field label="Payment method"><select className={inputClass} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="MOBILE_BANKING">Mobile banking</option><option value="CARD">Card</option><option value="OTHER">Other</option></select></Field><Field label="Reference (optional)"><input className={inputClass} maxLength={120} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Txn / receipt no." /></Field></div>
              <button type="submit" disabled={saving || !paymentSupplierId || !selectedCashAccountId || !paymentAmount || !(suppliers.find((supplier) => supplier.id === paymentSupplierId)?.outstandingBalanceMinor || 0)} className="rounded-xl bg-neutral-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-violet-600">{saving ? 'Saving…' : 'Record payment'}</button>
            </form>
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900"><h2 className="font-display text-lg font-bold">Supplier balances</h2><div className="mt-3 space-y-2">{suppliers.length === 0 ? <p className="text-sm text-neutral-500">No suppliers added yet.</p> : suppliers.map((supplier) => <div key={supplier.id} className="flex items-center justify-between gap-3 rounded-lg border border-neutral-100 px-3 py-2 dark:border-neutral-800"><span className="text-sm font-medium">{supplier.name}</span><span className="text-sm font-semibold tabular-nums">{formatMinorCurrency(supplier.outstandingBalanceMinor || 0, currency)}</span></div>)}</div></section>
          </div>
          <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <div><h2 className="font-display text-lg font-bold">Expense & cashbook</h2><p className="mt-1 text-xs text-neutral-500">Supplier payments and operating expenses are posted once to the workspace cash ledger. Receiving stock creates a payable, not a cash outflow.</p></div>
            <div className="grid gap-4 lg:grid-cols-2">
              <form onSubmit={(event) => void handleCreateCashAccount(event)} className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-700">
                <h3 className="text-sm font-semibold">Add cash / bank account</h3>
                <Field label="Account name"><input className={inputClass} required maxLength={100} value={cashAccountName} onChange={(event) => setCashAccountName(event.target.value)} placeholder="Main cash drawer / Bank account" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Account type"><select className={inputClass} value={cashAccountType} onChange={(event) => setCashAccountType(event.target.value as 'CASH' | 'BANK' | 'MOBILE_WALLET')}><option value="CASH">Cash</option><option value="BANK">Bank</option><option value="MOBILE_WALLET">Mobile wallet</option></select></Field>
                  <Field label={`Opening balance (${currency})`}><input className={inputClass} type="number" min="0" step={1/(10**currencyDigits)} value={cashOpeningBalance} onChange={(event) => setCashOpeningBalance(event.target.value)} /></Field>
                </div>
                <button type="submit" disabled={saving || !cashAccountName.trim()} className="rounded-xl bg-neutral-950 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-violet-600">Create account</button>
              </form>
              <form onSubmit={(event) => void handleCashDayClose(event)} className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-700">
                <h3 className="text-sm font-semibold">Daily closing & reconciliation</h3>
                <Field label="Account"><select className={inputClass} required value={selectedCashAccountId} onChange={(event) => setSelectedCashAccountId(event.target.value)}><option value="">Select account</option>{cashAccounts.filter((account) => account.isActive).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></Field>
                <Field label="Business date"><input className={inputClass} type="date" required value={cashCloseDate} onChange={(event) => setCashCloseDate(event.target.value)} /></Field>
                <Field label={`Counted closing balance (${currency})`}><input className={inputClass} type="number" min="0" step={1/(10**currencyDigits)} required value={cashCountedBalance} onChange={(event) => setCashCountedBalance(event.target.value)} /></Field>
                <button type="submit" disabled={saving || !selectedCashAccountId || !cashCountedBalance} className="rounded-xl bg-neutral-950 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-violet-600">Close day & compare balance</button>
              </form>
            </div>
            <div className="space-y-2"><h3 className="text-sm font-semibold">Cash & bank accounts</h3>{cashAccounts.length===0 ? <p className="text-xs text-neutral-500">Create an account to begin recording account-linked cash movements.</p> : cashAccounts.map((account) => {
              const movement = cashLedger.filter((entry) => entry.accountId===account.id && entry.entryType!=='OPENING_BALANCE');
              const balance = account.openingBalanceMinor + movement.reduce((sum,entry)=>sum+(entry.direction==='IN'?entry.amountMinor:-entry.amountMinor),0);
              return <div key={account.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-100 px-3 py-2 dark:border-neutral-800"><div><div className="text-sm font-medium">{account.name}</div><div className="text-[11px] text-neutral-500">{account.accountType} · Opening {formatMinorCurrency(account.openingBalanceMinor,currency)}</div></div><div className="text-sm font-semibold tabular-nums">{formatMinorCurrency(balance,currency)}</div></div>;
            })}</div>
            <div className="space-y-2"><h3 className="text-sm font-semibold">Recent daily closings</h3>{cashClosings.length===0 ? <p className="text-xs text-neutral-500">No daily closing recorded yet.</p> : [...cashClosings].sort((a,b)=>b.businessDate.localeCompare(a.businessDate)).slice(0,10).map((close)=><div key={close.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-100 px-3 py-2 dark:border-neutral-800"><div><div className="text-sm font-medium">{close.accountName} · {close.businessDate}</div><div className="text-[11px] text-neutral-500">Expected {formatMinorCurrency(close.expectedBalanceMinor,currency)} · Counted {formatMinorCurrency(close.countedBalanceMinor,currency)}</div></div><span className={`text-sm font-semibold tabular-nums ${close.varianceMinor===0?'text-emerald-600':'text-amber-600'}`}>Variance {formatMinorCurrency(close.varianceMinor,currency)}</span></div>)}</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800"><div className="text-xs text-neutral-500">Total cash outflow</div><div className="mt-1 text-lg font-bold tabular-nums">{formatMinorCurrency(cashOutflowMinor,currency)}</div></div>
              <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800"><div className="text-xs text-neutral-500">Supplier payments</div><div className="mt-1 text-lg font-bold tabular-nums">{formatMinorCurrency(supplierCashPaidMinor,currency)}</div></div>
              <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800"><div className="text-xs text-neutral-500">Operating expenses</div><div className="mt-1 text-lg font-bold tabular-nums">{formatMinorCurrency(operatingExpenseMinor,currency)}</div></div>
            </div>
            <form onSubmit={(event) => void handleCreateExpense(event)} className="grid gap-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-700 sm:grid-cols-2">
              <Field label="Expense title"><input className={inputClass} required maxLength={160} value={expenseTitle} onChange={(event) => setExpenseTitle(event.target.value)} placeholder="Rent, utilities, delivery…" /></Field>
              <Field label="Amount"><input className={inputClass} required type="number" min={1/(10**currencyDigits)} step={1/(10**currencyDigits)} value={expenseAmount} onChange={(event) => setExpenseAmount(event.target.value)} /></Field>
              <Field label="Paid from account"><select className={inputClass} required value={selectedCashAccountId} onChange={(event) => setSelectedCashAccountId(event.target.value)}><option value="">Select cash/bank account</option>{cashAccounts.filter((account) => account.isActive).map((account) => <option key={account.id} value={account.id}>{account.name} · {account.accountType}</option>)}</select></Field>
              <Field label="Category"><select className={inputClass} value={expenseCategory} onChange={(event) => setExpenseCategory(event.target.value)}><option value="OPERATING">Operating</option><option value="RENT">Rent</option><option value="UTILITIES">Utilities</option><option value="PAYROLL">Payroll</option><option value="TRANSPORT">Transport</option><option value="MARKETING">Marketing</option><option value="OTHER">Other</option></select></Field>
              <Field label="Paid from"><select className={inputClass} value={expenseMethod} onChange={(event) => setExpenseMethod(event.target.value)}><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="MOBILE_BANKING">Mobile banking</option><option value="CARD">Card</option><option value="OTHER">Other</option></select></Field>
              <div className="sm:col-span-2"><Field label="Notes (optional)"><input className={inputClass} maxLength={500} value={expenseNotes} onChange={(event) => setExpenseNotes(event.target.value)} placeholder="Reference or short note" /></Field></div>
              <button type="submit" disabled={saving || !expenseTitle.trim() || !expenseAmount || !selectedCashAccountId} className="rounded-xl bg-neutral-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-violet-600 sm:col-span-2">{saving ? 'Saving…' : 'Record expense & cash outflow'}</button>
            </form>
            <div><h3 className="mb-2 text-sm font-semibold">Cashbook entries <span className="font-normal text-neutral-500">({cashLedger.length})</span></h3>{cashLedger.length===0 ? <p className="text-xs text-neutral-500">No cashbook entries recorded yet.</p> : <div className="divide-y divide-neutral-100 dark:divide-neutral-800">{[...cashLedger].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,30).map((entry)=><div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-2"><div><div className="text-sm font-medium">{entry.description}</div><div className="mt-1 text-xs text-neutral-500">{entry.entryType==='SUPPLIER_PAYMENT'?'Supplier payment':entry.entryType==='EXPENSE'?'Expense':entry.entryType==='OPENING_BALANCE'?'Opening balance':'Cash reconciliation'} · {entry.method} · {new Date(entry.createdAt).toLocaleString()}</div></div><span className="text-sm font-semibold tabular-nums">{entry.direction==='OUT'?'−':''}{formatMinorCurrency(entry.amountMinor,currency)}</span></div>)}</div>}</div>
            <p className="text-[11px] leading-5 text-neutral-500">This is a cashbook, not a full double-entry general ledger. Purchases received on credit affect supplier payable balances; only recorded payments and expenses affect cash outflow.</p>
          </section>
          <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-lg font-bold">Supplier statement & purchase analytics</h2><p className="mt-1 text-xs text-neutral-500">Workspace-scoped purchase, payment and balance summary.</p></div><select aria-label="Supplier statement" className={inputClass + " max-w-xs"} value={statementSupplierId} onChange={(event) => setStatementSupplierId(event.target.value)}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></div>
            {!statementSupplier ? <p className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">Select a supplier to view its statement.</p> : <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800"><div className="text-xs text-neutral-500">Purchase total</div><div className="mt-1 text-lg font-bold tabular-nums">{formatMinorCurrency(statementPurchasedMinor,currency)}</div></div>
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800"><div className="text-xs text-neutral-500">Paid against orders</div><div className="mt-1 text-lg font-bold tabular-nums">{formatMinorCurrency(statementPaidMinor,currency)}</div></div>
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800"><div className="text-xs text-neutral-500">Outstanding on orders</div><div className="mt-1 text-lg font-bold tabular-nums">{formatMinorCurrency(statementDueMinor,currency)}</div></div>
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800"><div className="text-xs text-neutral-500">Return credit balance</div><div className="mt-1 text-lg font-bold tabular-nums">{formatMinorCurrency(statementSupplier.creditBalanceMinor || 0,currency)}</div></div>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <div><h3 className="mb-2 text-sm font-semibold">Purchase order statement <span className="font-normal text-neutral-500">({statementOrders.length})</span></h3>{statementOrders.length===0 ? <p className="text-xs text-neutral-500">No purchase orders for this supplier.</p> : <div className="divide-y divide-neutral-100 dark:divide-neutral-800">{statementOrders.map((order) => <div key={order.id} className="py-2"><div className="flex items-center justify-between gap-2 text-sm"><span className="font-medium">{order.poNumber}</span><span className="font-semibold tabular-nums">{formatMinorCurrency(order.totalMinor,currency)}</span></div><div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-neutral-500"><span>{new Date(order.createdAt).toLocaleDateString()} · {order.status}</span><span>Paid {formatMinorCurrency(order.paidMinor || 0,currency)} · Due {formatMinorCurrency(Math.max(0,order.totalMinor-(order.paidMinor||0)),currency)}</span></div></div>)}</div>}</div>
                <div><h3 className="mb-2 text-sm font-semibold">Payment statement <span className="font-normal text-neutral-500">({statementPayments.length})</span></h3>{statementPayments.length===0 ? <p className="text-xs text-neutral-500">No payments for this supplier.</p> : <div className="divide-y divide-neutral-100 dark:divide-neutral-800">{statementPayments.map((payment) => <div key={payment.id} className="py-2"><div className="flex items-center justify-between gap-2 text-sm"><span className="font-medium">{payment.method}{payment.reference ? ` · ${payment.reference}` : ''}</span><span className="font-semibold tabular-nums">{formatMinorCurrency(payment.amountMinor,currency)}</span></div><div className="mt-1 text-xs text-neutral-500">{new Date(payment.createdAt).toLocaleString()}</div><div className="mt-1 text-xs text-neutral-500">Applied to {payment.allocations.map((allocation) => allocation.poNumber).join(', ')}</div></div>)}</div>}</div>
              </div>
            </>}
          </section>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-lg font-bold">Supplier payment history</h2><span className="text-xs text-neutral-500">{supplierPayments.length} payments</span></div>
            {supplierPayments.length === 0 ? <p className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">No supplier payments recorded yet.</p> : <div className="divide-y divide-neutral-100 dark:divide-neutral-800">{[...supplierPayments].sort((a,b) => b.createdAt.localeCompare(a.createdAt)).map((payment) => <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><div className="text-sm font-semibold">{payment.supplierName} · {payment.method}</div><div className="mt-1 text-xs text-neutral-500">{new Date(payment.createdAt).toLocaleString()} {payment.reference ? `· Ref: ${payment.reference}` : ''}</div><div className="mt-1 text-xs text-neutral-500">Allocated: {payment.allocations.map((allocation) => `${allocation.poNumber} ${formatMinorCurrency(allocation.amountMinor,currency)}`).join(', ')}</div></div><span className="text-sm font-bold tabular-nums">{formatMinorCurrency(payment.amountMinor,currency)}</span></div>)}</div>}
          </section>
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="font-display text-lg font-bold">Purchase orders</h2><p className="mt-1 text-xs text-neutral-500">Receive goods to increase stock; return received goods to reverse stock.</p></div><span className="text-xs text-neutral-500">{purchaseOrders.length} orders</span></div>
            {purchaseOrders.length === 0 ? <p className="rounded-xl border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500 dark:border-neutral-700">No purchase orders yet.</p> : <div className="divide-y divide-neutral-100 dark:divide-neutral-800">{purchaseOrders.map((order) => <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><div className="text-sm font-semibold">{order.poNumber} · {order.supplierName}</div><div className="mt-1 text-xs text-neutral-500">{order.items.map((item) => `${item.ingredientName} · ${item.quantity} ${item.unit}`).join(', ')}</div><div className="mt-1 text-xs font-semibold">Total {formatMinorCurrency(order.totalMinor, currency)} · Paid {formatMinorCurrency(order.paidMinor || 0, currency)} · Due {formatMinorCurrency(Math.max(0, order.totalMinor - (order.paidMinor || 0)), currency)} <span className="ml-2 font-normal text-neutral-500">{order.status}</span></div></div><div className="flex gap-2">{order.status === 'ORDERED' && <button type="button" disabled={saving} onClick={() => void handlePurchaseAction(order, 'receive')} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Receive stock</button>}{order.status === 'RECEIVED' && <button type="button" disabled={saving} onClick={() => void handlePurchaseAction(order, 'return')} className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-neutral-700">Return</button>}</div></div>)}</div>}
          </section>
          <section className="rounded-xl bg-neutral-50 p-4 text-xs leading-5 text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300">Receiving a purchase order writes a stock-in movement to the universal inventory ledger and updates the POS product mirror. Services and non-stock products are excluded from this stock workflow.</section>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 text-[11px] text-neutral-400"><span>BUGICHUGI POS · Universal Business Platform · Stage 2</span><span className="inline-flex items-center gap-1">Continue setup <ArrowRight className="h-3 w-3" /></span></div>
    </main>
  );
}
