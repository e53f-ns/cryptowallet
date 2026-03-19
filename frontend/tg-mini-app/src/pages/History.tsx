import { useEffect, useState, useRef, useCallback } from 'react';
import { useWalletStore } from '../stores/wallet';
import TransactionItem from '../components/TransactionItem';

const FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'DEPOSIT', label: 'Пополнения' },
  { id: 'PAYMENT_QR', label: 'Оплаты' },
  { id: 'WITHDRAWAL', label: 'Выводы' },
];

export default function History() {
  const { transactions, loading, loadingMore, hasMore, fetchTransactions, loadMoreTransactions } = useWalletStore();
  const [filter, setFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Pull-to-refresh state
  const [pullY, setPullY] = useState(0);
  const touchStartY = useRef(0);
  const isPulling = useRef(false);
  const PULL_THRESHOLD = 72;

  useEffect(() => {
    fetchTransactions(20);
  }, []);

  // Infinite scroll via IntersectionObserver
  useEffect(() => {
    if (!sentinelRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loadingMore) {
          loadMoreTransactions();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, loadingMore]);

  function haptic() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  async function handleRefresh() {
    haptic();
    setRefreshing(true);
    await fetchTransactions(20);
    setRefreshing(false);
  }

  // Touch handlers for pull-to-refresh
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    const scrollTop = (e.currentTarget as HTMLElement).scrollTop;
    if (scrollTop === 0) {
      touchStartY.current = e.touches[0].clientY;
      isPulling.current = true;
    }
  }, []);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!isPulling.current) return;
    const dy = e.touches[0].clientY - touchStartY.current;
    if (dy > 0) setPullY(Math.min(dy * 0.5, PULL_THRESHOLD));
  }, []);

  const onTouchEnd = useCallback(async () => {
    if (pullY >= PULL_THRESHOLD) {
      await handleRefresh();
    }
    setPullY(0);
    isPulling.current = false;
  }, [pullY]);

  const filtered =
    filter === 'all'
      ? transactions
      : transactions.filter((tx) => tx.type === filter);

  return (
    <div
      className="page"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{ position: 'relative' }}
    >
      {/* Pull indicator */}
      {pullY > 0 && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0,
          display: 'flex', justifyContent: 'center', alignItems: 'center',
          height: pullY, overflow: 'hidden', zIndex: 10,
          transition: isPulling.current ? 'none' : 'height 0.2s ease',
        }}>
          <svg
            width="20" height="20" viewBox="0 0 24 24" fill="none"
            stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            style={{ transform: `rotate(${(pullY / PULL_THRESHOLD) * 180}deg)`, opacity: pullY / PULL_THRESHOLD }}
          >
            <path d="M12 5v14M5 12l7 7 7-7" />
          </svg>
        </div>
      )}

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
            width="16" height="16" viewBox="0 0 24 24" fill="none"
            stroke="var(--text-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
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
        {FILTERS.map((f) => (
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
          {[0, 1, 2, 3, 4].map((i) => (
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
              : `Нет операций типа «${FILTERS.find((f) => f.id === filter)?.label}»`}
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

      {/* Infinite scroll sentinel */}
      <div ref={sentinelRef} style={{ height: 1 }} />

      {/* Loading more indicator */}
      {loadingMore && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '16px 0' }}>
          <div className="skeleton" style={{ width: 120, height: 16, borderRadius: 8 }} />
        </div>
      )}

      {/* End of list */}
      {!hasMore && transactions.length > 0 && (
        <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-3)', padding: '16px 0 8px' }}>
          Все операции загружены
        </p>
      )}
    </div>
  );
}
