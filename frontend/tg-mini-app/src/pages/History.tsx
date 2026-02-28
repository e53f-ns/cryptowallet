import { useEffect, useState } from 'react';
import { useWalletStore } from '../stores/wallet';

export default function History() {
  const { transactions, loading, fetchTransactions } = useWalletStore();
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    fetchTransactions(50);
  }, []);

  const filtered =
    filter === 'all'
      ? transactions
      : transactions.filter((tx) => tx.type === filter);

  const filters = [
    { id: 'all', label: 'Все' },
    { id: 'DEPOSIT', label: '📥 Пополнения' },
    { id: 'PAYMENT_QR', label: '📤 Оплаты' },
  ];

  return (
    <div className="page history">
      <h1>История операций</h1>

      <div className="filter-tabs">
        {filters.map((f) => (
          <button
            key={f.id}
            className={`filter-tab ${filter === f.id ? 'active' : ''}`}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading && <div className="loader">Загрузка...</div>}

      {!loading && filtered.length === 0 && (
        <div className="empty-state">Нет операций</div>
      )}

      <div className="tx-list">
        {filtered.map((tx) => (
          <div key={tx.id} className="tx-row">
            <div className="tx-icon">
              {tx.type === 'DEPOSIT' ? '📥' : tx.type === 'PAYMENT_QR' ? '📤' : '🔄'}
            </div>
            <div className="tx-info">
              <div className="tx-title">
                {tx.type === 'DEPOSIT'
                  ? 'Пополнение'
                  : tx.type === 'PAYMENT_QR'
                    ? tx.recipient || 'Оплата по QR'
                    : tx.type}
              </div>
              <div className="tx-time">
                {new Date(tx.createdAt).toLocaleString('ru-RU', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
              <div className="tx-details">
                <span className={`tx-status tx-status--${tx.status.toLowerCase()}`}>
                  {tx.status === 'COMPLETED' ? '✅ Выполнено' :
                   tx.status === 'PENDING' ? '⏳ Ожидание' :
                   tx.status === 'PROCESSING' ? '🔄 Обработка' :
                   tx.status === 'FAILED' ? '❌ Ошибка' : tx.status}
                </span>
                {tx.txHash && (
                  <span className="tx-hash">
                    {tx.txHash.substring(0, 8)}...{tx.txHash.substring(tx.txHash.length - 6)}
                  </span>
                )}
              </div>
            </div>
            <div className={`tx-amount ${tx.type === 'DEPOSIT' ? 'positive' : 'negative'}`}>
              {tx.type === 'DEPOSIT' ? '+' : '-'}
              {Number(tx.amount).toFixed(2)}
              <div className="tx-network">{tx.network === 'TRON_USDT' ? 'USDT' : 'TON'}</div>
              {tx.fiatAmount && (
                <div className="tx-fiat">
                  ≈ {Number(tx.fiatAmount).toLocaleString('ru-RU')} ₽
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
