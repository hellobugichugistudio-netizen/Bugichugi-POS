import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Wifi, WifiOff, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { formatBDT } from '../../utils/money';
import { SAMPLE_MENU_ITEMS } from '../../data/sampleWalkthrough';

export type ShowcaseModuleKey =
  | 'pos'
  | 'dashboard'
  | 'inventory'
  | 'orders'
  | 'customers'
  | 'analytics'
  | 'employees'
  | 'payments';

const MODULES: Array<{ key: ShowcaseModuleKey; label: string; summary: string }> = [
  { key: 'pos', label: 'POS Terminal', summary: 'Counter billing with dine-in tables, variations, BDT minor-unit math, and manual tender recording.' },
  { key: 'dashboard', label: 'Sales Dashboard', summary: 'Shift sales composition, kitchen ticket pacing, and offline sync readiness at a glance.' },
  { key: 'inventory', label: 'Inventory Management', summary: 'Ingredient stock ledger synced with recipe BOM conversions and low-stock thresholds.' },
  { key: 'orders', label: 'Order Management', summary: 'Live Kitchen Display progression from PENDING through PREPARING, READY, and SERVED.' },
  { key: 'customers', label: 'Customer Management', summary: 'Guest CRM directory tracking visit cadence, segments, and loyalty balance adjustments.' },
  { key: 'analytics', label: 'Business Analytics', summary: 'Historical recipe cost snapshots captured at sale time for accurate dish margin visibility.' },
  { key: 'employees', label: 'Employee Management', summary: 'Role-isolated accounts for Owners, Managers, Cashiers, and Kitchen Staff with shift status.' },
  { key: 'payments', label: 'Payment Management', summary: 'Reconciliation-ready tender ledger supporting Cash, bKash, Nagad, Card, and Bank Transfer.' },
];

