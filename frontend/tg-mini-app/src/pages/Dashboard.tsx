import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';
import Avatar from '../components/Avatar';
import TransactionItem from '../components/TransactionItem';

const EXCHANGE_RATE = 92.5;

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
      setValue(start + diff * eased);
      if (progress < 1) requestAnimationFrame(step);
      else prev.current = target;
    };
    requestAnimationFrame(step);
  }, [target, duration]);

  return value;
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 6) return 'Доброй ночи';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}

function getUserName(): string {
  try {
    const tg = (window as any).Telegram?.WebApp;
    const user = tg?.initDataUnsafe?.user;
    if (user?.first_name) return user.first_name;
  } catch {}
  return 'Пользователь';
}

export default function Dashboard() {
  const { wallets, totalFiat, transactions, loading, fetchBalance, fetchTransactions } = useWalletStore();
  const navigate = useNavigate();
  const [balanceHidden, setBalanceHidden] = useState(false);
  const userName = getUserName();

  // Compute total USDT balance from wallets
  const totalUsdt = wallets.reduce((sum, w) => {
    if (w.network === 'TRON_USDT' || w.network === 'TON') {
      return sum + Number(w.balance);
    }
    return sum;
  }, 0);

  const animatedUsdt = useAnimatedNumber(totalUsdt);
  const rubleAmount = animatedUsdt * EXCHANGE_RATE;

  useEffect(() => {
    fetchBalance();
    fetchTransactions(3);
    const interval = setInterval(() => {
      fetchBalance();
      fetchTransactions(3);
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  const recentTxs = transactions.slice(0, 3);

  const actions = [
    {
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v14M12 17l-5-5M12 17l5-5M4 21h16" />
        </svg>
      ),
      label: 'Пополнить',
      path: '/deposit',
    },
    {
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h2M14 17v4M17 14h4M21 17v4M17 17h1" />
        </svg>
      ),
      label: 'Оплатить',
      path: '/pay',
      primary: true,
    },
    {
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21V7M12 7l-5 5M12 7l5 5M4 3h16" />
        </svg>
      ),
      label: 'Вывести',
      path: '/withdraw',
    },
    {
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6h16M4 12h16M4 18h10" />
        </svg>
      ),
      label: 'История',
      path: '/history',
    },
  ];

  function haptic() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  return (
    <div className="page dashboard">
      {/* Header */}
      <div className="dash-header">
        <div className="dash-header-left">
          <Avatar name={userName} size="sm" />
          <div className="dash-greeting">
            <span className="dash-greeting-text">{getGreeting()}</span>
            <span className="dash-greeting-name">{userName}</span>
          </div>
        </div>
        <button className="notif-btn" aria-label="Уведомления" onClick={haptic}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 01-3.46 0" />
          </svg>
        </button>
      </div>

      {/* Balance Card */}
      <div className="balance-card fade-in-up" style={{ animationDelay: '60ms', background: 'linear-gradient(135deg, #13131A 0%, #1a1a2e 100%)', border: '1px solid #1E2A4A' }}>
        <div className="balance-label">ОСНОВНОЙ БАЛАНС</div>
        <div className="balance-row">
          <div>
            {balanceHidden ? (
              <div className="balance-amount" style={{ letterSpacing: 4 }}>••••••</div>
            ) : (
              <div className="balance-amount">
                {animatedUsdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                <span className="balance-currency"> USDT</span>
              </div>
            )}
            <div className="balance-fiat">
              {balanceHidden ? `≈ ••••• ₽ | курс ${EXCHANGE_RATE} ₽` : `≈ ${Math.round(rubleAmount).toLocaleString('ru-RU')} ₽ | курс ${EXCHANGE_RATE} ₽`}
            </div>
          </div>
          <button
            className="balance-hide-btn"
            onClick={() => { haptic(); setBalanceHidden((h) => !h); }}
            aria-label={balanceHidden ? 'Показать баланс' : 'Скрыть баланс'}
          >
            {balanceHidden ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
                <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
                <line x1="1" y1="1" x2="23" y2="23" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        </div>

        {loading && wallets.length === 0 && (
          <div style={{ height: 16 }}>
            <div className="skeleton" style={{ height: 12, width: 100, borderRadius: 6 }} />
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="actions-grid fade-in-up" style={{ animationDelay: '120ms' }}>
        {actions.map((action, i) => (
          <button
            key={i}
            className={`action-btn${action.primary ? ' action-primary' : ''}`}
            onClick={() => { haptic(); navigate(action.path); }}
          >
            <span className="action-icon-wrap" style={action.primary ? { background: '#3B6BF8', color: '#fff' } : { background: '#1A1A24', color: '#fff' }}>
              {action.icon}
            </span>
            <span className="action-label" style={{ color: action.primary ? '#3B6BF8' : '#fff' }}>{action.label}</span>
          </button>
        ))}
      </div>

      {/* Recent Transactions */}
      <div className="section fade-in-up" style={{ animationDelay: '200ms' }}>
        <div className="section-header">
          <span className="section-title">Последние операции</span>
          <button className="link-btn" onClick={() => navigate('/history')}>Все →</button>
        </div>

        {loading && recentTxs.length === 0 && (
          <div className="skeleton-wrap">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton" style={{ height: 72, borderRadius: 16 }} />
            ))}
          </div>
        )}

        {!loading && recentTxs.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <path d="M2 10h20" />
              </svg>
            </div>
            <span className="empty-title">Нет операций</span>
            <span className="empty-desc">Пополните кошелёк и начните оплачивать</span>
          </div>
        )}

        {recentTxs.map((tx, i) => (
          <TransactionItem
            key={tx.id}
            tx={tx}
            style={{ animationDelay: `${240 + i * 50}ms` }}
          />
        ))}
      </div>
    </div>
  );
}
