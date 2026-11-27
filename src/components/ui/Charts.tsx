import { useState } from 'react';
import { formatBDT } from '../../utils/money';

export interface BarSeriesPoint {
  label: string;
  valueMinor: number;
  secondaryValue?: number;
}

export function RevenueBarChart({
  data,
  height = 200,
  formatMode = 'BDT',
}: {
  data: BarSeriesPoint[];
  height?: number;
  formatMode?: 'BDT' | 'COUNT';
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.valueMinor));

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center text-sm text-neutral-500 dark:text-neutral-400" style={{ height }}>
        No transaction records in selected range.
      </div>
    );
  }

  return (
    <div className="w-full select-none">
      <div className="flex items-end gap-2 sm:gap-3 pt-6" style={{ height }}>
        {data.map((pt, idx) => {
          const pct = Math.max(4, Math.round((pt.valueMinor / maxVal) * 100));
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={pt.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="relative flex-1 flex flex-col items-center justify-end h-full group cursor-pointer"
            >
              {isHovered && (
                <div className="absolute -top-2 z-10 px-2 py-1 rounded bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-[11px] font-mono tabular-nums whitespace-nowrap shadow-sm">
                  {formatMode === 'BDT' ? formatBDT(pt.valueMinor) : `${pt.valueMinor} orders`}
                </div>
              )}
              <div
                className={`w-full max-w-[36px] rounded-t transition-colors duration-150 ${
                  isHovered
                    ? 'bg-violet-700 dark:bg-violet-400'
                    : 'bg-violet-600/85 dark:bg-violet-500/80'
                }`}
                style={{ height: `${pct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-2 sm:gap-3 mt-2 border-t border-neutral-200 dark:border-neutral-800 pt-2">
        {data.map((pt) => (
          <div key={pt.label} className="flex-1 text-center text-[11px] text-neutral-500 dark:text-neutral-400 truncate font-mono tabular-nums">
            {pt.label}
          </div>
        ))}
      </div>
    </div>
  );
}

export function HorizontalBreakdown({
  rows,
  emptyLabel = 'No records available.',
}: {
  rows: Array<{ label: string; amountMinor: number; subLabel?: string }>;
  emptyLabel?: string;
}) {
  const total = rows.reduce((acc, r) => acc + r.amountMinor, 0);

  if (rows.length === 0 || total === 0) {
    return <p className="text-sm text-neutral-500 dark:text-neutral-400 py-6 text-center">{emptyLabel}</p>;
  }

  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const pct = total > 0 ? Math.round((r.amountMinor / total) * 100) : 0;
        return (
          <div key={r.label} className="space-y-1">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                {r.label}
                {r.subLabel && <span className="ml-2 text-xs font-normal text-neutral-500 dark:text-neutral-400">{r.subLabel}</span>}
              </span>
              <span className="font-mono tabular-nums text-neutral-900 dark:text-neutral-100 shrink-0 ml-2">
                {formatBDT(r.amountMinor)} <span className="text-neutral-400 text-xs">({pct}%)</span>
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
              <div className="h-full bg-violet-600 dark:bg-violet-500 rounded-full" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
