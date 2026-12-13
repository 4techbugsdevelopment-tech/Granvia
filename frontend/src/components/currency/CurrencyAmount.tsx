import { Coins } from 'lucide-react';

type CurrencyAmountProps = {
  value: number | string | null | undefined;
  decimals?: number;
  showLogo?: boolean;
  className?: string;
};

export function formatGC(value: number | string | null | undefined, decimals = 2) {
  const amount = Number(value ?? 0);
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} 🪙`;
}

export default function CurrencyAmount({ value, decimals = 2, showLogo = true, className = '' }: CurrencyAmountProps) {
  const amount = Number(value ?? 0);
  const formatted = (Number.isFinite(amount) ? amount : 0).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`} aria-label={`${formatted} Granvia Coins`} title="Granvia Coin">
      {showLogo && <Coins aria-hidden="true" className="h-[1em] w-[1em] shrink-0" strokeWidth={2.4} />}
      <span>{formatted}</span>
    </span>
  );
}