export function HeroProductPreview() {
  const [mode, setMode] = useState<'COUNTER' | 'OFFLINE' | 'COSTS'>('COUNTER');
  const [sampleQty, setSampleQty] = useState(2);

  const unitPrice = 48000;
  const subtotal = unitPrice * sampleQty;
  const vat = Math.round(subtotal * 0.05);
  const total = subtotal + vat;

  return (
    <div className="min-w-0 w-full max-w-full border border-neutral-200 dark:border-neutral-800 rounded-lg bg-white dark:bg-[#111113] overflow-hidden">
      {/* Top Window Chrome */}
      <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-950 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs min-w-0">
          <span className="font-semibold truncate">Restaurant Counter Preview</span>
          <span className="text-neutral-500" aria-hidden="true">·</span>
          <span className="text-neutral-400 truncate hidden sm:inline">Illustrative Sample Data</span>
        </div>

        <div className="flex items-center gap-1 bg-neutral-900 p-0.5 rounded border border-neutral-800 shrink-0 max-w-full overflow-x-auto">
          {(
            [
              { id: 'COUNTER', label: 'POS' },
              { id: 'OFFLINE', label: 'Offline Queue' },
              { id: 'COSTS', label: 'Cost Snapshot' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                mode === tab.id ? 'bg-[#A78BFA] text-neutral-950 font-semibold' : 'text-neutral-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {mode === 'COUNTER' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SAMPLE_MENU_ITEMS.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSampleQty((q) => (q >= 9 ? 1 : q + 1))}
                  className="text-left p-3.5 rounded-md border border-neutral-200 dark:border-neutral-800 hover:border-[#A78BFA] transition-colors bg-neutral-50/70 dark:bg-neutral-950"
                >
                  <div className="text-[11px] text-neutral-500 truncate">{item.category}</div>
                  <div className="text-sm font-semibold text-neutral-950 dark:text-white mt-0.5 truncate">{item.name}</div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[#6D28D9] dark:text-[#A78BFA] mt-2">
                    {formatBDT(item.priceMinor)}
                  </div>
                </button>
              ))}
            </div>

            <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-neutral-500">Dine-In · Table T-04 · Click menu cards to test BDT counter math</div>
                <div className="flex flex-wrap items-baseline gap-3 text-sm">
                  <span className="font-semibold text-neutral-950 dark:text-white font-mono tabular-nums">
                    {sampleQty} × Items
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">|</span>
                  <span className="text-xs text-neutral-600 dark:text-neutral-400 font-mono tabular-nums">
                    VAT 5%: {formatBDT(vat)}
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">|</span>
                  <span className="font-bold text-neutral-950 dark:text-white font-mono tabular-nums">
                    Total {formatBDT(total)}
                  </span>
                </div>
              </div>
              <Link
                to="/walkthrough"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-900 dark:text-white hover:border-neutral-950 dark:hover:border-white whitespace-nowrap shrink-0"
              >
                Open Interactive Preview
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </>
        )}

        {mode === 'OFFLINE' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-950 dark:text-white">
                <WifiOff className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                <span>IndexedDB Queue · Connection Interruption Resilience</span>
              </div>
              <span className="text-xs font-mono text-amber-700 dark:text-amber-400">Queued Offline</span>
            </div>
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
              {[
                { id: 'ORD-2091', mode: 'Dine-In · T-03', total: 118000, state: 'PENDING_SYNC' },
                { id: 'ORD-2090', mode: 'Takeaway · Counter', total: 48000, state: 'PENDING_SYNC' },
                { id: 'ORD-2089', mode: 'Dine-In · T-01', total: 96000, state: 'SYNCED' },
              ].map((row) => (
                <div key={row.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-mono font-semibold text-neutral-950 dark:text-white">{row.id}</span>
                    <span className="text-neutral-500 ml-2">{row.mode}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span>{formatBDT(row.total)}</span>
                    <span className={row.state === 'SYNCED' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {row.state}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-neutral-500 leading-relaxed">
              Queued orders include deterministic UUID idempotency keys and never duplicate recipe deductions when connectivity returns.
            </p>
          </div>
        )}

        {mode === 'COSTS' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="text-xs font-semibold text-neutral-950 dark:text-white">
                Historical Recipe Cost Snapshot (Captured at Sale)
              </div>
              <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">RECIPE_BOM · VERIFIED</span>
            </div>
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
              {[
                { ingredient: 'Basmati Rice', qty: '220 g', cost: 4840 },
                { ingredient: 'Mutton Cut', qty: '180 g', cost: 16200 },
                { ingredient: 'Pure Ghee & Spice Blend', qty: '25 ml + 15 g', cost: 4160 },
              ].map((line) => (
                <div key={line.ingredient} className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-neutral-800 dark:text-neutral-200">{line.ingredient}</span>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span className="text-neutral-500">{line.qty}</span>
                    <span className="font-semibold text-neutral-950 dark:text-white">{formatBDT(line.cost)}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between text-xs pt-2 border-t border-neutral-200 dark:border-neutral-800 font-mono tabular-nums">
              <span className="text-neutral-500">Immutable Snapshot Total</span>
              <span className="font-bold text-[#6D28D9] dark:text-[#A78BFA]">Cost {formatBDT(25200)} / Sale {formatBDT(48000)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ProductShowcase() {
  const [activeKey, setActiveKey] = useState<ShowcaseModuleKey>('pos');
  const activeModule = MODULES.find((m) => m.key === activeKey) || MODULES[0];

  return (
    <div className="min-w-0 w-full max-w-full border border-neutral-200 dark:border-neutral-800 rounded-lg bg-white dark:bg-[#111113] overflow-hidden">
      {/* Module Switcher */}
      <div className="border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 bg-neutral-50 dark:bg-neutral-950 flex items-center gap-2 overflow-x-auto">
        {MODULES.map((mod) => {
          const selected = mod.key === activeKey;
          return (
            <button
              key={mod.key}
              type="button"
              onClick={() => setActiveKey(mod.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selected
                  ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 font-semibold'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
              }`}
            >
              {mod.label}
            </button>
          );
        })}
      </div>

      {/* Module Explanation + Structured UI Screen */}
      <div className="p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h3 className="font-display text-lg font-bold text-neutral-950 dark:text-white">{activeModule.label}</h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">{activeModule.summary}</p>
          </div>
          <span className="text-xs font-mono text-neutral-500 whitespace-nowrap shrink-0">
            Illustrative Interface Preview
          </span>
        </div>

        {activeKey === 'pos' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-3">
              {SAMPLE_MENU_ITEMS.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="text-[11px] text-neutral-500">{item.category}</div>
                    <div className="font-semibold text-sm text-neutral-950 dark:text-white mt-0.5">{item.name}</div>
                    <div className="text-[11px] text-neutral-500 mt-1">{item.recipeNote}</div>
                  </div>
                  <div className="font-mono text-sm font-bold text-[#6D28D9] dark:text-[#A78BFA]">{formatBDT(item.priceMinor)}</div>
                </div>
              ))}
            </div>
            <div className="lg:col-span-5 p-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-950 space-y-4">
              <div className="flex items-center justify-between text-xs border-b border-neutral-200 dark:border-neutral-800 pb-2.5">
                <span className="font-semibold">Bill #ORD-2092 · Table T-05</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                  <Wifi className="w-3.5 h-3.5" /> Synced
                </span>
              </div>
              <div className="space-y-2 text-xs font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-sans">2 × Kacchi Mutton Biryani</span>
                  <span>{formatBDT(96000)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans">2 × Mint Masala Borhani</span>
                  <span>{formatBDT(22000)}</span>
                </div>
                <div className="flex justify-between text-neutral-500 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <span className="font-sans">VAT (5%) + Service (5%)</span>
                  <span>{formatBDT(11800)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <span className="font-sans">Total Payable</span>
                  <span>{formatBDT(129800)}</span>
                </div>
              </div>
              <div className="text-[11px] text-neutral-500">
                Supports Cash, bKash, Nagad, Card &amp; Bank Transfer manual counter reconciliation.
              </div>
            </div>
          </div>
        )}

        {activeKey === 'dashboard' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono tabular-nums">
              {[
                { label: 'Shift Sales (Sample)', value: formatBDT(6485000), sub: '48 paid tickets' },
                { label: 'Average Ticket', value: formatBDT(135100), sub: 'Dine-In + Takeaway' },
                { label: 'Recipe Cost Coverage', value: '96%', sub: 'Verified BOM snapshots' },
                { label: 'Offline Queue', value: '0 Pending', sub: 'Cloudflare D1 synchronized' },
              ].map((stat) => (
                <div key={stat.label} className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950">
                  <div className="font-sans text-xs text-neutral-500">{stat.label}</div>
                  <div className="text-lg font-bold text-neutral-950 dark:text-white mt-1">{stat.value}</div>
                  <div className="font-sans text-[11px] text-neutral-500 mt-1">{stat.sub}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeKey === 'inventory' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Ingredient</th>
                  <th className="py-2.5 px-3 font-medium">Unit</th>
                  <th className="py-2.5 px-3 font-medium text-right">Current Stock</th>
                  <th className="py-2.5 px-3 font-medium text-right">Unit Cost</th>
                  <th className="py-2.5 px-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-mono tabular-nums">
                {[
                  { name: 'Basmati Rice (Aged)', unit: 'kg', stock: '42.50', cost: formatBDT(22000), status: 'Nominal' },
                  { name: 'Fresh Mutton Cut', unit: 'kg', stock: '4.20', cost: formatBDT(90000), status: 'Low Stock' },
                  { name: 'Mozzarella Block', unit: 'kg', stock: '14.00', cost: formatBDT(78000), status: 'Nominal' },
                  { name: 'Espresso Beans', unit: 'kg', stock: '6.80', cost: formatBDT(145000), status: 'Nominal' },
                ].map((row) => (
                  <tr key={row.name}>
                    <td className="py-3 px-3 font-sans font-medium text-neutral-950 dark:text-white">{row.name}</td>
                    <td className="py-3 px-3 text-neutral-500">{row.unit}</td>
                    <td className="py-3 px-3 text-right">{row.stock}</td>
                    <td className="py-3 px-3 text-right">{row.cost}</td>
                    <td className={`py-3 px-3 text-right font-sans font-semibold ${row.status === 'Low Stock' ? 'text-[#6D28D9] dark:text-[#A78BFA]' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {row.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeKey === 'orders' && (
          <div className="grid sm:grid-cols-3 gap-4">
            {[
              { id: 'ORD-2088', table: 'T-04 · Dine-In', status: 'PENDING', lines: ['2 × Kacchi Mutton Biryani', '2 × Mint Masala Borhani'] },
              { id: 'ORD-2087', table: 'T-02 · Dine-In', status: 'PREPARING', lines: ['1 × BBQ Chicken Thin Crust', '2 × Iced Caramel Espresso'] },
              { id: 'ORD-2086', table: 'Takeaway #14', status: 'READY', lines: ['1 × Smoky Beef Smash Burger'] },
            ].map((ticket) => (
              <div key={ticket.id} className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold">{ticket.id}</span>
                  <span className="font-mono font-semibold text-[#6D28D9] dark:text-[#A78BFA]">{ticket.status}</span>
                </div>
                <div className="text-xs text-neutral-500">{ticket.table}</div>
                <ul className="text-xs space-y-1 text-neutral-800 dark:text-neutral-200 pt-1 border-t border-neutral-200 dark:border-neutral-800">
                  {ticket.lines.map((l) => <li key={l}>{l}</li>)}
                </ul>
              </div>
            ))}
          </div>
        )}

        {activeKey === 'customers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Guest Name</th>
                  <th className="py-2.5 px-3 font-medium">Segment</th>
                  <th className="py-2.5 px-3 font-medium text-right">Loyalty Points</th>
                  <th className="py-2.5 px-3 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {[
                  { name: 'Tanvir Rahman', segment: 'VIP', points: '420 pts', notes: 'Prefers Banani terrace seating' },
                  { name: 'Nusrat Jahan', segment: 'REGULAR', points: '165 pts', notes: 'Corporate lunch group organizer' },
                  { name: 'Arif Chowdhury', segment: 'NEW', points: '35 pts', notes: 'First dine-in visit recorded' },
                ].map((c) => (
                  <tr key={c.name}>
                    <td className="py-3 px-3 font-medium text-neutral-950 dark:text-white">{c.name}</td>
                    <td className="py-3 px-3 font-mono text-[#6D28D9] dark:text-[#A78BFA]">{c.segment}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{c.points}</td>
                    <td className="py-3 px-3 text-neutral-500">{c.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeKey === 'analytics' && (
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 space-y-2.5">
              <div className="font-semibold text-sm text-neutral-950 dark:text-white">Historical Cost Snapshot Integrity</div>
              <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Past order margins remain immutable even when supplier unit costs change later—protecting month-end financial accuracy.
              </p>
              <div className="font-mono text-[#6D28D9] dark:text-[#A78BFA]">Method: RECIPE_BOM · Minor-Unit Precision</div>
            </div>
            <div className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 space-y-2.5">
              <div className="font-semibold text-sm text-neutral-950 dark:text-white">Expense &amp; Net Margin Ledger</div>
              <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Compare gross revenue against ingredient purchases, rent, utilities, and salaries in BDT across daily or monthly windows.
              </p>
              <div className="font-mono text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Printable Summary Reports Ready
              </div>
            </div>
          </div>
        )}

        {activeKey === 'employees' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Role</th>
                  <th className="py-2.5 px-3 font-medium">Operational Access</th>
                  <th className="py-2.5 px-3 font-medium">Rule Enforcement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {[
                  { role: 'OWNER', access: 'Full workspace, financial reports, payment configuration, staff invites', rule: 'Cloudflare D1 Tenant Owner' },
                  { role: 'MANAGER', access: 'Counter, KDS, inventory, purchasing, staff scheduling', rule: 'Owner-protected boundary' },
                  { role: 'CASHIER', access: 'Counter billing, table assignment, receipt printing, due settlements', rule: 'Restricted from finance config' },
                  { role: 'KITCHEN_STAFF', access: 'Live Kitchen Display tickets & preparation status transitions', rule: 'Kitchen-scoped permissions' },
                ].map((r) => (
                  <tr key={r.role}>
                    <td className="py-3 px-3 font-mono font-semibold text-neutral-950 dark:text-white">{r.role}</td>
                    <td className="py-3 px-3 text-neutral-600 dark:text-neutral-400">{r.access}</td>
                    <td className="py-3 px-3 text-neutral-500">{r.rule}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeKey === 'payments' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Order</th>
                  <th className="py-2.5 px-3 font-medium">Tender Method</th>
                  <th className="py-2.5 px-3 font-medium">Verification Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-mono tabular-nums">
                {[
                  { order: 'ORD-2092', method: 'CASH', status: 'MANUAL_RECORDED', amount: formatBDT(129800) },
                  { order: 'ORD-2091', method: 'BKASH', status: 'MANUAL_RECORDED', amount: formatBDT(96000) },
                  { order: 'ORD-2090', method: 'CARD', status: 'MANUAL_RECORDED', amount: formatBDT(142500) },
                ].map((p) => (
                  <tr key={p.order}>
                    <td className="py-3 px-3 font-semibold text-neutral-950 dark:text-white">{p.order}</td>
                    <td className="py-3 px-3">{p.method}</td>
                    <td className="py-3 px-3 text-neutral-500">{p.status}</td>
                    <td className="py-3 px-3 text-right font-semibold">{p.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
