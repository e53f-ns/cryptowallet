interface Transaction {
  id: string;
  type: string;
  status: string;
  amount: string;
  fiatAmount?: string;
  recipient?: string;
  createdAt: string;
  network: string;
}

interface Props {
  tx: Transaction;
  style?: React.CSSProperties;
}

const TYPE_CONFIG: Record<string, { label: string; icon: string; variant: string }> = {
  DEPOSIT: { label: 'Пополнение', icon: '↓', variant: 'deposit' },
  PAYMENT_QR: { label: 'Оплата по QR', icon: '⇆', variant: 'payment' },
  WITHDRAWAL: { label: 'Вывод', icon: '↑', variant: 'withdrawal' },
};

const STATUS_LABELS: Record<string, string> = {
  COMPLETED: 'Готово',
  PENDING: 'В обработке',
  PROCESSING: 'Обработка',
  FAILED: 'Ошибка',
};

export default function TransactionItem({ tx, style }: Props) {
  const config = TYPE_CONFIG[tx.type] || { label: tx.type, icon: '?', variant: 'payment' };
  const isDeposit = tx.type === 'DEPOSIT';
  const statusClass = tx.status.toLowerCase();
  const statusLabel = STATUS_LABELS[tx.status] || tx.status;

  const displayTitle = tx.type === 'PAYMENT_QR' && tx.recipient
    ? tx.recipient
    : config.label;

  const formattedDate = new Date(tx.createdAt).toLocaleString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
  });

  return (
    <div className="tx-item" style={style}>
      <div className={`tx-icon ${config.variant}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          {isDeposit ? (
            <path d="M12 3v14M12 17l-5-5M12 17l5-5M4 21h16" />
          ) : tx.type === 'WITHDRAWAL' ? (
            <path d="M12 21V7M12 7l-5 5M12 7l5 5M4 3h16" />
          ) : (
            <>
              <path d="M7 16l-4-4 4-4" />
              <path d="M17 8l4 4-4 4" />
              <path d="M3 12h18" />
            </>
          )}
        </svg>
      </div>

      <div className="tx-body">
        <div className="tx-title">{displayTitle}</div>
        <div className="tx-meta">
          <span>{formattedDate}</span>
          <span className={`tx-status-dot ${statusClass}`} />
          <span>{statusLabel}</span>
        </div>
      </div>

      <div className="tx-right">
        <div className={`tx-amount ${isDeposit ? 'positive' : 'negative'}`}>
          {isDeposit ? '+' : '−'}{Number(tx.amount).toFixed(2)}
        </div>
        {tx.fiatAmount && (
          <div className="tx-fiat">
            ≈ {Number(tx.fiatAmount).toLocaleString('ru-RU')} ₽
          </div>
        )}
      </div>
    </div>
  );
}
