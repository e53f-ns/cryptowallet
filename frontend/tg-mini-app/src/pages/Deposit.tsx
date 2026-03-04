import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';

export default function Deposit() {
  const { network } = useParams<{ network: string }>();
  const { getDepositAddress } = useWalletStore();
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [selectedNetwork, setSelectedNetwork] = useState(network || 'TRON_USDT');

  const networks = [
    { id: 'TRON_USDT', label: 'USDT (TRC-20)', icon: '💵', min: '10 USDT' },
    { id: 'TON', label: 'TON', icon: '💎', min: '1 TON' },
  ];

  useEffect(() => {
    loadAddress(selectedNetwork);
  }, [selectedNetwork]);

  async function loadAddress(net: string) {
    setLoading(true);
    setError('');
    try {
      const data = await getDepositAddress(net);
      setAddress(data.address || '');
      if (!data.address) {
        setError('Адрес не получен, попробуйте ещё раз');
      }
    } catch (err: any) {
      console.error(err);
      setAddress('');
      setError(err?.message || 'Ошибка получения адреса');
    } finally {
      setLoading(false);
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      // Haptic feedback
      (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      const el = document.createElement('textarea');
      el.value = address;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  const currentNet = networks.find((n) => n.id === selectedNetwork);

  return (
    <div className="page deposit">
      <h1>Пополнить кошелёк</h1>

      {/* Network selector */}
      <div className="network-tabs">
        {networks.map((net) => (
          <button
            key={net.id}
            className={`network-tab ${selectedNetwork === net.id ? 'active' : ''}`}
            onClick={() => setSelectedNetwork(net.id)}
          >
            {net.icon} {net.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="loader">Генерация адреса...</div>
      ) : (
        <>
          <div className="deposit-card">
            <div className="deposit-label">Ваш адрес {currentNet?.label}:</div>
            <div className="deposit-address">{address || '—'}</div>

            {/* QR Code */}
            <div className="qr-placeholder">
              {!!address ? (
                <img
                  className="qr-box"
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(address)}`}
                  alt="Deposit QR"
                />
              ) : (
                <div className="qr-box">—</div>
              )}
              <p className="qr-hint">Отсканируйте для пополнения</p>
            </div>

            <button className="copy-btn" onClick={copyAddress} disabled={!address}>
              {copied ? '✅ Скопировано!' : '📋 Копировать адрес'}
            </button>
            {!!error && <p className="error-text" style={{ marginTop: 10 }}>{error}</p>}
            {!!error && <button className="cancel-btn" onClick={() => loadAddress(selectedNetwork)}>Повторить</button>}
          </div>

          <div className="deposit-warning">
            ⚠️ Отправляйте только <strong>{currentNet?.label}</strong> на этот адрес!
            <br />
            Минимум: <strong>{currentNet?.min}</strong>
            <br />
            Зачисление после{' '}
            {selectedNetwork === 'TRON_USDT' ? '19 подтверждений (~1 мин)' : '1 подтверждения (~5 сек)'}
          </div>
        </>
      )}
    </div>
  );
}
