interface AmountDisplayProps {
  value: string | number;
  unit?: string;
  className?: string;
  hidden?: boolean;
}

export default function AmountDisplay({ value, unit = 'USDT', className = '', hidden }: AmountDisplayProps) {
  const formatted = hidden ? '••••••' : Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <div className={`amount-display ${className}`}>
      <span className="amount-value">{formatted}</span>
      <span className="amount-unit">{unit}</span>
    </div>
  );
}
