import { useEffect, useState } from 'react';
import { useWalletStore } from '../stores/wallet';
import TransactionItem from '../components/TransactionItem';

const FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'DEPOSIT', label: 'Пополнения' },
  { id: 'PAYMENT_QR', label: 'Оплаты' },
  { id: 'WITHDRAWAL', label: 'Выводы' },
];

export default function History() {
  const { transactions, loading, fetchTransactions } = useWalletStore();
  const [filter, setFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchTransactions(50);
  }, []);

  function haptic() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  async function handleRefresh() {
    haptic();
    setRefreshing(true);
    await fetchTransactions(50);
    setRefreshing(false);
  }

  const filtered =
    filter === 'all'
      ? transactions
      : transactions.filter(tx => tx.type === filter);

  return (
    <div className="page">
      {/* Header */}
      <div className="page-header" style={{ justifyContent: 'space-between' }}>
        <h1 className="page-title">История</h1>
        <button
          className="notif-btn"
          onClick={handleRefresh}
          aria-label="Обновить"
          style={{ opacity: refreshing ? 0.5 : 1 }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--text-2)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ transform: refreshing ? 'rotate(360deg)' : 'none', transition: refreshing ? 'transform 0.6s linear' : 'none' }}
          >
            <path d="M23 4v6h-6" />
            <path d="M1 20v-6h6" />
            <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
          </svg>
        </button>
      </div>

      {/* Filter Pills */}
      <div className="filter-pills">
        {FILTERS.map(f => (
          <button
            key={f.id}
            className={`filter-pill ${filter === f.id ? 'active' : ''}`}
            onClick={() => { haptic(); setFilter(f.id); }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Loading skeletons */}
      {loading && transactions.length === 0 && (
        <div className="skeleton-wrap">
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="skeleton" style={{ height: 72, borderRadius: 16 }} />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && filtered.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 3" />
            </svg>
          </div>
          <span className="empty-title">Нет операций</span>
          <span className="empty-desc">
            {filter === 'all'
              ? 'Пополните кошелёк или произведите оплату'
              : `Нет операций типа «${FILTERS.find(f => f.id === filter)?.label}»`}
          </span>
        </div>
      )}

      {/* Transaction list */}
      {filtered.map((tx, i) => (
        <TransactionItem
          key={tx.id}
          tx={tx}
          style={{ animationDelay: `${i * 30}ms` }}
        />
      ))}
    </div>
  );
}
