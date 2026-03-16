import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';
import { useUser } from '../contexts/UserContext';

// Animated counter hook
function useAnimatedNumber(target: number, duration = 800) {
  const [value, setValue] = useState(0);
  const prev = useRef(0);

  useEffect(() => {
    const start = prev.current;
    const diff = target - start;
    if (diff === 0) return;

    const startTime = performance.now();
    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = start + diff * eased;
      setValue(current);
      if (progress < 1) requestAnimationFrame(step);
      else prev.current = target;
    };
    requestAnimationFrame(step);
  }, [target, duration]);

  return value;
}

export default function Home() {
  const { wallets, totalFiat, transactions, loading, fetchBalance, fetchTransactions } =
    useWalletStore();
  const { user } = useUser();
  const navigate = useNavigate();
  const [showContent, setShowContent] = useState(false);
  const animatedTotal = useAnimatedNumber(Number(totalFiat) || 0);

  // Simulated exchange rate (would come from API)
  const [rate] = useState({ usdt_rub: 91.25, change: +0.34 });

  useEffect(() => {
    fetchBalance();
    fetchTransactions(5);
    const interval = setInterval(() => {
      fetchBalance();
      fetchTransactions(5);
    }, 30000);
    setTimeout(() => setShowContent(true), 100);
    return () => clearInterval(interval);
  }, []);

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 6) return 'Не спится?';
    if (h < 12) return 'Доброе утро';
    if (h < 18) return 'Добрый день';
    return 'Добрый вечер';
  })();

  const networkMeta: Record<string, { label: string; icon: string; gradient: string }> = {
    TRON_USDT: { label: 'USDT', icon: '💵', gradient: 'linear-gradient(135deg, #26A17B, #1A7A5C)' },
    TON: { label: 'TON', icon: '💎', gradient: 'linear-gradient(135deg, #0098EA, #0077BB)' },
  };

  const statusMap: Record<string, { icon: string; label: string }> = {
    COMPLETED: { icon: '✓', label: 'Готово' },
    PENDING: { icon: '◷', label: 'В обработке' },
    FAILED: { icon: '✕', label: 'Ошибка' },
    PROCESSING: { icon: '◷', label: 'Обработка' },
  };

  return (
    <div className={`page home ${showContent ? 'visible' : ''}`}>
      {/* Ambient glow */}
      <div className="ambient-glow" />

      {/* Header */}
      <div className="home-header fade-in-up" style={{ animationDelay: '0ms' }}>
        <div className="home-header-left">
          <p className="greeting-text">{greeting}, {user?.firstName || 'User'}</p>
          <h1 className="app-title">CryptoWallet</h1>
        </div>
        <button className="notification-btn" onClick={() => navigate('/notifications')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 01-3.46 0" />
          </svg>
        </button>
      </div>

      {/* Balance Card */}
      <div className="balance-card fade-in-up" style={{ animationDelay: '80ms' }}>
        <div className="balance-orb orb-1" />
        <div className="balance-orb orb-2" />

        <div className="balance-label">ОСНОВНОЙ БАЛАНС</div>
        <div className="balance-total">
          ≈ {Math.round(animatedTotal).toLocaleString('ru-RU')} <span className="balance-currency">₽</span>
        </div>

        {wallets.length > 0 && (
          <div className="wallet-chips">
            {wallets.map((w) => {
              const meta = networkMeta[w.network] || { label: w.network, icon: '🪙', gradient: 'var(--bg3)' };
              return (
                <div key={w.network} className="wallet-chip" style={{ background: meta.gradient }}>
                  <span className="chip-icon">{meta.icon}</span>
                  <span className="chip-balance">{Number(w.balance).toFixed(2)}</span>
                  <span className="chip-label">{meta.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {wallets.length === 0 && !loading && (
          <div className="balance-empty">
            <span className="balance-empty-icon">🏦</span>
            Пополните кошелёк, чтобы начать
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="actions-row fade-in-up" style={{ animationDelay: '160ms' }}>
        {[
          { icon: '↓', label: 'Пополнить', path: '/deposit/TRON_USDT', color: '#00C896' },
          { icon: '◎', label: 'Оплатить', path: '/pay', color: '#6C63FF' },
          { icon: '↑', label: 'Вывести', path: '/withdraw', color: '#FF4D6A' },
          { icon: '♥', label: 'Друзья', path: '/referral', color: '#FBBF24' },
        ].map((action, i) => (
          <button
            key={i}
            className="action-btn"
            onClick={() => navigate(action.path)}
            style={{ animationDelay: `${200 + i * 50}ms` }}
          >
            <span className="action-icon-wrap" style={{ background: `${action.color}15`, color: action.color }}>
              <span className="action-icon-char">{action.icon}</span>
            </span>
            <span className="action-label">{action.label}</span>
          </button>
        ))}
      </div>

      {/* Exchange Rate */}
      <div className="rate-card fade-in-up" style={{ animationDelay: '240ms' }}>
        <div className="rate-left">
          <span className="rate-icon">📈</span>
          <div>
            <div className="rate-pair">USDT / RUB</div>
            <div className="rate-value">{rate.usdt_rub.toFixed(2)} ₽</div>
          </div>
        </div>
        <span className={`rate-change ${rate.change >= 0 ? 'positive' : 'negative'}`}>
          {rate.change >= 0 ? '+' : ''}{rate.change.toFixed(2)}%
        </span>
      </div>

      {/* Promo Banner */}
      <div className="promo-banner fade-in-up" style={{ animationDelay: '300ms' }} onClick={() => navigate('/kyc')}>
        <div className="promo-content">
          <span className="promo-badge">NEW</span>
          <span className="promo-text">Пройдите KYC → лимит до 300 000 ₽</span>
        </div>
        <span className="promo-arrow">→</span>
      </div>

      {/* Recent Transactions */}
      <div className="section fade-in-up" style={{ animationDelay: '360ms' }}>
        <div className="section-header">
          <h2>Последние операции</h2>
          <button className="link-btn" onClick={() => navigate('/history')}>Все →</button>
        </div>

        {transactions.length === 0 && !loading && (
          <div className="empty-transactions">
            <div className="empty-icon-wrap"><span>📋</span></div>
            <p>Нет операций</p>
            <p className="empty-hint">Пополните кошелёк и начните оплачивать</p>
          </div>
        )}

        <div className="tx-list">
          {transactions.map((tx, i) => {
            const isDeposit = tx.type === 'DEPOSIT';
            const status = statusMap[tx.status] || { icon: '?', label: tx.status };
            return (
              <div key={tx.id} className="tx-row fade-in-up" style={{ animationDelay: `${400 + i * 60}ms` }}>
                <div className={`tx-icon-wrap ${isDeposit ? 'deposit' : 'payment'}`}>
                  <span>{isDeposit ? '↓' : tx.type === 'PAYMENT_QR' ? '◎' : '⇄'}</span>
                </div>
                <div className="tx-info">
                  <div className="tx-title">
                    {isDeposit ? 'Пополнение' : tx.type === 'PAYMENT_QR' ? (tx.recipient || 'Оплата') : tx.type}
                  </div>
                  <div className="tx-meta">
                    {new Date(tx.createdAt).toLocaleString('ru-RU', {
                      hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short',
                    })}
                    <span className={`tx-status-dot ${tx.status.toLowerCase()}`} />
                    <span className="tx-status-text">{status.label}</span>
                  </div>
                </div>
                <div className={`tx-amount ${isDeposit ? 'positive' : 'negative'}`}>
                  {isDeposit ? '+' : '−'}{Number(tx.amount).toFixed(2)}
                  {tx.fiatAmount && (
                    <div className="tx-fiat">{Number(tx.fiatAmount).toLocaleString('ru-RU')} ₽</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* News / tips card */}
      <div className="news-card fade-in-up" style={{ animationDelay: '440ms' }}>
        <div className="news-badge">💡 Совет</div>
        <p className="news-text">
          Храните USDT в сети TRC-20 для минимальных комиссий при переводах.
        </p>
      </div>

      {loading && (
        <div className="skeleton-wrap">
          <div className="skeleton" style={{ height: 180, borderRadius: 20 }} />
          <div className="skeleton-row">
            <div className="skeleton" style={{ height: 80, flex: 1, borderRadius: 16 }} />
            <div className="skeleton" style={{ height: 80, flex: 1, borderRadius: 16 }} />
            <div className="skeleton" style={{ height: 80, flex: 1, borderRadius: 16 }} />
          </div>
        </div>
      )}
    </div>
  );
}
