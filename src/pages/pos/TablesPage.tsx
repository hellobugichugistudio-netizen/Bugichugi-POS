import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, ArrowRightLeft, CalendarClock, Receipt, CheckCircle2, Plus, AlertCircle, X, Printer } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/api';
import { formatBDT } from '../../utils/money';
import { ReceiptModal } from '../../components/ui/ReceiptModal';
import { listUniversalCashAccounts, type UniversalCashAccount } from '../../services/universalBusiness';
import type { RestaurantTable, PaymentMethod, PosOrder } from '../../types/domain';

export function TablesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { tenant, tables, orders, setActiveTableForPos, settleOrder, refreshData } = usePos();

  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RestaurantTable['status']>('ALL');
  const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(null);
  const [seatGuestsCount, setSeatGuestsCount] = useState<number>(2);
  const [transferTargetId, setTransferTargetId] = useState<string>('');
  const [reserveName, setReserveName] = useState('');
  const [reserveTime, setReserveTime] = useState('19:30');
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('CASH');
  const [cashAccounts, setCashAccounts] = useState<UniversalCashAccount[]>([]);
  const [settleAccountId, setSettleAccountId] = useState('');
  const [splitCount, setSplitCount] = useState<number>(1);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [addTableOpen, setAddTableOpen] = useState(false);
  const [newTableForm, setNewTableForm] = useState({ tableNumber: '', section: 'Main Dining', capacity: '4' });
  const [printOrder, setPrintOrder] = useState<PosOrder | null>(null);

  useEffect(() => {
    if (!tenant?.id) { setCashAccounts([]); return; }
    let active = true;
    void listUniversalCashAccounts(tenant.id).then((accounts) => {
      if (!active) return;
      const enabled = accounts.filter((account) => account.isActive);
      setCashAccounts(enabled);
      setSettleAccountId((current) => current || enabled.find((account) => account.accountType === 'CASH')?.id || '');
    }).catch(() => { if (active) setCashAccounts([]); });
    return () => { active = false; };
  }, [tenant?.id]);

  const requiredAccountType: UniversalCashAccount['accountType'] =
    settleMethod === 'CASH' ? 'CASH' : settleMethod === 'BKASH' || settleMethod === 'NAGAD' ? 'MOBILE_WALLET' : 'BANK';
  const eligibleAccounts = cashAccounts.filter((account) => account.accountType === requiredAccountType);

  const sections = ['ALL', ...Array.from(new Set(tables.map((t) => t.section)))];
  const filteredTables = tables
    .filter((t) => (sectionFilter === 'ALL' ? true : t.section === sectionFilter))
    .filter((t) => (statusFilter === 'ALL' ? true : t.status === statusFilter));

  const activeOrder = selectedTable?.activeOrderId
    ? orders.find((o) => o.id === selectedTable.activeOrderId || o.clientUuid === selectedTable.activeOrderId)
    : undefined;

  const openOrderInPos = (tbl: RestaurantTable) => {
    setActiveTableForPos(tbl.id);
    navigate('/pos/counter');
  };

  const handleUpdateTable = async (tblId: string, body: Record<string, unknown>) => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await apiRequest(`/pos/tables/${tblId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      await refreshData();
      setSelectedTable(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update table.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransfer = async () => {
    if (!selectedTable || !transferTargetId || submitting) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await apiRequest('/pos/tables/transfer', {
        method: 'POST',
        body: JSON.stringify({ fromTableId: selectedTable.id, toTableId: transferTargetId }),
      });
      setStatusMsg(`Transferred ${selectedTable.tableNumber} successfully.`);
      setSelectedTable(null);
      setTransferTargetId('');
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to transfer table.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleTableBill = async () => {
    if (!activeOrder || submitting) return;
    const balanceDueMinor = Math.max(0, activeOrder.totalMinor - activeOrder.paidMinor);
    if (balanceDueMinor <= 0) {
      setErrorMsg('This order already has zero remaining balance due.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const splitPrefix = 'MANUAL-SPLIT';
      const count = Math.max(1, splitCount);
      const perSplitMinor = Math.ceil(balanceDueMinor / count);
      const payments = Array.from({ length: count })
        .map((_, i) => ({
          method: settleMethod,
          amountMinor:
            i === count - 1
              ? Math.max(0, balanceDueMinor - perSplitMinor * (count - 1))
              : perSplitMinor,
          reference: `${splitPrefix}-${i + 1}`,
          accountId: settleAccountId,
        }))
        .filter((p) => p.amountMinor > 0);
      if (!settleAccountId || !eligibleAccounts.some((account) => account.id === settleAccountId)) throw new Error('Select an active account matching the payment method.');
      const key = `tbl_${activeOrder.clientUuid.slice(0, 8)}_${Date.now().toString(36)}`;
      const res = await settleOrder(activeOrder.id || activeOrder.clientUuid, payments, key);
      setStatusMsg(
        `Settled ${activeOrder.orderNumber} (${count} split payment${count > 1 ? 's' : ''} · ${res.syncState === 'SYNCED' ? 'Synced' : 'Queued Offline'}).`
      );
      setSelectedTable(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to settle table bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const tableNum = newTableForm.tableNumber.trim();
      await apiRequest('/pos/tables', {
        method: 'POST',
        body: JSON.stringify({
          tableNumber: tableNum,
          section: newTableForm.section,
          capacity: Number(newTableForm.capacity) || 4,
        }),
      });
      setAddTableOpen(false);
      setNewTableForm({ tableNumber: '', section: 'Main Dining', capacity: '4' });
      setStatusMsg(`Added dining table ${tableNum}.`);
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add table.');
    } finally {
      setSubmitting(false);
    }
  };

  const counts = {
    AVAILABLE: tables.filter((t) => t.status === 'AVAILABLE').length,
    OCCUPIED: tables.filter((t) => t.status === 'OCCUPIED').length,
    BILL_PENDING: tables.filter((t) => t.status === 'BILL_PENDING').length,
    RESERVED: tables.filter((t) => t.status === 'RESERVED').length,
  };

  const canManageTables = user?.role === 'OWNER' || user?.role === 'MANAGER' || user?.role === 'SUPER_ADMIN';

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Table &amp; Floor Management</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Available: {counts.AVAILABLE} · Occupied: {counts.OCCUPIED} · Bill Pending: {counts.BILL_PENDING} · Reserved: {counts.RESERVED}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 overflow-x-auto">
            {sections.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSectionFilter(sec)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  sectionFilter === sec ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'
                }`}
              >
                {sec === 'ALL' ? 'All Sections' : sec}
              </button>
            ))}
          </div>
          <select
            aria-label="Filter by table status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | RestaurantTable['status'])}
            className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium"
          >
            <option value="ALL">All Statuses</option>
            <option value="AVAILABLE">Available ({counts.AVAILABLE})</option>
            <option value="OCCUPIED">Occupied ({counts.OCCUPIED})</option>
            <option value="BILL_PENDING">Bill Pending ({counts.BILL_PENDING})</option>
            <option value="RESERVED">Reserved ({counts.RESERVED})</option>
          </select>
          {canManageTables && (
            <button
              type="button"
              onClick={() => setAddTableOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Add Table
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {statusMsg}
          </span>
          <button type="button" onClick={() => setStatusMsg('')} aria-label="Dismiss notification">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filteredTables.length === 0 ? (
          <div className="col-span-full p-10 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-center text-xs text-neutral-500">
            {tables.length === 0
              ? 'No dining tables configured yet. Add a table to start floor & dine-in tracking.'
              : 'No dining tables match the selected floor section.'}
          </div>
        ) : (
          filteredTables.map((tbl) => {
            const order = tbl.activeOrderId ? orders.find((o) => o.id === tbl.activeOrderId || o.clientUuid === tbl.activeOrderId) : null;
            const statusStyle =
              tbl.status === 'AVAILABLE'
                ? 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900'
                : tbl.status === 'OCCUPIED'
                  ? 'border-violet-500 bg-violet-50/40 dark:bg-violet-950/25'
                  : tbl.status === 'BILL_PENDING'
                    ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/25'
                    : 'border-sky-500 bg-sky-50/40 dark:bg-sky-950/25';

            return (
              <button
                key={tbl.id}
                type="button"
                onClick={() => {
                  setSeatGuestsCount(Math.min(tbl.capacity, Math.max(1, tbl.guestCount || 2)));
                  setSelectedTable(tbl);
                }}
                className={`p-5 rounded-xl border text-left transition-colors hover:border-violet-600 flex flex-col justify-between gap-4 ${statusStyle}`}
              >
                <div className="flex items-start justify-between w-full">
                  <div>
                    <div className="font-display font-bold text-lg">{tbl.tableNumber}</div>
                    <div className="text-xs text-neutral-500">{tbl.section}</div>
                  </div>
                  <span className="text-xs font-medium">{tbl.status.replace('_', ' ')}</span>
                </div>

                <div className="space-y-1 text-xs text-neutral-600 dark:text-neutral-300 w-full">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {tbl.guestCount > 0 ? `${tbl.guestCount} / ${tbl.capacity} guests` : `Seats ${tbl.capacity}`}
                    </span>
                  </div>
                  {order && (
                    <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between font-mono text-[11px]">
                      <span>
                        {order.orderNumber} · {order.kitchenStatus}
                      </span>
                      <span className="font-semibold tabular-nums text-violet-700 dark:text-violet-400">
                        {formatBDT(order.totalMinor)}
                      </span>
                    </div>
                  )}
                  {tbl.status === 'RESERVED' && tbl.reservationName && (
                    <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 text-[11px] text-sky-700 dark:text-sky-300">
                      Reserved: {tbl.reservationName} · {tbl.reservationTime}
                    </div>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Table Workflow Modal */}
      {selectedTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-lg">
                  Table {selectedTable.tableNumber} · {selectedTable.section}
                </h3>
                <p className="text-xs text-neutral-500">
                  Status: {selectedTable.status.replace('_', ' ')} · Capacity: {selectedTable.capacity}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedTable(null)} aria-label="Close table workflow dialog" className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openOrderInPos(selectedTable)}
                className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
              >
                {activeOrder ? 'Add Items in POS Counter' : 'Start New Order for Table'}
              </button>
              {selectedTable.status === 'RESERVED' && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    void handleUpdateTable(selectedTable.id, {
                      status: 'OCCUPIED',
                      guestCount: seatGuestsCount,
                      reservationName: null,
                      reservationTime: null,
                    })
                  }
                  className="px-3.5 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50"
                >
                  Check-In Party ({seatGuestsCount} Guests)
                </button>
              )}
              {selectedTable.status !== 'AVAILABLE' && !activeOrder && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleUpdateTable(selectedTable.id, { status: 'AVAILABLE', guestCount: 0, reservationName: null, reservationTime: null })}
                  className="px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium disabled:opacity-50"
                >
                  Mark Available
                </button>
              )}
              {selectedTable.status === 'OCCUPIED' && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleUpdateTable(selectedTable.id, { status: 'BILL_PENDING' })}
                  className="px-3.5 py-2 rounded-lg border border-amber-400 text-amber-700 dark:text-amber-300 text-xs font-medium disabled:opacity-50"
                >
                  Mark Bill Pending
                </button>
              )}
            </div>

            {selectedTable.status === 'AVAILABLE' && (
              <div className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-medium flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-violet-600" />
                  Seat Walk-In Guests
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={selectedTable.capacity}
                    value={seatGuestsCount}
                    onChange={(e) => setSeatGuestsCount(Math.max(1, Math.min(selectedTable.capacity, Number(e.target.value) || 1)))}
                    className="w-16 px-2 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-mono text-center"
                  />
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleUpdateTable(selectedTable.id, { status: 'OCCUPIED', guestCount: seatGuestsCount })}
                    className="px-3 py-1.5 rounded-lg bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold disabled:opacity-50"
                  >
                    Seat Party
                  </button>
                </div>
              </div>
            )}

            {activeOrder && (
              <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-violet-600" />
                    Active Order {activeOrder.orderNumber} · {activeOrder.kitchenStatus}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPrintOrder(activeOrder)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 dark:text-violet-400 hover:underline"
                    >
                      <Printer className="w-3 h-3" /> Pre-Bill / KOT
                    </button>
                    <span className="font-mono text-sm tabular-nums">{formatBDT(activeOrder.totalMinor)}</span>
                  </div>
                </div>
                <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-1">
                  {activeOrder.items.map((it) => (
                    <div key={it.id} className="flex justify-between">
                      <span>{it.quantity}x {it.productName}</span>
                      <span className="font-mono">{formatBDT(it.lineTotalMinor)}</span>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <select
                    value={settleMethod}
                    onChange={(e) => {
                      const method = e.target.value as PaymentMethod;
                      const accountType = method === 'CASH' ? 'CASH' : method === 'BKASH' || method === 'NAGAD' ? 'MOBILE_WALLET' : 'BANK';
                      setSettleMethod(method);
                      setSettleAccountId(cashAccounts.find((account) => account.accountType === accountType)?.id || '');
                    }}
                    className="px-2 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
                  >
                    <option value="CASH">Cash</option>
                    <option value="BKASH">bKash (Manual)</option>
                    <option value="NAGAD">Nagad (Manual)</option>
                    <option value="CARD">Card (Manual)</option>
                  </select>
                  <select
                    aria-label="Deposit settlement into account"
                    value={settleAccountId}
                    onChange={(e) => setSettleAccountId(e.target.value)}
                    className="px-2 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
                  >
                    <option value="">Select account</option>
                    {eligibleAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                  </select>
                  <select
                    value={splitCount}
                    onChange={(e) => setSplitCount(Number(e.target.value))}
                    className="px-2 py-1.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs"
                  >
                    <option value={1}>Full Bill (1)</option>
                    <option value={2}>Split 2 Ways</option>
                    <option value={3}>Split 3 Ways</option>
                    <option value={4}>Split 4 Ways</option>
                  </select>
                  <button
                    type="button"
                    disabled={submitting || !settleAccountId || eligibleAccounts.length === 0}
                    onClick={() => void handleSettleTableBill()}
                    className="px-3 py-1.5 rounded bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submitting ? 'Settling...' : 'Settle Bill'}
                  </button>
                </div>
              </div>
            )}

            {/* Transfer Table */}
            {selectedTable.status !== 'AVAILABLE' && (
              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer Table
                </div>
                <div className="flex gap-2">
                  <select
                    value={transferTargetId}
                    onChange={(e) => setTransferTargetId(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
                  >
                    <option value="">Select Available Target Table</option>
                    {tables
                      .filter((t) => t.status === 'AVAILABLE' && t.id !== selectedTable.id)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.tableNumber} ({t.section}, seats {t.capacity})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!transferTargetId || submitting}
                    onClick={() => void handleTransfer()}
                    className="px-3.5 py-2 rounded-lg bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold disabled:opacity-40"
                  >
                    Transfer
                  </button>
                </div>
              </div>
            )}

            {/* Table Reservation Record */}
            {selectedTable.status === 'AVAILABLE' && (
              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5" /> Create Reservation Record
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Guest Name"
                    value={reserveName}
                    onChange={(e) => setReserveName(e.target.value)}
                    className="col-span-2 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
                  />
                  <input
                    type="time"
                    value={reserveTime}
                    onChange={(e) => setReserveTime(e.target.value)}
                    className="px-2 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                  />
                </div>
                <button
                  type="button"
                  disabled={!reserveName.trim() || submitting}
                  onClick={() =>
                    void handleUpdateTable(selectedTable.id, {
                      status: 'RESERVED',
                      reservationName: reserveName.trim(),
                      reservationTime: reserveTime,
                    })
                  }
                  className="px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold disabled:opacity-40"
                >
                  Save Reservation
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {addTableOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleCreateTable(e)} className="w-full max-w-sm rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Add Dining Table</h3>
              <button type="button" onClick={() => setAddTableOpen(false)} aria-label="Close add dining table dialog"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-xs font-medium">Table Number</label>
              <input
                type="text"
                required
                placeholder="e.g. T-05 or VIP-01"
                value={newTableForm.tableNumber}
                onChange={(e) => setNewTableForm((f) => ({ ...f, tableNumber: e.target.value }))}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Floor Section</label>
              <input
                type="text"
                required
                placeholder="e.g. Main Dining, Rooftop, Terrace"
                value={newTableForm.section}
                onChange={(e) => setNewTableForm((f) => ({ ...f, section: e.target.value }))}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Seating Capacity</label>
              <input
                type="number"
                required
                min={1}
                max={40}
                value={newTableForm.capacity}
                onChange={(e) => setNewTableForm((f) => ({ ...f, capacity: e.target.value }))}
                className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddTableOpen(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Saving...' : 'Save Table'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ReceiptModal
        order={printOrder}
        tenant={tenant}
        initialMode="RECEIPT"
        onClose={() => setPrintOrder(null)}
      />
    </div>
  );
}
