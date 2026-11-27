import React, { useMemo, useState } from 'react';
import { Download, Printer, Plus, AlertCircle, CheckCircle2, X } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { apiRequest } from '../../services/api';
import { bdtToMinor, formatBDT, minorToBdt } from '../../utils/money';
import { HorizontalBreakdown } from '../../components/ui/Charts';
import type { ExpenseRecord } from '../../types/domain';

export function FinanceReportsPage() {
  const { tenant, orders, products, categories, ingredients, expenses, refreshData } = usePos();
  const [range, setRange] = useState<'TODAY' | 'WEEK' | 'MONTH' | 'ALL'>('MONTH');
  const [search, setSearch] = useState('');
  const [expModal, setExpModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [expForm, setExpForm] = useState({
    category: 'INGREDIENTS' as ExpenseRecord['category'],
    title: '',
    amountBdt: '',
    notes: '',
  });

  const now = new Date();
  const cutoff =
    range === 'TODAY'
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
      : range === 'WEEK'
        ? now.getTime() - 7 * 86400000
        : range === 'MONTH'
          ? now.getTime() - 30 * 86400000
          : 0;

  const report = useMemo(() => {
    const inRangeOrders = orders.filter((o) => new Date(o.createdAt).getTime() >= cutoff);
    const validOrders = inRangeOrders.filter((o) => o.status !== 'VOIDED' && o.status !== 'REFUNDED');
    const refundVoidOrders = inRangeOrders.filter((o) => o.status === 'VOIDED' || o.status === 'REFUNDED');
    const refundVoidTotalMinor = refundVoidOrders.reduce((acc, o) => acc + o.totalMinor, 0);

    const grossSalesMinor = validOrders.reduce((acc, o) => acc + o.totalMinor, 0);
    const totalDiscountsMinor = validOrders.reduce((acc, o) => acc + o.itemDiscountsMinor + o.billDiscountMinor, 0);
    const taxCollectedMinor = validOrders.reduce((acc, o) => acc + o.taxMinor, 0);
    const serviceChargeMinor = validOrders.reduce((acc, o) => acc + o.serviceChargeMinor, 0);
    const netRevenueExTaxMinor = grossSalesMinor - taxCollectedMinor;
    const recipeCogsMinor = validOrders.reduce((acc, o) => acc + o.items.reduce((s, i) => s + i.costEstimateMinor, 0), 0);
    const grossProfitEstimateMinor = netRevenueExTaxMinor - recipeCogsMinor;

    const inRangeExpenses = expenses.filter((e) => new Date(e.incurredAt).getTime() >= cutoff);
    const totalExpensesMinor = inRangeExpenses.reduce((acc, e) => acc + e.amountMinor, 0);
    const estimatedOperatingBalanceMinor = grossProfitEstimateMinor - totalExpensesMinor;

    const inventoryValuationMinor = ingredients.reduce((acc, ing) => acc + Math.round(ing.currentStock * ing.costPerUnitMinor), 0);

    // By Payment + Cash Drawer vs Digital Tenders
    const byPayment = new Map<string, number>();
    let cashDrawerMinor = 0;
    let digitalTenderMinor = 0;
    for (const o of validOrders) {
      for (const p of o.payments) {
        byPayment.set(p.method, (byPayment.get(p.method) || 0) + p.amountMinor);
        if (p.method === 'CASH') {
          cashDrawerMinor += p.amountMinor - o.changeMinor;
        } else {
          digitalTenderMinor += p.amountMinor;
        }
      }
    }

    // Expenses by Category
    const byExpenseCat = new Map<string, number>();
    for (const ex of inRangeExpenses) {
      byExpenseCat.set(ex.category, (byExpenseCat.get(ex.category) || 0) + ex.amountMinor);
    }

    // By Category, Product & Staff
    const byCategory = new Map<string, number>();
    const byProduct = new Map<string, { qty: number; revMinor: number }>();
    const byStaff = new Map<string, number>();

    for (const o of validOrders) {
      byStaff.set(o.staffName, (byStaff.get(o.staffName) || 0) + o.totalMinor);
      for (const it of o.items) {
        const prod = products.find((p) => p.id === it.productId);
        const catName = categories.find((c) => c.id === prod?.categoryId)?.name || 'Other';
        byCategory.set(catName, (byCategory.get(catName) || 0) + it.lineTotalMinor);
        const prev = byProduct.get(it.productName) || { qty: 0, revMinor: 0 };
        prev.qty += it.quantity;
        prev.revMinor += it.lineTotalMinor;
        byProduct.set(it.productName, prev);
      }
    }

    return {
      validOrders,
      refundVoidOrders,
      refundVoidTotalMinor,
      grossSalesMinor,
      totalDiscountsMinor,
      taxCollectedMinor,
      serviceChargeMinor,
      netRevenueExTaxMinor,
      recipeCogsMinor,
      grossProfitEstimateMinor,
      inRangeExpenses,
      totalExpensesMinor,
      estimatedOperatingBalanceMinor,
      inventoryValuationMinor,
      cashDrawerMinor,
      digitalTenderMinor,
      paymentRows: Array.from(byPayment.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
      expenseCategoryRows: Array.from(byExpenseCat.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
      categoryRows: Array.from(byCategory.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
      staffRows: Array.from(byStaff.entries()).map(([label, amountMinor]) => ({ label, amountMinor })),
      productRows: Array.from(byProduct.entries())
        .map(([name, val]) => ({ name, ...val }))
        .filter((r) => (search.trim() ? r.name.toLowerCase().includes(search.toLowerCase()) : true))
        .sort((a, b) => b.revMinor - a.revMinor),
    };
  }, [orders, products, categories, ingredients, expenses, cutoff, search]);

  const handleExportCsv = () => {
    const header = 'OrderNumber,Date,Type,Status,SubtotalBDT,DiscountBDT,TaxBDT,TotalBDT\n';
    const rows = report.validOrders
      .map(
        (o) =>
          `${o.orderNumber},${o.createdAt},${o.orderType},${o.status},${minorToBdt(o.subtotalMinor)},${minorToBdt(
            o.itemDiscountsMinor + o.billDiscountMinor
          )},${minorToBdt(o.taxMinor)},${minorToBdt(o.totalMinor)}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bugichugi-finance-report-${range.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExpensesCsv = () => {
    const header = 'Date,Category,Title,AmountBDT,RecordedBy,Notes\n';
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = report.inRangeExpenses
      .map(
        (ex) =>
          [
            ex.incurredAt,
            ex.category,
            esc(ex.title),
            String(minorToBdt(ex.amountMinor)),
            esc(ex.recordedBy),
            esc(ex.notes || ''),
          ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bugichugi-expenses-${range.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      await apiRequest('/pos/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category: expForm.category,
          title: expForm.title,
          amountMinor: bdtToMinor(Number(expForm.amountBdt) || 0),
          notes: expForm.notes,
        }),
      });
      setStatusMsg(`Recorded expense "${expForm.title}".`);
      setExpModal(false);
      setExpForm({ category: 'INGREDIENTS', title: '', amountBdt: '', notes: '' });
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save operational expense.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div id="printable-report" className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Finance &amp; Business Reports</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Distinguishes Gross Sales, Net Revenue (ex-VAT), Recipe Gross Profit Estimate, and Recorded Expenses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="inline-flex p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
            {(['TODAY', 'WEEK', 'MONTH', 'ALL'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 rounded font-medium ${range === r ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'}`}
              >
                {r}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setExpModal(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">
            <Plus className="w-3.5 h-3.5" /> Record Expense
          </button>
          <button type="button" onClick={handleExportCsv} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium">
            <Download className="w-3.5 h-3.5" /> Sales CSV
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold">
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between print:hidden">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" />{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center justify-between print:hidden">
          <span className="inline-flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Gross Sales (incl. VAT)', value: formatBDT(report.grossSalesMinor), sub: `${report.validOrders.length} valid orders` },
          { label: 'Net Revenue (ex-VAT)', value: formatBDT(report.netRevenueExTaxMinor), sub: `VAT Collected: ${formatBDT(report.taxCollectedMinor)}` },
          { label: 'Gross Profit Estimate', value: formatBDT(report.grossProfitEstimateMinor), sub: `Recipe COGS Est: ${formatBDT(report.recipeCogsMinor)}` },
          { label: 'Est. Operating Balance*', value: formatBDT(report.estimatedOperatingBalanceMinor), sub: `Expenses: ${formatBDT(report.totalExpensesMinor)}` },
        ].map((c) => (
          <div key={c.label} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
            <div className="text-xs text-neutral-500">{c.label}</div>
            <div className="font-display text-xl font-bold font-mono tabular-nums mt-1">{c.value}</div>
            <div className="text-[11px] text-neutral-500 mt-1">{c.sub}</div>
          </div>
        ))}
      </div>

      {/* End-of-Day Z-Report / Shift Closeout Summary Card */}
      <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <div>
            <h2 className="font-display font-semibold text-base">
              Shift Closeout &amp; Z-Report Reconciliation ({range})
            </h2>
            <p className="text-xs text-neutral-500">
              {tenant?.name || 'Restaurant Workspace'} · Generated {now.toLocaleString()}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-neutral-500">
            {report.validOrders.length} valid · {report.refundVoidOrders.length} refunded/voided
          </span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="space-y-2 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
            <div className="font-semibold text-neutral-700 dark:text-neutral-200">Sales &amp; Adjustments</div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Gross Sales</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.grossSalesMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Item &amp; Bill Discounts</span>
              <span className="font-mono tabular-nums">-{formatBDT(report.totalDiscountsMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Refunds &amp; Voids ({report.refundVoidOrders.length})</span>
              <span className="font-mono tabular-nums text-red-600">-{formatBDT(report.refundVoidTotalMinor)}</span>
            </div>
          </div>

          <div className="space-y-2 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
            <div className="font-semibold text-neutral-700 dark:text-neutral-200">Tax &amp; Charges</div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Service Charge</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.serviceChargeMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">VAT Collected</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.taxCollectedMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Net Revenue (ex-VAT)</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.netRevenueExTaxMinor)}</span>
            </div>
          </div>

          <div className="space-y-2 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
            <div className="font-semibold text-neutral-700 dark:text-neutral-200">Tender Drawer Reconciliation</div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Net Cash Drawer</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.cashDrawerMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Digital / MFS / Card</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.digitalTenderMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Combined Tender</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.cashDrawerMinor + report.digitalTenderMinor)}</span>
            </div>
          </div>

          <div className="space-y-2 p-3 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
            <div className="font-semibold text-neutral-700 dark:text-neutral-200">Cost &amp; Net Balance</div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Recipe COGS Est.</span>
              <span className="font-mono tabular-nums">-{formatBDT(report.recipeCogsMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Recorded Expenses</span>
              <span className="font-mono tabular-nums text-red-600">-{formatBDT(report.totalExpensesMinor)}</span>
            </div>
            <div className="flex justify-between border-t border-neutral-200 dark:border-neutral-800 pt-1">
              <span className="font-semibold">Operating Balance*</span>
              <span className="font-mono tabular-nums font-bold">{formatBDT(report.estimatedOperatingBalanceMinor)}</span>
            </div>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-neutral-500">
        *Note: Gross Profit Estimate and Operating Balance use recipe cost estimates and logged expenses. Unlogged overhead or tax filings are excluded and should not be treated as audited statutory net profit.
      </p>

      {/* Cash Drawer, Tax, Category & Expenses Breakdown */}
      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-sm">Sales by Payment Method</h2>
          <HorizontalBreakdown rows={report.paymentRows} />
          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex justify-between text-xs">
            <span className="text-neutral-500">Net Cash Register Drawer</span>
            <span className="font-mono tabular-nums font-semibold">{formatBDT(report.cashDrawerMinor)}</span>
          </div>
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-sm">Sales by Category</h2>
          <HorizontalBreakdown rows={report.categoryRows} />
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-sm">Expenses by Category</h2>
          <HorizontalBreakdown rows={report.expenseCategoryRows} emptyLabel="No expenses logged in range." />
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-sm">Sales by Employee &amp; Valuation</h2>
          <HorizontalBreakdown rows={report.staffRows} />
          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-neutral-500">Current Inventory Valuation</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.inventoryValuationMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Refund / Void Count</span>
              <span className="font-mono tabular-nums font-semibold">{report.refundVoidOrders.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Product Sales Table & Expenses */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4">
            <h2 className="font-display font-semibold text-sm">Sales by Product</h2>
            <input type="text" placeholder="Filter product..." value={search} onChange={(e) => setSearch(e.target.value)} className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs print:hidden" />
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
              <tr>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4 text-right">Qty Sold</th>
                <th className="py-2.5 px-4 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {report.productRows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-10 px-4 text-center text-xs text-neutral-500">
                    No product sales recorded in the selected date range.
                  </td>
                </tr>
              ) : (
                report.productRows.map((pr) => (
                  <tr key={pr.name}>
                    <td className="py-2.5 px-4 font-medium">{pr.name}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{pr.qty}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatBDT(pr.revMinor)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-sm">Operational Expenses</h2>
            <button
              type="button"
              onClick={handleExportExpensesCsv}
              disabled={report.inRangeExpenses.length === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-neutral-200 dark:border-neutral-700 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 print:hidden"
            >
              <Download className="w-3 h-3" /> Expenses CSV
            </button>
          </div>
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
            {report.inRangeExpenses.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-neutral-500">
                No operational expenses recorded in the selected date range.
              </div>
            ) : (
              report.inRangeExpenses.map((ex) => (
                <div key={ex.id} className="px-5 py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{ex.title}</div>
                    <div className="text-neutral-500">{ex.category} · {new Date(ex.incurredAt).toLocaleDateString()}</div>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-red-600">-{formatBDT(ex.amountMinor)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {expModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden">
          <form onSubmit={(e) => void handleAddExpense(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Record Operational Expense</h3>
              <button type="button" onClick={() => setExpModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <select value={expForm.category} onChange={(e) => setExpForm((f) => ({ ...f, category: e.target.value as ExpenseRecord['category'] }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
              <option value="INGREDIENTS">Ingredients</option>
              <option value="RENT">Rent</option>
              <option value="UTILITIES">Utilities</option>
              <option value="SALARIES">Salaries</option>
              <option value="MAINTENANCE">Maintenance</option>
              <option value="MARKETING">Marketing</option>
              <option value="OTHER">Other</option>
            </select>
            <input type="text" required placeholder="Expense Title" value={expForm.title} onChange={(e) => setExpForm((f) => ({ ...f, title: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="number" required min={1} placeholder="Amount (BDT)" value={expForm.amountBdt} onChange={(e) => setExpForm((f) => ({ ...f, amountBdt: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
            <input type="text" placeholder="Notes" value={expForm.notes} onChange={(e) => setExpForm((f) => ({ ...f, notes: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setExpModal(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Saving...' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
