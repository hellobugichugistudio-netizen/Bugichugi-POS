import React, { useMemo, useState } from 'react';
import { Plus, AlertTriangle, ArrowUpDown, AlertCircle, CheckCircle2, X, Search, Pencil, Download } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/api';
import { calculateRecipeCost } from '../../services/recipeCosting';
import { bdtToMinor, formatBDT, minorToBdt } from '../../utils/money';
import type { Ingredient, InventoryMovement } from '../../types/domain';

export function InventoryRecipesPage() {
  const { user } = useAuth();
  const canManageCatalog = Boolean(user && ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(user.role));
  const { tenant, ingredients, movements, products, refreshData } = usePos();
  const [tab, setTab] = useState<'INGREDIENTS' | 'RECIPES' | 'LEDGER'>('INGREDIENTS');
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [previewPortions, setPreviewPortions] = useState<number>(1);
  const [movementTypeFilter, setMovementTypeFilter] = useState<'ALL' | InventoryMovement['type']>('ALL');
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Ingredient | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<Ingredient | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [newIng, setNewIng] = useState({ name: '', unit: 'pcs', currentStock: '25', minStockLevel: '10', costPerUnitBdt: '50' });
  const [editForm, setEditForm] = useState({ name: '', unit: 'pcs', minStockLevel: '10', costPerUnitBdt: '50' });
  const [adjForm, setAdjForm] = useState({ type: 'STOCK_IN' as 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'WASTE', quantity: '10', reason: '' });

  const metrics = useMemo(() => {
    const lowCount = ingredients.filter((i) => i.currentStock <= i.minStockLevel).length;
    const totalValuationMinor = ingredients.reduce(
      (sum, i) => sum + Math.round(i.currentStock * i.costPerUnitMinor),
      0
    );
    return {
      skuCount: ingredients.length,
      lowCount,
      totalValuationMinor,
      movementCount: movements.length,
    };
  }, [ingredients, movements]);

  const filteredIngredients = useMemo(
    () =>
      ingredients
        .filter((i) => (lowStockOnly ? i.currentStock <= i.minStockLevel : true))
        .filter((i) => (search.trim() ? i.name.toLowerCase().includes(search.toLowerCase()) || i.unit.toLowerCase().includes(search.toLowerCase()) : true)),
    [ingredients, lowStockOnly, search]
  );

  const filteredMovements = useMemo(
    () =>
      movements
        .filter((m) => (movementTypeFilter === 'ALL' ? true : m.type === movementTypeFilter))
        .filter((m) => (search.trim() ? m.ingredientName.toLowerCase().includes(search.toLowerCase()) || m.referenceId.toLowerCase().includes(search.toLowerCase()) : true)),
    [movements, movementTypeFilter, search]
  );

  const openEditIngredient = (ing: Ingredient) => {
    setEditTarget(ing);
    setEditForm({
      name: ing.name,
      unit: ing.unit,
      minStockLevel: String(ing.minStockLevel),
      costPerUnitBdt: String(minorToBdt(ing.costPerUnitMinor)),
    });
  };

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      await apiRequest('/pos/inventory/ingredients', {
        method: 'POST',
        body: JSON.stringify({
          name: newIng.name,
          unit: newIng.unit,
          currentStock: Number(newIng.currentStock) || 0,
          minStockLevel: Number(newIng.minStockLevel) || 0,
          costPerUnitMinor: bdtToMinor(Number(newIng.costPerUnitBdt) || 0),
        }),
      });
      setStatusMsg(`Added ingredient "${newIng.name}".`);
      setAddOpen(false);
      setNewIng({ name: '', unit: 'pcs', currentStock: '25', minStockLevel: '10', costPerUnitBdt: '50' });
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add ingredient.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || submitting) return;
    setErrorMsg('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      await apiRequest(`/pos/inventory/ingredients/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editForm.name,
          unit: editForm.unit,
          minStockLevel: Number(editForm.minStockLevel) || 0,
          costPerUnitMinor: bdtToMinor(Number(editForm.costPerUnitBdt) || 0),
        }),
      });
      setStatusMsg(`Updated "${editForm.name}".`);
      setEditTarget(null);
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update ingredient.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || submitting) return;
    setErrorMsg('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      await apiRequest('/pos/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          ingredientId: adjustTarget.id,
          type: adjForm.type,
          quantity: Number(adjForm.quantity) || 0,
          reason: adjForm.reason || adjForm.type,
        }),
      });
      setStatusMsg(`Updated stock for "${adjustTarget.name}".`);
      setAdjustTarget(null);
      setAdjForm({ type: 'STOCK_IN', quantity: '10', reason: '' });
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setSubmitting(false);
    }
  };

  const exportLedgerCsv = () => {
    const header = 'Timestamp,Ingredient,Type,Delta,Unit,Reference,Reason,Actor\n';
    const rows = filteredMovements
      .map(
        (m) =>
          `"${m.createdAt}","${m.ingredientName}","${m.type}",${m.quantityDelta},"${m.unit}","${m.referenceId}","${m.reason.replace(/"/g, '""')}","${m.createdBy}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bugichugi-inventory-ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Inventory &amp; Recipe Costing</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Automatic idempotent stock deduction on every sale · Explicit stock reversal on refunds
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
            {(['INGREDIENTS', 'RECIPES', 'LEDGER'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 rounded font-medium ${tab === t ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'}`}
              >
                {t === 'INGREDIENTS' ? 'Ingredients' : t === 'RECIPES' ? 'Recipe Costing' : 'Movement Ledger'}
              </button>
            ))}
          </div>
          {canManageCatalog && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
            >
              <Plus className="w-3.5 h-3.5" /> Add Ingredient
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">Ingredient SKUs</div>
          <div className="font-mono text-xl font-bold tabular-nums mt-1">{metrics.skuCount}</div>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">Low Stock Alerts</div>
          <div className={`font-mono text-xl font-bold tabular-nums mt-1 ${metrics.lowCount > 0 ? 'text-amber-700 dark:text-amber-400' : ''}`}>
            {metrics.lowCount}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">Stock Valuation</div>
          <div className="font-mono text-xl font-bold tabular-nums mt-1">{formatBDT(metrics.totalValuationMinor)}</div>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">Ledger Entries</div>
          <div className="font-mono text-xl font-bold tabular-nums mt-1">{metrics.movementCount}</div>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" />{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg('')} aria-label="Dismiss notification"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {(tab === 'INGREDIENTS' || tab === 'LEDGER') && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={tab === 'INGREDIENTS' ? 'Search ingredients...' : 'Search ledger or reference...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs"
            />
          </div>
          {tab === 'INGREDIENTS' ? (
            <button
              type="button"
              onClick={() => setLowStockOnly((v) => !v)}
              className={`px-3 py-2 rounded-lg border text-xs font-medium ${
                lowStockOnly
                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              Low Stock Only ({metrics.lowCount})
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter movement type"
                value={movementTypeFilter}
                onChange={(e) => setMovementTypeFilter(e.target.value as 'ALL' | InventoryMovement['type'])}
                className="px-2.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
              >
                <option value="ALL">All Movement Types</option>
                <option value="ORDER_DEDUCTION">Order Deduction</option>
                <option value="REFUND_REVERSAL">Refund Reversal</option>
                <option value="PURCHASE_RECEIPT">Purchase Receipt</option>
                <option value="PURCHASE_RETURN">Purchase Return</option>
                <option value="STOCK_IN">Stock In</option>
                <option value="STOCK_OUT">Stock Out</option>
                <option value="WASTE">Waste</option>
                <option value="ADJUSTMENT">Adjustment</option>
              </select>
              <button
                type="button"
                onClick={exportLedgerCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'INGREDIENTS' && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
              <tr>
                <th className="py-3 px-4">Ingredient</th>
                <th className="py-3 px-4">Unit</th>
                <th className="py-3 px-4 text-right">Current Stock</th>
                <th className="py-3 px-4 text-right">Min Level</th>
                <th className="py-3 px-4 text-right">Unit Cost</th>
                <th className="py-3 px-4 text-right">Valuation</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs sm:text-sm">
              {filteredIngredients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-xs text-neutral-500">
                    {ingredients.length === 0
                      ? 'No ingredients added yet. Click Add Ingredient to start tracking stock and recipe costing.'
                      : 'No ingredients match your current filter.'}
                  </td>
                </tr>
              ) : (
                filteredIngredients.map((ing) => {
                  const isLow = ing.currentStock <= ing.minStockLevel;
                  const valMinor = Math.round(ing.currentStock * ing.costPerUnitMinor);
                  return (
                    <tr key={ing.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                      <td className="py-3 px-4 font-medium flex items-center gap-2">
                        {isLow && <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                        {ing.name}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-neutral-500">{ing.unit}</td>
                      <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${isLow ? 'text-amber-700 dark:text-amber-400' : ''}`}>
                        {ing.currentStock}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-500">{ing.minStockLevel}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatBDT(ing.costPerUnitMinor, true)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatBDT(valMinor)}</td>
                      <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                        {canManageCatalog && (
                          <button
                            type="button"
                            onClick={() => openEditIngredient(ing)}
                            className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-300 hover:underline"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setAdjustTarget(ing)}
                          className="inline-flex items-center gap-1 text-xs text-violet-700 dark:text-violet-400 hover:underline"
                        >
                          <ArrowUpDown className="w-3.5 h-3.5" /> Adjust / Waste
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'RECIPES' && (
        products.filter((p) => !p.isArchived).length === 0 ? (
          <div className="p-10 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center text-xs text-neutral-500">
            No active menu items yet. Add dishes in Menu Manager and link ingredients to view recipe costing.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
              <div>
                <h2 className="font-display font-semibold text-sm">Live Recipe Cost Preview</h2>
                <p className="text-xs text-neutral-500">
                  Deterministic BOM calculation with validated unit conversions. Incomplete or missing ingredient costs are flagged explicitly.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="preview-portions" className="text-neutral-500 font-medium">Preview Batch Portions:</label>
                <input
                  id="preview-portions"
                  type="number"
                  min={1}
                  max={500}
                  value={previewPortions}
                  onChange={(e) => setPreviewPortions(Math.max(1, Math.min(500, Math.floor(Number(e.target.value) || 1))))}
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent font-mono text-right"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {products
                .filter((p) => !p.isArchived)
                .map((p) => {
                  const snapshot = calculateRecipeCost(p, ingredients, {
                    quantity: previewPortions,
                    currency: tenant?.currency || 'BDT',
                    tenantId: tenant?.id,
                  });
                  const hasRecipeCost = snapshot.method === 'RECIPE_BOM';
                  const isVerified = snapshot.status === 'VERIFIED' && snapshot.method === 'RECIPE_BOM';
                  const isPartial = snapshot.status === 'PARTIAL' && snapshot.method === 'RECIPE_BOM';
                  const isLegacy = snapshot.method === 'LEGACY_ESTIMATE';

                  const marginPct =
                    p.sellingPriceMinor > 0 && (hasRecipeCost || isLegacy)
                      ? Number((((p.sellingPriceMinor - snapshot.unitCostMinor) / p.sellingPriceMinor) * 100).toFixed(1))
                      : null;

                  return (
                    <div key={p.id} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3 flex flex-col justify-between">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-display font-semibold text-sm">{p.name}</h3>
                            <div className="text-xs text-neutral-500 font-mono tabular-nums mt-0.5">
                              Sell {formatBDT(p.sellingPriceMinor)} ·{' '}
                              {marginPct === null
                                ? 'Margin N/A'
                                : isVerified
                                  ? `Margin ${marginPct}%`
                                  : isPartial
                                    ? `Partial Margin ${marginPct}%`
                                    : `Legacy Est. Margin ${marginPct}%`}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono tabular-nums text-xs font-semibold text-violet-700 dark:text-violet-400">
                              {snapshot.method === 'UNAVAILABLE'
                                ? 'COGS N/A'
                                : previewPortions > 1
                                  ? `${formatBDT(snapshot.totalCostMinor, true)} (${previewPortions}x)`
                                  : `COGS ${formatBDT(snapshot.unitCostMinor, true)}`}
                            </div>
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                                isVerified
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                  : isPartial
                                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                                    : isLegacy
                                      ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
                                      : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                              }`}
                            >
                              {isVerified
                                ? 'Verified BOM'
                                : isPartial
                                  ? `Partial (${snapshot.verifiedComponentCount}/${snapshot.totalComponentCount})`
                                  : isLegacy
                                    ? 'Legacy Cost Only'
                                    : 'Unavailable'}
                            </span>
                          </div>
                        </div>

                        <div className="border-t border-neutral-200 dark:border-neutral-800 pt-2.5 space-y-1.5 text-xs">
                          {p.recipe.length === 0 ? (
                            <div className="text-neutral-500">
                              {isLegacy
                                ? `No recipe ingredients linked yet. Manual fallback estimate: ${formatBDT(snapshot.unitCostMinor, true)} / unit.`
                                : 'No recipe ingredients linked yet and no product cost estimate set.'}
                            </div>
                          ) : (
                            snapshot.ingredientBreakdown.map((line, idx) => (
                              <div key={`${line.ingredientId}-${idx}`} className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-neutral-700 dark:text-neutral-200 truncate">{line.ingredientName}</div>
                                  <div className="text-[11px] font-mono text-neutral-500">
                                    {line.recipeQuantity} {line.recipeUnit}
                                    {line.ingredientStockUnit && line.convertedQuantity !== null && line.recipeUnit !== line.ingredientStockUnit
                                      ? ` → ${line.convertedQuantity} ${line.ingredientStockUnit}`
                                      : ''}
                                  </div>
                                  {line.status !== 'VERIFIED' && line.reason && (
                                    <div className="text-[11px] text-red-600 dark:text-red-400">{line.reason}</div>
                                  )}
                                </div>
                                <span
                                  className={`font-mono tabular-nums shrink-0 ${
                                    line.status === 'VERIFIED' ? 'text-neutral-700 dark:text-neutral-200' : 'text-red-600 dark:text-red-400'
                                  }`}
                                >
                                  {line.status === 'VERIFIED' ? formatBDT(line.lineCostMinor, true) : line.status.replace('_', ' ')}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-[11px] text-neutral-500 font-mono">
                        <span>Rev {snapshot.recipeVersion}</span>
                        <span>Unit: {snapshot.method === 'UNAVAILABLE' ? 'Unavailable' : formatBDT(snapshot.unitCostMinor, true)}</span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )
      )}

      {tab === 'LEDGER' && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Ingredient</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Delta</th>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Reason / Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-xs text-neutral-500">
                    {movements.length === 0
                      ? 'No inventory stock movements recorded yet.'
                      : 'No stock movements match the active filter.'}
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-4 font-mono text-neutral-500">{new Date(m.createdAt).toLocaleString()}</td>
                    <td className="py-2.5 px-4 font-medium">{m.ingredientName}</td>
                    <td className="py-2.5 px-4 font-mono">{m.type}</td>
                    <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${m.quantityDelta < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta} {m.unit}
                    </td>
                    <td className="py-2.5 px-4 font-mono">{m.referenceId}</td>
                    <td className="py-2.5 px-4 text-neutral-500">
                      {m.reason} · {m.createdBy}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleAddIngredient(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Add Ingredient</h3>
              <button type="button" onClick={() => setAddOpen(false)} aria-label="Close add ingredient dialog"><X className="w-4 h-4" /></button>
            </div>
            <input type="text" required placeholder="Ingredient Name" value={newIng.name} onChange={(e) => setNewIng((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <input type="text" required placeholder="Unit (pcs, g, ml, kg)" value={newIng.unit} onChange={(e) => setNewIng((f) => ({ ...f, unit: e.target.value }))} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
              <input type="number" required placeholder="Unit Cost (BDT)" value={newIng.costPerUnitBdt} onChange={(e) => setNewIng((f) => ({ ...f, costPerUnitBdt: e.target.value }))} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              <input type="number" required placeholder="Current Stock" value={newIng.currentStock} onChange={(e) => setNewIng((f) => ({ ...f, currentStock: e.target.value }))} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              <input type="number" required placeholder="Min Alert Level" value={newIng.minStockLevel} onChange={(e) => setNewIng((f) => ({ ...f, minStockLevel: e.target.value }))} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Saving...' : 'Save Ingredient'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleSaveEdit(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Edit Ingredient · {editTarget.name}</h3>
              <button type="button" onClick={() => setEditTarget(null)} aria-label="Close edit ingredient dialog"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-xs font-medium">Ingredient Name</label>
              <input type="text" required value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium">Unit</label>
                <input type="text" required value={editForm.unit} onChange={(e) => setEditForm((f) => ({ ...f, unit: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium">Unit Cost (BDT)</label>
                <input type="number" step="0.1" min={0} required value={editForm.costPerUnitBdt} onChange={(e) => setEditForm((f) => ({ ...f, costPerUnitBdt: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              </div>
              <div>
                <label className="text-xs font-medium">Min Level</label>
                <input type="number" step="0.1" min={0} required value={editForm.minStockLevel} onChange={(e) => setEditForm((f) => ({ ...f, minStockLevel: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Saving...' : 'Update Ingredient'}
              </button>
            </div>
          </form>
        </div>
      )}

      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleAdjust(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Adjust Stock · {adjustTarget.name}</h3>
              <button type="button" onClick={() => setAdjustTarget(null)} aria-label="Close adjust stock dialog"><X className="w-4 h-4" /></button>
            </div>
            <select value={adjForm.type} onChange={(e) => setAdjForm((f) => ({ ...f, type: e.target.value as typeof f.type }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
              <option value="STOCK_IN">Stock In (+)</option>
              <option value="STOCK_OUT">Stock Out (-)</option>
              <option value="WASTE">Waste Record (-)</option>
              <option value="ADJUSTMENT">Manual Adjustment (+/-)</option>
            </select>
            <input type="number" step="0.1" required placeholder={`Quantity (${adjustTarget.unit})`} value={adjForm.quantity} onChange={(e) => setAdjForm((f) => ({ ...f, quantity: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
            <input type="text" required placeholder="Reason (e.g. Morning delivery, Spoilage)" value={adjForm.reason} onChange={(e) => setAdjForm((f) => ({ ...f, reason: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjustTarget(null)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Applying...' : 'Apply Movement'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
