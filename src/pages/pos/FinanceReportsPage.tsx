import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Plus, AlertCircle, CheckCircle2, X, AlertTriangle } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { apiRequest } from '../../services/api';
import { calculateFinancialReport } from '../../services/financialReports';
import { bdtToMinor, formatBDT, minorToBdt } from '../../utils/money';
import { HorizontalBreakdown } from '../../components/ui/Charts';
import type { ExpenseRecord, PosOrder } from '../../types/domain';
import { BankStatementReconciliation } from '../../components/finance/BankStatementReconciliation';
import { listUniversalCashAccounts, listUniversalCashClosings, listUniversalCashLedger, type UniversalCashAccount, type UniversalCashClosing, type UniversalCashLedgerEntry } from '../../services/universalBusiness';

export function FinanceReportsPage() {
  const { tenant, orders, products, categories, ingredients, expenses, refreshData } = usePos();
  const [reportOrders, setReportOrders] = useState<PosOrder[]>([]);
  const [reportOrdersLoading, setReportOrdersLoading] = useState(true);
  const [reportOrdersError, setReportOrdersError] = useState('');
  const [cashAccounts, setCashAccounts] = useState<UniversalCashAccount[]>([]);
  const [cashClosings, setCashClosings] = useState<UniversalCashClosing[]>([]);
  const [cashLedger, setCashLedger] = useState<UniversalCashLedgerEntry[]>([]);
  const [cashAuditLoading, setCashAuditLoading] = useState(false);
  const [cashAuditError, setCashAuditError] = useState('');
  const [cashAccountFilter, setCashAccountFilter] = useState('ALL');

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

  const now = useMemo(() => new Date(), []);
  const cutoff = useMemo(() => {
    const now = new Date();
    return range === 'TODAY'
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
      : range === 'WEEK'
        ? now.getTime() - 7 * 86400000
        : range === 'MONTH'
          ? now.getTime() - 30 * 86400000
          : 0;
  }, [range]);

  useEffect(() => {
    let active = true;
    const loadAllReportOrders = async () => {
      setReportOrdersLoading(true);
      setReportOrdersError('');
      try {
        const allOrders: PosOrder[] = [];
        let cursor: string | null = null;
        let pageCount = 0;
        do {
          const query = new URLSearchParams({ limit: '500', to: new Date().toISOString() });
          if (cutoff > 0) query.set('from', new Date(cutoff).toISOString());
          if (cursor) query.set('cursor', cursor);
          const page = await apiRequest<{ orders: PosOrder[]; hasMore: boolean; nextCursor: string | null }>(`/pos/orders?${query.toString()}`);
          allOrders.push(...page.orders);
          cursor = page.hasMore ? page.nextCursor : null;
          pageCount += 1;
          if (cursor && pageCount >= 100) throw new Error('This report range contains more than 50,000 orders. Select a narrower date range.');
          if (page.hasMore && !cursor) throw new Error('Order history pagination returned no continuation cursor.');
        } while (cursor);
        if (active) setReportOrders(allOrders);
      } catch (error) {
        if (active) {
          setReportOrders([]);
          setReportOrdersError(error instanceof Error ? error.message : 'Unable to load complete order history.');
        }
      } finally {
        if (active) setReportOrdersLoading(false);
      }
    };
    void loadAllReportOrders();
    return () => { active = false; };
  }, [cutoff, orders]);


  useEffect(() => {
    if (!tenant?.id) {
      setCashAccounts([]);
      setCashClosings([]);
      setCashLedger([]);
      return;
    }
    let active = true;
    setCashAuditLoading(true);
    setCashAuditError('');
    Promise.all([
      listUniversalCashAccounts(tenant.id),
      listUniversalCashClosings(tenant.id),
      listUniversalCashLedger(tenant.id),
    ]).then(([accounts, closings, ledger]) => {
      if (!active) return;
      setCashAccounts(accounts);
      setCashClosings(closings.sort((a, b) => b.businessDate.localeCompare(a.businessDate) || b.closedAt.localeCompare(a.closedAt)));
      setCashLedger(ledger.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    }).catch((error) => {
      if (active) setCashAuditError(error instanceof Error ? error.message : 'Cash reconciliation data could not be loaded.');
    }).finally(() => {
      if (active) setCashAuditLoading(false);
    });
    return () => { active = false; };
  }, [tenant?.id, expenses.length, orders.length]);

  const cashAudit = useMemo(() => {
    const inRange = cashLedger.filter((entry) => {
      const timestamp = Date.parse(entry.createdAt || '');
      return Number.isFinite(timestamp) && timestamp >= cutoff && timestamp <= Date.now();
    });
    const accountRows = cashAccounts.map((account) => {
      const entries = cashLedger.filter((entry) => entry.accountId === account.id);
      const periodEntries = inRange.filter((entry) => entry.accountId === account.id);
      const validEntries = entries.filter((entry) => entry.entryType !== 'OPENING_BALANCE' && Number.isSafeInteger(Number(entry.amountMinor)) && Number(entry.amountMinor) >= 0);
      const allIn = validEntries.filter((entry) => entry.direction === 'IN').reduce((sum, entry) => sum + Number(entry.amountMinor), 0);
      const allOut = validEntries.filter((entry) => entry.direction === 'OUT').reduce((sum, entry) => sum + Number(entry.amountMinor), 0);
      const periodIn = periodEntries.filter((entry) => entry.direction === 'IN' && entry.entryType !== 'OPENING_BALANCE').reduce((sum, entry) => sum + Number(entry.amountMinor || 0), 0);
      const periodOut = periodEntries.filter((entry) => entry.direction === 'OUT' && entry.entryType !== 'OPENING_BALANCE').reduce((sum, entry) => sum + Number(entry.amountMinor || 0), 0);
      const latestClosing = cashClosings.find((closing) => closing.accountId === account.id);
      const expectedBalanceMinor = Number(account.openingBalanceMinor || 0) + allIn - allOut;
      return { account, entries, periodIn, periodOut, expectedBalanceMinor, latestClosing };
    });
    const unassigned = inRange.filter((entry) => !entry.accountId || !cashAccounts.some((account) => account.id === entry.accountId));
    const invalid = inRange.filter((entry) => !Number.isSafeInteger(Number(entry.amountMinor)) || Number(entry.amountMinor) < 0 || !['IN', 'OUT'].includes(entry.direction));
    return {
      accountRows,
      inRange,
      unassigned,
      invalid,
      totalIn: inRange.filter((entry) => entry.direction === 'IN' && entry.entryType !== 'OPENING_BALANCE').reduce((sum, entry) => sum + Number(entry.amountMinor || 0), 0),
      totalOut: inRange.filter((entry) => entry.direction === 'OUT' && entry.entryType !== 'OPENING_BALANCE').reduce((sum, entry) => sum + Number(entry.amountMinor || 0), 0),
    };
  }, [cashAccounts, cashClosings, cashLedger, cutoff]);

  const handleExportCashLedgerCsv = () => {
    const esc = (value: string) => '"' + value.replace(/"/g, '""') + '"';
    const header = 'Date,Account,EntryType,Direction,AmountBDT,Method,Category,Reference,Description,SourceId\n';
    const rows = cashAudit.inRange.map((entry) => {
      const account = cashAccounts.find((item) => item.id === entry.accountId);
      return [entry.createdAt, esc(account?.name || 'Unassigned'), entry.entryType, entry.direction, String(minorToBdt(entry.amountMinor)), entry.method, entry.category, esc(entry.reference || ''), esc(entry.description || ''), esc(entry.sourceId || '')].join(',');
    }).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bugichugi-cash-reconciliation-${range.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const report = useMemo(
    () =>
      calculateFinancialReport(reportOrders, expenses, ingredients, products, categories, {
        cutoffMs: cutoff,
        productSearch: search,
      }),
    [reportOrders, expenses, ingredients, products, categories, cutoff, search]
  );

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
          {reportOrdersLoading && <p className="text-[11px] text-neutral-500 mt-2">Loading complete order history from Cloudflare D1…</p>}
          {reportOrdersError && <p role="alert" className="text-xs text-red-600 mt-2">{reportOrdersError}</p>}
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
          <button type="button" onClick={() => setStatusMsg('')} aria-label="Dismiss notification"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center justify-between print:hidden">
          <span className="inline-flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Gross Sales (incl. VAT)',
            value: formatBDT(report.grossSalesMinor),
            sub: `${report.paidOrdersCount} paid · ${report.openOrdersCount} open${report.openReceivableMinor > 0 ? ` (${formatBDT(report.openReceivableMinor)} due)` : ''}`,
          },
          {
            label: 'Net Revenue (ex-VAT)',
            value: formatBDT(report.netRevenueExTaxMinor),
            sub: `Product Sales: ${formatBDT(report.netProductSalesExTaxAndServiceMinor)} · VAT: ${formatBDT(report.taxCollectedMinor)}`,
          },
          {
            label: report.isVerifiedProfit ? 'Verified Gross Profit' : 'Gross Profit (Partial / Est.)',
            value: formatBDT(report.grossProfitMinor),
            sub: `${report.grossMarginPct !== null ? `${report.grossMarginPct}% margin` : 'Margin N/A'} · COGS ${formatBDT(report.totalRecordedCogsMinor)}`,
          },
          {
            label: 'Est. Operating Profit*',
            value: formatBDT(report.estimatedOperatingProfitMinor),
            sub: `Overhead Exp: ${formatBDT(report.operatingOverheadExpensesMinor)}`,
          },
        ].map((c) => (
          <div key={c.label} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
            <div className="text-xs text-neutral-500">{c.label}</div>
            <div className="font-display text-xl font-bold font-mono tabular-nums mt-1">{c.value}</div>
            <div className="text-[11px] text-neutral-500 mt-1">{c.sub}</div>
          </div>
        ))}
      </div>


      {/* Cash / Bank / Mobile Wallet Reconciliation */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-base">Cash, Bank &amp; Mobile Wallet Reconciliation</h2>
            <p className="text-xs text-neutral-500">Account-linked ledger movements and the latest recorded daily closing. Range: {range}.</p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <select value={cashAccountFilter} onChange={(event) => setCashAccountFilter(event.target.value)} className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs">
              <option value="ALL">All accounts</option>
              {cashAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
            <button type="button" onClick={handleExportCashLedgerCsv} disabled={cashAudit.inRange.length === 0} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs disabled:opacity-40">
              <Download className="w-3.5 h-3.5" /> Cash Ledger CSV
            </button>
          </div>
        </div>
        {cashAuditError && <p role="alert" className="text-xs text-red-600">{cashAuditError}</p>}
        {cashAuditLoading ? <p className="py-5 text-center text-xs text-neutral-500">Loading account ledger and closing records…</p> : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3"><div className="text-[10px] uppercase tracking-wide text-neutral-500">Ledger money in</div><div className="font-mono font-bold text-lg">{formatBDT(cashAudit.totalIn)}</div></div>
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3"><div className="text-[10px] uppercase tracking-wide text-neutral-500">Ledger money out</div><div className="font-mono font-bold text-lg">{formatBDT(cashAudit.totalOut)}</div></div>
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3"><div className="text-[10px] uppercase tracking-wide text-neutral-500">Ledger entries</div><div className="font-mono font-bold text-lg">{cashAudit.inRange.length}</div></div>
              <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3"><div className="text-[10px] uppercase tracking-wide text-neutral-500">Data exceptions</div><div className={`font-mono font-bold text-lg ${cashAudit.unassigned.length + cashAudit.invalid.length ? 'text-red-600' : 'text-emerald-600'}`}>{cashAudit.unassigned.length + cashAudit.invalid.length}</div></div>
            </div>
            {(cashAudit.unassigned.length > 0 || cashAudit.invalid.length > 0) && (
              <div role="alert" className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                {cashAudit.unassigned.length} ledger entry/entries have no matching account; {cashAudit.invalid.length} entry/entries contain invalid amount or direction data. Review before treating these totals as reconciled.
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500"><tr><th className="py-2 pr-3">Account</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3 text-right">Period In</th><th className="py-2 pr-3 text-right">Period Out</th><th className="py-2 pr-3 text-right">Current Ledger Balance</th><th className="py-2">Latest Closing</th></tr></thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {cashAudit.accountRows.filter((row) => cashAccountFilter === 'ALL' || row.account.id === cashAccountFilter).map(({ account, periodIn, periodOut, expectedBalanceMinor, latestClosing }) => (
                    <tr key={account.id}>
                      <td className="py-3 pr-3"><div className="font-semibold">{account.name}</div><div className="text-[10px] text-neutral-500">{account.isActive ? 'Active' : 'Inactive'}</div></td>
                      <td className="py-3 pr-3 text-neutral-500">{account.accountType.replace('_', ' ')}</td>
                      <td className="py-3 pr-3 text-right font-mono text-emerald-600">{formatBDT(periodIn)}</td>
                      <td className="py-3 pr-3 text-right font-mono text-red-600">{formatBDT(periodOut)}</td>
                      <td className="py-3 pr-3 text-right font-mono font-semibold">{formatBDT(expectedBalanceMinor)}</td>
                      <td className="py-3">{latestClosing ? <><div className={`font-medium ${latestClosing.varianceMinor === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>{latestClosing.varianceMinor === 0 ? 'Balanced' : `Variance ${formatBDT(latestClosing.varianceMinor)}`}</div><div className="text-[10px] text-neutral-500">{latestClosing.businessDate} · Counted {formatBDT(latestClosing.countedBalanceMinor)}</div></> : <span className="text-amber-600">No closing recorded</span>}</td>
                    </tr>
                  ))}
                  {cashAudit.accountRows.filter((row) => cashAccountFilter === 'ALL' || row.account.id === cashAccountFilter).length === 0 && <tr><td colSpan={6} className="py-6 text-center text-neutral-500">No cash or bank accounts configured.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="border-t border-neutral-200 dark:border-neutral-800 pt-3 space-y-2">
              {tenant?.id && <BankStatementReconciliation tenantId={tenant.id} accounts={cashAccounts} ledger={cashLedger} accountFilter={cashAccountFilter} />}
              <div className="text-xs font-semibold">Recent ledger activity</div>
              <div className="max-h-72 overflow-auto divide-y divide-neutral-100 dark:divide-neutral-800">
                {cashAudit.inRange.filter((entry) => cashAccountFilter === 'ALL' || entry.accountId === cashAccountFilter).slice(0, 30).map((entry) => (
                  <div key={entry.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0"><div className="font-medium truncate">{entry.description || entry.category || entry.entryType}</div><div className="text-[10px] text-neutral-500">{new Date(entry.createdAt).toLocaleString()} · {entry.method} · {cashAccounts.find((account) => account.id === entry.accountId)?.name || 'Unassigned account'}</div></div>
                    <div className={`font-mono font-semibold ${entry.direction === 'IN' ? 'text-emerald-600' : 'text-red-600'}`}>{entry.direction === 'IN' ? '+' : '-'}{formatBDT(entry.amountMinor)}</div>
                  </div>
                ))}
                {cashAudit.inRange.filter((entry) => cashAccountFilter === 'ALL' || entry.accountId === cashAccountFilter).length === 0 && <p className="py-5 text-center text-xs text-neutral-500">No ledger activity in this date range.</p>}
              </div>
            </div>
          </>
        )}
      </section>

      {/* Historical COGS Completeness Banner */}
      {report.totalLineItems > 0 && !report.isVerifiedProfit && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div className="space-y-1">
            <div className="font-semibold">
              Incomplete COGS Coverage ({report.cogsCoveragePct}% verified from historical recipe snapshots)
            </div>
            <div>
              Gross Profit above includes {report.partialItemCount} partial recipe line(s), {report.legacyItemCount} legacy estimate line(s), and{' '}
              {report.unavailableItemCount} uncosted item line(s) ({formatBDT(report.unavailableItemRevenueMinor)} revenue with unavailable cost). Do not treat partial/legacy totals as 100% verified profit.
            </div>
          </div>
        </div>
      )}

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
              <span className="text-neutral-500">Gross Billed Subtotal</span>
              <span className="font-mono tabular-nums">{formatBDT(report.grossBilledSubtotalMinor)}</span>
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
              <span className="text-neutral-500">Product Revenue (ex-VAT/Svc)</span>
              <span className="font-mono tabular-nums">{formatBDT(report.netProductSalesExTaxAndServiceMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Service Charge</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.serviceChargeMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">VAT Collected</span>
              <span className="font-mono tabular-nums font-semibold">{formatBDT(report.taxCollectedMinor)}</span>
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
            <div className="font-semibold text-neutral-700 dark:text-neutral-200">Historical COGS &amp; Profit</div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Verified Recipe COGS ({report.verifiedItemCount})</span>
              <span className="font-mono tabular-nums">-{formatBDT(report.verifiedRecipeCogsMinor)}</span>
            </div>
            {(report.partialRecipeCogsMinor > 0 || report.legacyEstimateCogsMinor > 0) && (
              <div className="flex justify-between">
                <span className="text-neutral-500">Partial / Legacy COGS ({report.partialItemCount + report.legacyItemCount})</span>
                <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  -{formatBDT(report.partialRecipeCogsMinor + report.legacyEstimateCogsMinor)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-neutral-500">Overhead Expenses</span>
              <span className="font-mono tabular-nums text-red-600">-{formatBDT(report.operatingOverheadExpensesMinor)}</span>
            </div>
            <div className="flex justify-between border-t border-neutral-200 dark:border-neutral-800 pt-1">
              <span className="font-semibold">Est. Operating Profit*</span>
              <span className="font-mono tabular-nums font-bold">{formatBDT(report.estimatedOperatingProfitMinor)}</span>
            </div>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-neutral-500">
        *Note: COGS is read strictly from saved historical order-item cost snapshots and never recalculated from later ingredient price edits.
        {report.ingredientPurchaseExpensesMinor > 0
          ? ` Logged Ingredient Purchase outlays (${formatBDT(report.ingredientPurchaseExpensesMinor)}) are shown in Expenses by Category and excluded from Operating Profit to prevent double counting against Recipe COGS.`
          : ' Operating overhead excludes ingredient procurement double-counting and statutory tax filings.'}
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
              <button type="button" onClick={() => setExpModal(false)} aria-label="Close expense dialog"><X className="w-4 h-4" /></button>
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
