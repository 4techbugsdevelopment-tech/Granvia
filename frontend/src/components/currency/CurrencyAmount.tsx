type CurrencyAmountProps = {
  value: number | string | null | undefined;
  decimals?: number;
  showLogo?: boolean;
  className?: string;
};

export function formatGC(value: number | string | null | undefined, decimals = 2) {
  const amount = Number(value ?? 0);
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} GC`;
}

export default function CurrencyAmount({ value, decimals = 2, showLogo = true, className = '' }: CurrencyAmountProps) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`} aria-label={formatGC(value, decimals)}>
      {showLogo && <img src="/granvia-logo.png" alt="" aria-hidden="true" className="h-[1em] w-[1em] rounded-full bg-white object-contain" />}
      <span>{formatGC(value, decimals)}</span>
    </span>
  );
}
