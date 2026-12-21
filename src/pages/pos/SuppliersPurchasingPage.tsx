import React, { useMemo, useState } from 'react';
import { Plus, Search, PackageCheck, Banknote, X, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { apiRequest } from '../../services/api';
import { bdtToMinor, formatBDT, minorToBdt } from '../../utils/money';
import type { PurchaseOrder, Supplier } from '../../types/domain';

interface PoDraftLine {
  itemType: 'INGREDIENT' | 'CATALOG_ITEM';
  itemId: string;
  quantity: string;
  unitCostBdt: string;
}

export function SuppliersPurchasingPage() {
  const { suppliers, purchaseOrders, ingredients, products, refreshData } = usePos();
  const purchasableProducts = products.filter((product) => product.sourceUniversalCatalog === true && product.trackStock === true && !product.isArchived);
  const [search, setSearch] = useState('');
  const [poStatusFilter, setPoStatusFilter] = useState<'ALL' | PurchaseOrder['status']>('ALL');
  const [supModal, setSupModal] = useState(false);
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [poModal, setPoModal] = useState(false);
  const [payTarget, setPayTarget] = useState<Supplier | null>(null);
  const [payAmountBdt, setPayAmountBdt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [supForm, setSupForm] = useState({ name: '', contactPerson: '', phone: '+880 ', email: '', address: '' });
  const [poSupplierId, setPoSupplierId] = useState(suppliers[0]?.id || '');
  const [poLines, setPoLines] = useState<PoDraftLine[]>([]);

  const openAddSupplier = () => {
    setEditingSupplierId(null);
    setSupForm({ name: '', contactPerson: '', phone: '+880 ', email: '', address: '' });
    setSupModal(true);
  };

  const openEditSupplier = (supplier: Supplier) => {
    setEditingSupplierId(supplier.id);
    setSupForm({
      name: supplier.name,
      contactPerson: supplier.contactPerson,
      phone: supplier.phone,
      email: supplier.email || '',
      address: supplier.address || '',
    });
    setSupModal(true);
  };

  const openPoModal = () => {
    setStatusMessage(null);
    if (suppliers.length === 0 || (ingredients.length === 0 && purchasableProducts.length === 0)) {
      setStatusMessage({type:'err',text:'Add a supplier and at least one ingredient or stock-tracked universal catalog product before creating a Purchase Order.'});
      return;
    }
    const firstIng=ingredients[0];
    const firstProduct=purchasableProducts[0];
    const firstLine:PoDraftLine=firstIng
      ? {itemType:'INGREDIENT',itemId:firstIng.id,quantity:'20',unitCostBdt:String(Math.max(1,minorToBdt(firstIng.costPerUnitMinor)))}
      : {itemType:'CATALOG_ITEM',itemId:firstProduct.id,quantity:'1',unitCostBdt:String(Math.max(1,minorToBdt(firstProduct.costPriceMinor || 0)))};
    setPoSupplierId((prev) => (prev && suppliers.some((s) => s.id === prev) ? prev : suppliers[0].id));
    setPoLines([firstLine]);
    setPoModal(true);
  };

  const openPayModal = (supplier: Supplier) => {
    setPayTarget(supplier);
    setPayAmountBdt(String(minorToBdt(supplier.outstandingBalanceMinor)));
  };

  const poDraftTotalMinor = poLines.reduce(
    (sum, line) => sum + Math.round((Number(line.quantity) || 0) * bdtToMinor(Number(line.unitCostBdt) || 0)),
    0
  );

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setStatusMessage(null);
    try {
      if (editingSupplierId) {
        await apiRequest(`/pos/suppliers/${editingSupplierId}`, { method: 'PATCH', body: JSON.stringify(supForm) });
        setStatusMessage({ type: 'ok', text: `Updated supplier "${supForm.name}".` });
      } else {
        await apiRequest('/pos/suppliers', { method: 'POST', body: JSON.stringify(supForm) });
        setStatusMessage({ type: 'ok', text: `Added supplier "${supForm.name}".` });
      }
      setSupModal(false);
      setEditingSupplierId(null);
      setSupForm({ name: '', contactPerson: '', phone: '+880 ', email: '', address: '' });
      await refreshData();
    } catch (err) {
      setStatusMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save supplier.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setStatusMessage(null);
    const supId = poSupplierId || suppliers[0]?.id;
    const validItems = poLines.map((line) => {
      const qty=Number(line.quantity)||0;
      if(qty<=0)return null;
      const unitCostMinor=bdtToMinor(Number(line.unitCostBdt)||0);
      if(line.itemType==='INGREDIENT'){
        const ingredient=ingredients.find((item)=>item.id===line.itemId);
        return ingredient?{ingredientId:ingredient.id,ingredientName:ingredient.name,unit:ingredient.unit,quantity:qty,unitCostMinor}:null;
      }
      const product=purchasableProducts.find((item)=>item.id===line.itemId);
      return product?{catalogItemId:product.id,catalogItemName:product.name,unit:product.unit||'piece',quantity:qty,unitCostMinor}:null;
    }).filter((item):item is NonNullable<typeof item>=>Boolean(item));

    if (!supId || validItems.length === 0) {
      setStatusMessage({ type: 'err', text: 'Select a valid supplier and at least one stock item with quantity > 0.' });
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/pos/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: supId,
          items: validItems,
        }),
      });
      setPoModal(false);
      setStatusMessage({ type: 'ok', text: `Purchase order issued with ${validItems.length} item line${validItems.length > 1 ? 's' : ''}.` });
      await refreshData();
    } catch (err) {
      setStatusMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to create purchase order.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceivePo = async (poId: string) => {
    if (submitting) return;
    setSubmitting(true);
    setStatusMessage(null);
    try {
      await apiRequest(`/pos/purchase-orders/${poId}/receive`, { method: 'POST' });
      setStatusMessage({ type: 'ok', text: 'Goods received and linked stock balances updated.' });
      await refreshData();
    } catch (err) {
      setStatusMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to receive goods.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnPo = async (poId: string) => {
    if (submitting) return;
    setSubmitting(true);
    setStatusMessage(null);
    try {
      await apiRequest(`/pos/purchase-orders/${poId}/return`, { method: 'POST' });
      setStatusMessage({ type: 'ok', text: 'Purchase return recorded; stock and supplier balance adjusted.' });
      await refreshData();
    } catch (err) {
      setStatusMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to record purchase return.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaySupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || submitting) return;
    const payMinor = Math.min(payTarget.outstandingBalanceMinor, Math.max(0, bdtToMinor(Number(payAmountBdt) || 0)));
    if (payMinor <= 0) return;
    setSubmitting(true);
    setStatusMessage(null);
    try {
      await apiRequest(`/pos/suppliers/${payTarget.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({ amountMinor: payMinor }),
      });
      setStatusMessage({ type: 'ok', text: `Recorded payment of ${formatBDT(payMinor)} to ${payTarget.name}.` });
      setPayTarget(null);
      await refreshData();
    } catch (err) {
      setStatusMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to record supplier payment.' });
    } finally {
      setSubmitting(false);
    }
  };

  const purchaseSummary = useMemo(() => {
    let receivedMinor = 0;
    let orderedMinor = 0;
    let returnedMinor = 0;
    for (const po of purchaseOrders) {
      if (po.status === 'RECEIVED') receivedMinor += po.totalMinor;
      else if (po.status === 'ORDERED') orderedMinor += po.totalMinor;
      else if (po.status === 'RETURNED') returnedMinor += po.totalMinor;
    }
    const outstandingMinor = suppliers.reduce((sum, s) => sum + s.outstandingBalanceMinor, 0);
    return { receivedMinor, orderedMinor, returnedMinor, outstandingMinor };
  }, [purchaseOrders, suppliers]);

  const filteredSuppliers = suppliers.filter((s) =>
    search.trim()
      ? s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.contactPerson.toLowerCase().includes(search.toLowerCase()) ||
        s.phone.toLowerCase().includes(search.toLowerCase())
      : true
  );

  const filteredPos = purchaseOrders
    .filter((po) => (poStatusFilter === 'ALL' ? true : po.status === poStatusFilter))
    .filter((po) =>
      search.trim()
        ? po.poNumber.toLowerCase().includes(search.toLowerCase()) ||
          po.supplierName.toLowerCase().includes(search.toLowerCase())
        : true
    );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Suppliers &amp; Purchasing</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Inventory stock updates strictly when goods are received or returned on Purchase Orders.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={openAddSupplier} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <Plus className="w-3.5 h-3.5" /> Add Supplier
          </button>
          <button type="button" onClick={openPoModal} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700">
            <Plus className="w-3.5 h-3.5" /> New Purchase Order
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs font-medium border ${
            statusMessage.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Purchase Reports Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">Received Purchases</div>
          <div className="font-mono text-xl font-bold tabular-nums mt-1">{formatBDT(purchaseSummary.receivedMinor)}</div>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">Open Orders</div>
          <div className="font-mono text-xl font-bold tabular-nums mt-1">{formatBDT(purchaseSummary.orderedMinor)}</div>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">Purchase Returns</div>
          <div className="font-mono text-xl font-bold tabular-nums mt-1">{formatBDT(purchaseSummary.returnedMinor)}</div>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">Supplier Payables</div>
          <div className="font-mono text-xl font-bold tabular-nums mt-1 text-amber-700 dark:text-amber-400">{formatBDT(purchaseSummary.outstandingMinor)}</div>
        </div>
      </div>

      <div className="relative max-w-xs">
        <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input type="text" placeholder="Search suppliers or PO #..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm" />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {filteredSuppliers.length === 0 ? (
          <div className="md:col-span-2 p-8 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-center text-xs text-neutral-500">
            {suppliers.length === 0
              ? 'No suppliers added yet. Click "Add Supplier" to register your vendors.'
              : 'No suppliers match your search.'}
          </div>
        ) : (
          filteredSuppliers.map((s) => (
            <div key={s.id} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display font-semibold text-base">{s.name}</h3>
                  <div className="text-xs text-neutral-500 mt-0.5">{s.contactPerson} · {s.phone}</div>
                  {s.email && <div className="text-xs text-neutral-500 mt-0.5">{s.email}</div>}
                  <div className="text-xs text-neutral-500 mt-0.5">{s.address}</div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-neutral-500">Outstanding</div>
                  <div className="font-mono font-bold text-sm tabular-nums text-amber-700 dark:text-amber-400">{formatBDT(s.outstandingBalanceMinor)}</div>
                </div>
              </div>
              <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openEditSupplier(s)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit Supplier
                </button>
                {s.outstandingBalanceMinor > 0 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => openPayModal(s)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50"
                  >
                    <Banknote className="w-3.5 h-3.5" /> Record Payment
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <span className="font-display font-semibold text-sm">Purchase Orders, Goods Receiving &amp; Returns</span>
          <select
            aria-label="Filter PO status"
            value={poStatusFilter}
            onChange={(e) => setPoStatusFilter(e.target.value as 'ALL' | PurchaseOrder['status'])}
            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="ORDERED">Ordered</option>
            <option value="RECEIVED">Received</option>
            <option value="RETURNED">Returned</option>
          </select>
        </div>
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
            <tr>
              <th className="py-3 px-4">PO #</th>
              <th className="py-3 px-4">Supplier</th>
              <th className="py-3 px-4">Items</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Total</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
            {filteredPos.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 px-4 text-center text-neutral-500">
                  {purchaseOrders.length === 0
                    ? 'No purchase orders issued yet. Click "New Purchase Order" after adding ingredients and suppliers.'
                    : 'No purchase orders match your filter.'}
                </td>
              </tr>
            ) : (
              filteredPos.map((po) => (
                <tr key={po.id}>
                  <td className="py-3 px-4 font-mono font-semibold">{po.poNumber}</td>
                  <td className="py-3 px-4">{po.supplierName}</td>
                  <td className="py-3 px-4 text-neutral-500">
                    {po.items.map((it) => `${it.quantity} ${it.unit} ${it.ingredientName}`).join(', ')}
                  </td>
                  <td className="py-3 px-4 font-medium">{po.status}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatBDT(po.totalMinor)}</td>
                  <td className="py-3 px-4 text-right">
                    {po.status === 'ORDERED' ? (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReceivePo(po.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <PackageCheck className="w-3.5 h-3.5" /> Receive Goods
                      </button>
                    ) : po.status === 'RECEIVED' ? (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReturnPo(po.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 dark:border-red-900 text-red-700 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Purchase Return
                      </button>
                    ) : (
                      <span className="text-neutral-500">{po.status === 'RETURNED' ? 'Returned' : po.status}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {supModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleSaveSupplier(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">{editingSupplierId ? 'Edit Supplier' : 'Add Supplier'}</h3>
              <button type="button" onClick={() => setSupModal(false)} aria-label="Close supplier dialog"><X className="w-4 h-4" /></button>
            </div>
            <input type="text" required placeholder="Supplier Company Name" value={supForm.name} onChange={(e) => setSupForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="text" required placeholder="Contact Person" value={supForm.contactPerson} onChange={(e) => setSupForm((f) => ({ ...f, contactPerson: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="tel" required placeholder="Phone" value={supForm.phone} onChange={(e) => setSupForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="email" placeholder="Email" value={supForm.email} onChange={(e) => setSupForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="text" placeholder="Address" value={supForm.address} onChange={(e) => setSupForm((f) => ({ ...f, address: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSupModal(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Saving...' : editingSupplierId ? 'Update Supplier' : 'Save Supplier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {poModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleCreatePo(e)} className="w-full max-w-xl rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Create Purchase Order</h3>
              <button type="button" onClick={() => setPoModal(false)} aria-label="Close purchase order dialog"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-xs font-medium">Supplier</label>
              <select value={poSupplierId || suppliers[0]?.id || ''} onChange={(e) => setPoSupplierId(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">Purchase Items</label>
                <button
                  type="button"
                  onClick={() => {
                    const ing=ingredients[0],product=purchasableProducts[0];
                    if(!ing&&!product)return;
                    const next:PoDraftLine=ing?{itemType:'INGREDIENT',itemId:ing.id,quantity:'10',unitCostBdt:String(Math.max(1,minorToBdt(ing.costPerUnitMinor)))}:{itemType:'CATALOG_ITEM',itemId:product!.id,quantity:'1',unitCostBdt:String(Math.max(1,minorToBdt(product!.costPriceMinor||0)))};
                    setPoLines((prev)=>[...prev,next]);
                  }}
                  className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline"
                >
                  + Add Item Line
                </button>
              </div>
              <div className="grid grid-cols-12 gap-2 text-[11px] text-neutral-500">
                <span className="col-span-6">Ingredient / Product</span>
                <span className="col-span-2">Qty</span>
                <span className="col-span-3">Unit Cost (৳)</span>
                <span className="col-span-1" />
              </div>
              {poLines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={line.itemType+':'+line.itemId}
                    onChange={(e) => {
                      const [itemType,itemId]=e.target.value.split(':') as [PoDraftLine['itemType'],string];
                      const ingredient=itemType==='INGREDIENT'?ingredients.find((item)=>item.id===itemId):undefined;
                      const product=itemType==='CATALOG_ITEM'?purchasableProducts.find((item)=>item.id===itemId):undefined;
                      const cost=ingredient?.costPerUnitMinor ?? product?.costPriceMinor ?? 0;
                      setPoLines((prev)=>prev.map((line,i)=>i===idx?{...line,itemType,itemId,unitCostBdt:String(Math.max(1,minorToBdt(cost)))}:line));
                    }}
                    className="col-span-6 px-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
                  >
                    <optgroup label="Ingredients">{ingredients.map((item)=><option key={item.id} value={'INGREDIENT:'+item.id}>{item.name} ({item.unit})</option>)}</optgroup>
                    <optgroup label="Universal catalog products">{purchasableProducts.map((item)=><option key={item.id} value={'CATALOG_ITEM:'+item.id}>{item.name} ({item.unit||'piece'})</option>)}</optgroup>
                  </select>
                  <input
                    type="number"
                    required
                    min={line.itemType === 'CATALOG_ITEM' ? 0.001 : 0.1}
                    step={line.itemType === 'CATALOG_ITEM' ? 0.001 : 0.1}
                    value={line.quantity}
                    onChange={(e) => setPoLines((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))}
                    className="col-span-2 px-2 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    value={line.unitCostBdt}
                    onChange={(e) => setPoLines((prev) => prev.map((x, i) => (i === idx ? { ...x, unitCostBdt: e.target.value } : x)))}
                    className="col-span-3 px-2 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                  />
                  {poLines.length > 1 && (
                    <button
                      type="button"
                      aria-label="Remove purchase order line"
                      onClick={() => setPoLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-neutral-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-800 text-sm font-bold">
              <span>Estimated PO Total</span>
              <span className="font-mono tabular-nums">{formatBDT(poDraftTotalMinor)}</span>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setPoModal(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Issuing...' : 'Issue PO'}
              </button>
            </div>
          </form>
        </div>
      )}

      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handlePaySupplierSubmit(e)} className="w-full max-w-sm rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Pay Supplier · {payTarget.name}</h3>
              <button type="button" onClick={() => setPayTarget(null)} aria-label="Close supplier payment dialog"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-500">Outstanding Payable</span>
              <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {formatBDT(payTarget.outstandingBalanceMinor)}
              </span>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">Payment Amount (BDT)</label>
                <button
                  type="button"
                  onClick={() => setPayAmountBdt(String(minorToBdt(payTarget.outstandingBalanceMinor)))}
                  className="text-[11px] font-medium text-violet-700 dark:text-violet-400 hover:underline"
                >
                  Pay Full Balance
                </button>
              </div>
              <input
                type="number"
                required
                min={1}
                max={Math.max(1, minorToBdt(payTarget.outstandingBalanceMinor))}
                value={payAmountBdt}
                onChange={(e) => setPayAmountBdt(e.target.value)}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50">
                {submitting ? 'Recording...' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
