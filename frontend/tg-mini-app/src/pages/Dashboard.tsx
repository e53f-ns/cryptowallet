import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';

export default function Dashboard() {
  const { wallets, totalFiat, transactions, loading, fetchBalance, fetchTransactions } =
    useWalletStore();
  const navigate = useNavigate();

  useEffect(() => {
    fetchBalance();
    fetchTransactions(5);
    // Refresh every 30s
    const interval = setInterval(() => {
      fetchBalance();
      fetchTransactions(5);
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  const networkLabel: Record<string, string> = {
    TRON_USDT: 'USDT (TRC-20)',
    TON: 'TON',
  };

  const networkIcon: Record<string, string> = {
    TRON_USDT: '💵',
    TON: '💎',
  };

  return (
    <div className="page dashboard">
      <div className="greeting">
        <h1>CryptoWallet</h1>
        <p className="subtitle">Оплачивай криптой ✨</p>
      </div>

      {/* Total Balance */}
      <div className="balance-card">
        <div className="balance-label">Общий баланс</div>
        <div className="balance-total">≈ {Number(totalFiat).toLocaleString('ru-RU')} ₽</div>

        {wallets.map((w) => (
          <div key={w.network} className="balance-row">
            <span>
              {networkIcon[w.network]} {networkLabel[w.network] || w.network}
            </span>
            <span className="balance-amount">{Number(w.balance).toFixed(2)}</span>
          </div>
        ))}

        {wallets.length === 0 && !loading && (
          <div className="empty-state">
            Пополните кошелёк, чтобы начать
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="actions-row">
        <button className="action-btn" onClick={() => navigate('/deposit/TRON_USDT')}>
          <span className="action-icon">📥</span>
          <span>Пополнить</span>
        </button>
        <button className="action-btn" onClick={() => navigate('/pay')}>
          <span className="action-icon">📷</span>
          <span>Оплатить</span>
        </button>
        <button className="action-btn disabled">
          <span className="action-icon">📤</span>
          <span>Вывести</span>
        </button>
      </div>

      {/* Recent Transactions */}
      <div className="section">
        <div className="section-header">
          <h2>Последние операции</h2>
          <button className="link-btn" onClick={() => navigate('/history')}>
            Все →
          </button>
        </div>

        {transactions.length === 0 && !loading && (
          <div className="empty-state">Нет операций</div>
        )}

        {transactions.map((tx) => (
          <div key={tx.id} className="tx-row">
            <div className="tx-icon">
              {tx.type === 'DEPOSIT' ? '📥' : tx.type === 'PAYMENT_QR' ? '📤' : '🔄'}
            </div>
            <div className="tx-info">
              <div className="tx-title">
                {tx.type === 'DEPOSIT'
                  ? 'Пополнение'
                  : tx.type === 'PAYMENT_QR'
                    ? tx.recipient || 'Оплата'
                    : tx.type}
              </div>
              <div className="tx-time">
                {new Date(tx.createdAt).toLocaleString('ru-RU', {
                  hour: '2-digit',
                  minute: '2-digit',
                  day: 'numeric',
                  month: 'short',
                })}
                {' · '}
                <span className={`tx-status tx-status--${tx.status.toLowerCase()}`}>
                  {tx.status === 'COMPLETED'
                    ? '✅'
                    : tx.status === 'PENDING'
                      ? '⏳'
                      : tx.status === 'FAILED'
                        ? '❌'
                        : tx.status}
                </span>
              </div>
            </div>
            <div className={`tx-amount ${tx.type === 'DEPOSIT' ? 'positive' : 'negative'}`}>
              {tx.type === 'DEPOSIT' ? '+' : '-'}
              {Number(tx.amount).toFixed(2)}
              {tx.fiatAmount && (
                <div className="tx-fiat">
                  {tx.type === 'DEPOSIT' ? '' : '-'}
                  {Number(tx.fiatAmount).toLocaleString('ru-RU')} ₽
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {loading && <div className="loader">Загрузка...</div>}
    </div>
  );
}
