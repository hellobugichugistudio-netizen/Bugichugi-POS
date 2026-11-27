import { useState } from 'react';

interface BrandLogoProps {
  inverted?: boolean;
  showSubtext?: boolean;
  compact?: boolean;
}

export function BrandLogo({ inverted = false, showSubtext = false, compact = false }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <span
        className={`inline-flex items-center justify-center rounded-lg overflow-hidden shrink-0 ${
          compact ? 'h-7 w-7' : 'h-8 w-8'
        } ${inverted ? 'bg-white p-1' : 'bg-white border border-neutral-200 dark:border-neutral-700 p-0.5'}`}
      >
        {!imgError ? (
          <img
            src="/assets/aistudio/Logo_bef9e963.png"
            alt="Bugichugi Studio Logo"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="font-display text-sm font-extrabold text-neutral-950">B</span>
        )}
      </span>
      <span className="inline-flex flex-col leading-none">
        <span
          className={`font-display font-bold tracking-tight ${
            compact ? 'text-base' : 'text-lg'
          } ${inverted ? 'text-white' : 'text-neutral-950 dark:text-white'}`}
        >
          Bugichugi POS
        </span>
        {showSubtext && (
          <span className={`text-[11px] mt-0.5 ${inverted ? 'text-neutral-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
            by Bugichugi Studio
          </span>
        )}
      </span>
    </span>
  );
}
