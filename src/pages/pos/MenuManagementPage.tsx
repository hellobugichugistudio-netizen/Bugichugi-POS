import React, { useState } from 'react';
import { Plus, Search, Download, Upload, Edit3, Archive, CheckCircle2, AlertCircle, X, Trash2, Calculator } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { apiRequest } from '../../services/api';
import { calculateRecipeCost, getCompatibleUnits } from '../../services/recipeCosting';
import { bdtToMinor, formatBDT, minorToBdt } from '../../utils/money';
import type { MenuProduct } from '../../types/domain';

interface EditableVariation {
  id: string;
  name: string;
  priceDeltaBdt: string;
}

interface EditableAddon {
  id: string;
  name: string;
  priceBdt: string;
}

interface EditableRecipeRow {
  ingredientId: string;
  unit: string;
  quantity: string;
}

export function MenuManagementPage() {
  const { categories, products, ingredients, refreshData } = usePos();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [editing, setEditing] = useState<MenuProduct | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [form, setForm] = useState({
    name: '',
    categoryId: categories[0]?.id || '',
    sku: '',
    description: '',
    regularPriceBdt: '350',
    sellingPriceBdt: '320',
    costPriceBdt: '125',
    isAvailable: true,
  });
  const [variations, setVariations] = useState<EditableVariation[]>([{ id: 'v1', name: 'Standard', priceDeltaBdt: '0' }]);
  const [addons, setAddons] = useState<EditableAddon[]>([]);
  const [recipeRows, setRecipeRows] = useState<EditableRecipeRow[]>([]);

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      name: '',
      categoryId: categories[0]?.id || '',
      sku: `SKU-${Date.now().toString().slice(-4)}`,
      description: '',
      regularPriceBdt: '300',
      sellingPriceBdt: '280',
      costPriceBdt: '110',
      isAvailable: true,
    });
    setVariations([{ id: 'v1', name: 'Standard', priceDeltaBdt: '0' }]);
    setAddons([]);
    setRecipeRows(ingredients[0] ? [{ ingredientId: ingredients[0].id, unit: ingredients[0].unit, quantity: '1' }] : []);
    setModalOpen(true);
  };

  const openEditModal = (p: MenuProduct) => {
    setEditing(p);
    setForm({
      name: p.name,
      categoryId: p.categoryId,
      sku: p.sku,
      description: p.description,
      regularPriceBdt: String(minorToBdt(p.regularPriceMinor)),
      sellingPriceBdt: String(minorToBdt(p.sellingPriceMinor)),
      costPriceBdt: String(minorToBdt(p.costPriceMinor)),
      isAvailable: p.isAvailable,
    });
    setVariations(
      p.variations.length > 0
        ? p.variations.map((v) => ({ id: v.id, name: v.name, priceDeltaBdt: String(minorToBdt(v.priceDeltaMinor)) }))
        : [{ id: 'v1', name: 'Standard', priceDeltaBdt: '0' }]
    );
    setAddons(
      p.addons.map((a) => ({ id: a.id, name: a.name, priceBdt: String(minorToBdt(a.priceMinor)) }))
    );
    setRecipeRows(
      p.recipe.map((r) => {
        const ing = ingredients.find((i) => i.id === r.ingredientId);
        return {
          ingredientId: r.ingredientId,
          unit: r.unit || ing?.unit || '',
          quantity: String(r.quantity),
        };
      })
    );
    setModalOpen(true);
  };

  const recipeCostSnapshot = calculateRecipeCost(
    {
      id: editing?.id || 'draft',
      name: form.name || 'Draft Dish',
      costPriceMinor: 0,
      recipe: recipeRows
        .filter((r) => r.ingredientId && Number(r.quantity) > 0)
        .map((r) => ({
          ingredientId: r.ingredientId,
          unit: r.unit,
          quantity: Number(r.quantity),
        })),
    },
    ingredients
  );
  const recipeCostMinor = recipeCostSnapshot.method === 'RECIPE_BOM' ? recipeCostSnapshot.unitCostMinor : 0;

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiRequest('/pos/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCategoryName, sortOrder: categories.length + 1 }),
      });
      setStatusMsg(`Category "${newCategoryName.trim()}" added.`);
      setNewCategoryName('');
      setCatModalOpen(false);
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create category.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      const cleanVariations = variations
        .filter((v) => v.name.trim())
        .map((v, idx) => ({
          id: v.id || `v_${idx + 1}`,
          name: v.name.trim(),
          priceDeltaMinor: bdtToMinor(Number(v.priceDeltaBdt) || 0),
        }));
      const cleanAddons = addons
        .filter((a) => a.name.trim())
        .map((a, idx) => ({
          id: a.id || `a_${idx + 1}`,
          name: a.name.trim(),
          priceMinor: bdtToMinor(Number(a.priceBdt) || 0),
        }));
      const cleanRecipe = recipeRows
        .filter((r) => r.ingredientId && Number(r.quantity) > 0)
        .map((r) => ({
          ingredientId: r.ingredientId,
          unit: r.unit.trim() || undefined,
          quantity: Number(r.quantity),
        }));

      await apiRequest('/pos/menu', {
        method: 'POST',
        body: JSON.stringify({
          id: editing?.id,
          categoryId: form.categoryId || categories[0]?.id,
          name: form.name,
          sku: form.sku,
          description: form.description,
          regularPriceMinor: bdtToMinor(Number(form.regularPriceBdt) || 0),
          sellingPriceMinor: bdtToMinor(Number(form.sellingPriceBdt) || 0),
          costPriceMinor: bdtToMinor(Number(form.costPriceBdt) || 0),
          isAvailable: form.isAvailable,
          variations: cleanVariations.length > 0 ? cleanVariations : [{ id: 'v1', name: 'Standard', priceDeltaMinor: 0 }],
          addons: cleanAddons,
          recipe: cleanRecipe,
        }),
      });
      setModalOpen(false);
      setStatusMsg(`Saved menu item "${form.name}".`);
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save menu item.');
    }
  };

  const toggleProduct = async (p: MenuProduct, payload: { isAvailable?: boolean; isArchived?: boolean }) => {
    setErrorMsg('');
    try {
      await apiRequest(`/pos/menu/${p.id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update menu item.');
    }
  };

  const handleExportCsv = () => {
    const header = 'SKU,Name,Category,RegularBDT,SellingBDT,CostBDT,Available\n';
    const rows = products
      .filter((p) => !p.isArchived)
      .map((p) => {
        const cat = categories.find((c) => c.id === p.categoryId)?.name || 'Menu';
        return `"${p.sku}","${p.name}","${cat}",${minorToBdt(p.regularPriceMinor)},${minorToBdt(p.sellingPriceMinor)},${minorToBdt(p.costPriceMinor)},${p.isAvailable}`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bugichugi-menu-catalog.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const text = await file.text();
      const lines = text.split('\n').slice(1).filter((l) => l.trim());
      let imported = 0;
      for (const line of lines) {
        const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        if (cols.length >= 5 && cols[1]) {
          await apiRequest('/pos/menu', {
            method: 'POST',
            body: JSON.stringify({
              sku: cols[0] || `IMP-${Date.now().toString().slice(-4)}`,
              name: cols[1],
              categoryId: categories[0]?.id,
              regularPriceMinor: bdtToMinor(Number(cols[3]) || 200),
              sellingPriceMinor: bdtToMinor(Number(cols[4]) || 200),
              costPriceMinor: bdtToMinor(Number(cols[5]) || 90),
              isAvailable: true,
            }),
          });
          imported++;
        }
      }
      setStatusMsg(`Imported ${imported} menu item${imported === 1 ? '' : 's'} from CSV.`);
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to import CSV menu items.');
    }
  };

  const visible = products
    .filter((p) => !p.isArchived)
    .filter((p) => (categoryFilter === 'ALL' ? true : p.categoryId === categoryFilter))
    .filter((p) => (search.trim() ? p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.toLowerCase().includes(search.toLowerCase()) : true));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Menu Administration</h1>
          <p className="text-xs text-neutral-500 mt-0.5">All changes immediately synchronize to POS Counter and offline catalog cache.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Import CSV
            <input type="file" accept=".csv" onChange={(e) => void handleImportJson(e)} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Plus className="w-3.5 h-3.5" /> Add Category
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Menu Item
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </span>
          <button type="button" onClick={() => setStatusMsg('')} aria-label="Dismiss notification"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search menu items..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm"
        >
          <option value="ALL">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
            <tr>
              <th className="py-3 px-4">SKU</th>
              <th className="py-3 px-4">Item</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4 text-right">Selling</th>
              <th className="py-3 px-4 text-right">Cost Est.</th>
              <th className="py-3 px-4 text-right">Margin</th>
              <th className="py-3 px-4">Availability</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs sm:text-sm">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 px-4 text-center text-xs text-neutral-500">
                  No menu items added yet. Click <strong>Add Menu Item</strong> or <strong>Import CSV</strong> to build your restaurant menu.
                </td>
              </tr>
            ) : (
              visible.map((p) => {
                const cat = categories.find((c) => c.id === p.categoryId)?.name || 'Uncategorized';
                const marginPct =
                  p.sellingPriceMinor > 0
                    ? Math.round(((p.sellingPriceMinor - p.costPriceMinor) / p.sellingPriceMinor) * 100)
                    : 0;
                return (
                  <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                    <td className="py-3 px-4 font-mono text-xs text-neutral-500">{p.sku}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-xs text-neutral-500 truncate max-w-xs">
                        {p.description || '—'}
                        {(p.variations.length > 0 || p.addons.length > 0 || p.recipe.length > 0) && (
                          <span className="ml-2 font-mono text-[11px]">
                            · {p.variations.length} var · {p.addons.length} add · {p.recipe.length} ing
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">{cat}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatBDT(p.sellingPriceMinor)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-500">{formatBDT(p.costPriceMinor)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {marginPct}%
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void toggleProduct(p, { isAvailable: !p.isAvailable })}
                        className={`text-xs font-semibold ${p.isAvailable ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}`}
                      >
                        {p.isAvailable ? 'Available' : 'Unavailable'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button type="button" onClick={() => openEditModal(p)} className="inline-flex items-center gap-1 text-xs text-violet-700 dark:text-violet-400 hover:underline">
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button type="button" onClick={() => void toggleProduct(p, { isArchived: true })} className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-red-600">
                        <Archive className="w-3.5 h-3.5" /> Archive
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleSave(e)} className="w-full max-w-2xl rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">{editing ? 'Edit Menu Item' : 'Add Menu Item'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close menu item dialog"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Item Name</label>
                <input type="text" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium">Category</label>
                <select value={form.categoryId} onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium">SKU</label>
                <input type="text" value={form.sku} onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              </div>
              <div>
                <label className="text-xs font-medium">Selling Price (BDT)</label>
                <input type="number" required min={0} value={form.sellingPriceBdt} onChange={(e) => setForm((f) => ({ ...f, sellingPriceBdt: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              </div>
              <div>
                <label className="text-xs font-medium">Regular Price (BDT)</label>
                <input type="number" min={0} value={form.regularPriceBdt} onChange={(e) => setForm((f) => ({ ...f, regularPriceBdt: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium">Recipe Cost Est. (BDT)</label>
                  {recipeCostMinor > 0 && (
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, costPriceBdt: String(minorToBdt(recipeCostMinor)) }))}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 dark:text-violet-400 hover:underline"
                    >
                      <Calculator className="w-3 h-3" /> Use BOM ({formatBDT(recipeCostMinor)})
                    </button>
                  )}
                </div>
                <input type="number" min={0} value={form.costPriceBdt} onChange={(e) => setForm((f) => ({ ...f, costPriceBdt: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">Description</label>
              <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            </div>

            {/* Variations Editor */}
            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">Portion / Size Variations</label>
                <button
                  type="button"
                  onClick={() => setVariations((prev) => [...prev, { id: `v_${Date.now().toString(36)}`, name: '', priceDeltaBdt: '0' }])}
                  className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline"
                >
                  + Add Variation
                </button>
              </div>
              {variations.map((v, idx) => (
                <div key={v.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="e.g. Half / Regular / Large"
                    value={v.name}
                    onChange={(e) =>
                      setVariations((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                    }
                    className="col-span-7 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
                  />
                  <input
                    type="number"
                    placeholder="+BDT"
                    value={v.priceDeltaBdt}
                    onChange={(e) =>
                      setVariations((prev) => prev.map((x, i) => (i === idx ? { ...x, priceDeltaBdt: e.target.value } : x)))
                    }
                    className="col-span-4 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setVariations((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 text-neutral-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Add-ons Editor */}
            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">Optional Add-ons / Extras</label>
                <button
                  type="button"
                  onClick={() => setAddons((prev) => [...prev, { id: `a_${Date.now().toString(36)}`, name: '', priceBdt: '50' }])}
                  className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline"
                >
                  + Add Add-on
                </button>
              </div>
              {addons.length === 0 ? (
                <div className="text-[11px] text-neutral-500">No add-ons configured (e.g. Extra Cheese, Egg, Dip).</div>
              ) : (
                addons.map((a, idx) => (
                  <div key={a.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="e.g. Extra Cheese"
                      value={a.name}
                      onChange={(e) =>
                        setAddons((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                      }
                      className="col-span-7 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Price (BDT)"
                      value={a.priceBdt}
                      onChange={(e) =>
                        setAddons((prev) => prev.map((x, i) => (i === idx ? { ...x, priceBdt: e.target.value } : x)))
                      }
                      className="col-span-4 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setAddons((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-neutral-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Multi-Ingredient Recipe BOM Builder */}
            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">Recipe / Bill of Materials (Auto Stock Deduction)</label>
                <button
                  type="button"
                  disabled={ingredients.length === 0}
                  onClick={() =>
                    setRecipeRows((prev) => [
                      ...prev,
                      { ingredientId: ingredients[0]?.id || '', unit: ingredients[0]?.unit || '', quantity: '1' },
                    ])
                  }
                  className="text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline disabled:opacity-40"
                >
                  + Add Ingredient
                </button>
              </div>
              {recipeRows.length === 0 ? (
                <div className="text-[11px] text-neutral-500">
                  {ingredients.length === 0 ? 'Add ingredients in Inventory & Recipes first.' : 'No recipe ingredients linked yet.'}
                </div>
              ) : (
                recipeRows.map((row, idx) => {
                  const selectedIng = ingredients.find((i) => i.id === row.ingredientId);
                  const compatibleUnits = selectedIng ? getCompatibleUnits(selectedIng.unit) : [];
                  return (
                    <div key={`${row.ingredientId}-${idx}`} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={row.ingredientId}
                        onChange={(e) => {
                          const nextIng = ingredients.find((i) => i.id === e.target.value);
                          setRecipeRows((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, ingredientId: e.target.value, unit: nextIng?.unit || x.unit } : x
                            )
                          );
                        }}
                        className="col-span-5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
                      >
                        <option value="">Select ingredient...</option>
                        {ingredients.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.unit})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.001"
                        min={0}
                        placeholder="Qty"
                        value={row.quantity}
                        onChange={(e) =>
                          setRecipeRows((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))
                        }
                        className="col-span-3 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                      />
                      {compatibleUnits.length > 0 ? (
                        <select
                          aria-label="Recipe unit"
                          value={row.unit || selectedIng?.unit || ''}
                          onChange={(e) =>
                            setRecipeRows((prev) => prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)))
                          }
                          className="col-span-3 px-2 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-mono"
                        >
                          {!compatibleUnits.includes(row.unit) && row.unit && (
                            <option value={row.unit}>{row.unit}</option>
                          )}
                          {compatibleUnits.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          placeholder="Unit"
                          value={row.unit}
                          onChange={(e) =>
                            setRecipeRows((prev) => prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)))
                          }
                          className="col-span-3 px-2 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setRecipeRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 text-neutral-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
              {recipeRows.length > 0 && recipeCostSnapshot.warnings.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-200 space-y-0.5">
                  {recipeCostSnapshot.warnings.map((w, i) => (
                    <div key={i}>{w}</div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold">Save Menu Item</button>
            </div>
          </form>
        </div>
      )}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleCreateCategory(e)} className="w-full max-w-sm rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Add Menu Category</h3>
              <button type="button" onClick={() => setCatModalOpen(false)} aria-label="Close add category dialog"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-xs font-medium">Category Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Grilled Platters"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCatModalOpen(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold">Save Category</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
