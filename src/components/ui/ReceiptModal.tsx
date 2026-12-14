import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import type { PosOrder, TenantBusiness } from '../../types/domain';
import { formatBDT } from '../../utils/money';

interface ReceiptModalProps {
  order: PosOrder | null;
  tenant: TenantBusiness | null;
  onClose: () => void;
  initialMode?: 'RECEIPT' | 'KOT';
}

export function ReceiptModal({ order, tenant, onClose, initialMode = 'RECEIPT' }: ReceiptModalProps) {
  const [mode, setMode] = useState<'RECEIPT' | 'KOT'>(initialMode);
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode, order?.id]);

  if (!order) return null;

  const receiptContainerWidthClass =
    paperWidth === '58mm'
      ? 'mx-auto max-w-[232px] bg-white text-neutral-950 p-3.5 border border-neutral-200 rounded-lg font-mono text-[11px] space-y-2.5'
      : 'mx-auto max-w-[340px] bg-white text-neutral-950 p-5 border border-neutral-200 rounded-lg font-mono text-xs space-y-3';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:block print:p-0 print:bg-transparent">
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xl overflow-hidden flex flex-col max-h-[90vh] print:max-h-none print:overflow-visible print:border-0 print:shadow-none print:max-w-none print:bg-transparent">
        <div className="print:hidden flex items-center justify-between px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 gap-2">
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-sm text-neutral-950 dark:text-white truncate">
              {mode === 'KOT' ? 'Kitchen Order Ticket' : 'Order Receipt'} · {order.orderNumber}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div role="group" aria-label="Thermal paper width" className="inline-flex rounded-md border border-neutral-200 dark:border-neutral-700 p-0.5 bg-neutral-50 dark:bg-neutral-950">
              {(['80mm', '58mm'] as const).map((size) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={paperWidth === size}
                  onClick={() => setPaperWidth(size)}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-semibold transition-colors ${
                    paperWidth === size
                      ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-medium hover:bg-violet-700 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              {mode === 'KOT' ? 'Print KOT' : 'Print Receipt'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="print:hidden px-5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('RECEIPT')}
            className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === 'RECEIPT'
                ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-neutral-800'
            }`}
          >
            Customer Invoice
          </button>
          <button
            type="button"
            onClick={() => setMode('KOT')}
            className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === 'KOT'
                ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-neutral-800'
            }`}
          >
            Kitchen Ticket (KOT)
          </button>
        </div>

        <div className="overflow-y-auto p-5 bg-neutral-50 dark:bg-neutral-950 print:overflow-visible print:p-0 print:bg-transparent">
          {mode === 'KOT' ? (
            <div
              id="printable-receipt"
              data-paper={paperWidth}
              className={receiptContainerWidthClass}
            >
              <div className="text-center border-b border-dashed border-neutral-400 pb-3 space-y-1">
                <div className="text-[11px] font-bold tracking-widest uppercase">Kitchen Order Ticket</div>
                <div className="font-display font-bold text-xl tracking-tight">{order.orderNumber}</div>
                <div className="text-xs font-bold">
                  {order.orderType.replace('_', '-')}
                  {order.tableNumber ? ` · ${order.tableNumber}` : ''}
                  {order.guestCount > 0 ? ` · ${order.guestCount}G` : ''}
                </div>
                {order.priority === 'HIGH' && (
                  <div className="text-[11px] font-bold uppercase tracking-wider border border-neutral-900 py-0.5 mt-1">
                    *** HIGH PRIORITY / RUSH ***
                  </div>
                )}
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-neutral-300 pb-2.5">
                <div className="flex justify-between">
                  <span>Fired:</span>
                  <span>{new Date(order.createdAt).toLocaleTimeString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Server / Cashier:</span>
                  <span>{order.staffName}</span>
                </div>
                {order.customerName && (
                  <div className="flex justify-between">
                    <span>Guest:</span>
                    <span>{order.customerName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Station Status:</span>
                  <span className="font-bold">{order.kitchenStatus}</span>
                </div>
              </div>

              <div className="space-y-2.5 border-b border-dashed border-neutral-300 pb-3">
                <div className="flex justify-between font-bold text-[11px] uppercase text-neutral-600">
                  <span>Qty & Dish</span>
                  <span>Prep</span>
                </div>
                {order.items.map((it) => (
                  <div key={it.id} className="space-y-0.5 pb-1.5 border-b border-dotted border-neutral-200 last:border-b-0">
                    <div className="flex items-start justify-between gap-2 text-sm font-bold">
                      <span>
                        {it.quantity}x {it.productName}
                      </span>
                      <span className="text-xs font-normal">[ ]</span>
                    </div>
                    {it.variationName && it.variationName !== 'Standard' && (
                      <div className="text-[11px] pl-4 font-semibold">Size / Var: {it.variationName}</div>
                    )}
                    {it.addonNames.length > 0 && (
                      <div className="text-[11px] pl-4">+ Add-ons: {it.addonNames.join(', ')}</div>
                    )}
                    {it.notes && (
                      <div className="text-[11px] pl-4 font-semibold">Note: {it.notes}</div>
                    )}
                  </div>
                ))}
              </div>

              {order.notes && (
                <div className="p-2 border border-neutral-300 rounded text-[11px] font-semibold">
                  KITCHEN NOTE: {order.notes}
                </div>
              )}

              <div className="text-center text-[10px] text-neutral-500 pt-1">
                Total Units: {order.items.reduce((sum, it) => sum + it.quantity, 0)} · {tenant?.name || 'Bugichugi POS'}
              </div>
            </div>
          ) : (
            <div
              id="printable-receipt"
              data-paper={paperWidth}
              className={receiptContainerWidthClass}
            >
              <div className="text-center border-b border-dashed border-neutral-300 pb-3 space-y-1">
                <div className="font-display font-bold text-base tracking-tight">
                  {tenant?.name || 'Bugichugi POS Outlet'}
                </div>
                <div className="text-[11px] text-neutral-600">{tenant?.address || 'Dhaka, Bangladesh'}</div>
                {tenant?.phone && <div className="text-[11px] text-neutral-600">{tenant.phone}</div>}
                {tenant?.businessHours && (
                  <div className="text-[10px] text-neutral-500">Hours: {tenant.businessHours}</div>
                )}
                <div className="text-[10px] text-neutral-500 pt-1">
                  OFFICIAL TAX INVOICE
                </div>
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-neutral-300 pb-2.5">
                <div className="flex justify-between">
                  <span>Order No:</span>
                  <span className="font-semibold">{order.orderNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>{new Date(order.createdAt).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Type:</span>
                  <span>
                    {order.orderType.replace('_', '-')}
                    {order.tableNumber ? ` · ${order.tableNumber}` : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Cashier:</span>
                  <span>{order.staffName}</span>
                </div>
                {order.customerName && (
                  <div className="flex justify-between">
                    <span>Guest:</span>
                    <span>{order.customerName}</span>
                  </div>
                )}
              </div>

              <div className="space-y-2 border-b border-dashed border-neutral-300 pb-2.5">
                <div className="flex justify-between font-semibold text-[11px] text-neutral-600">
                  <span>Item</span>
                  <span>Amount</span>
                </div>
                {order.items.map((it) => (
                  <div key={it.id} className="space-y-0.5">
                    <div className="flex justify-between gap-2">
                      <span>
                        {it.quantity}x {it.productName}
                        {it.variationName && it.variationName !== 'Standard' ? ` (${it.variationName})` : ''}
                      </span>
                      <span className="tabular-nums shrink-0">{formatBDT(it.lineTotalMinor)}</span>
                    </div>
                    {it.addonNames.length > 0 && (
                      <div className="text-[10px] text-neutral-500 pl-3">+ {it.addonNames.join(', ')}</div>
                    )}
                    {it.itemDiscountMinor > 0 && (
                      <div className="text-[10px] text-neutral-600 pl-3">Item Discount: -{formatBDT(it.itemDiscountMinor)}</div>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-neutral-300 pb-2.5">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatBDT(order.subtotalMinor)}</span>
                </div>
                {order.itemDiscountsMinor > 0 && (
                  <div className="flex justify-between">
                    <span>Item Discounts</span>
                    <span className="tabular-nums">-{formatBDT(order.itemDiscountsMinor)}</span>
                  </div>
                )}
                {order.billDiscountMinor > 0 && (
                  <div className="flex justify-between">
                    <span>Bill Discount</span>
                    <span className="tabular-nums">-{formatBDT(order.billDiscountMinor)}</span>
                  </div>
                )}
                {order.serviceChargeMinor > 0 && (
                  <div className="flex justify-between">
                    <span>Service Charge</span>
                    <span className="tabular-nums">{formatBDT(order.serviceChargeMinor)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>VAT / Tax</span>
                  <span className="tabular-nums">{formatBDT(order.taxMinor)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-neutral-200">
                  <span>TOTAL</span>
                  <span className="tabular-nums">{formatBDT(order.totalMinor)}</span>
                </div>
              </div>

              <div className="space-y-1 text-[11px] border-b border-dashed border-neutral-300 pb-2.5">
                <div className="font-semibold text-neutral-700">Payment Records</div>
                {order.payments.length === 0 ? (
                  <div className="text-neutral-500">Unpaid / Open Tab</div>
                ) : (
                  order.payments.map((p) => (
                    <div key={p.id} className="flex justify-between gap-2">
                      <span>
                        {p.method}{' '}
                        {p.verificationStatus === 'VERIFIED'
                          ? '(Verified)'
                          : '(Manual Record)'}
                      </span>
                      <span className="tabular-nums shrink-0">{formatBDT(p.amountMinor)}</span>
                    </div>
                  ))
                )}
                {order.totalMinor > order.paidMinor && order.status !== 'VOIDED' && order.status !== 'REFUNDED' && (
                  <div className="flex justify-between font-semibold text-amber-700">
                    <span>Balance Due</span>
                    <span className="tabular-nums">{formatBDT(order.totalMinor - order.paidMinor)}</span>
                  </div>
                )}
                {order.changeMinor > 0 && (
                  <div className="flex justify-between font-semibold">
                    <span>Change Given</span>
                    <span className="tabular-nums">{formatBDT(order.changeMinor)}</span>
                  </div>
                )}
              </div>

              <div className="text-center text-[10px] text-neutral-500 space-y-1 pt-1">
                {tenant?.receiptFooter && (
                  <div className="text-[11px] text-neutral-700 font-medium pb-1">{tenant.receiptFooter}</div>
                )}
                <div>
                  Order: {order.status} · Payment: {(order.paymentStatus || (order.status === 'PAID' ? 'PAID' : 'UNPAID')).replace('_', ' ')} · Sync: {order.syncState}
                </div>
                <div className="truncate">Ref UUID: {order.clientUuid}</div>
                <div className="pt-1 font-medium text-neutral-700">Powered by Bugichugi POS · Bugichugi Digital</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
