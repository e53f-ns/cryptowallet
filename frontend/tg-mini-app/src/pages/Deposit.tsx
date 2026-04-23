import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';
import { toast } from '../stores/toast';
import Button from '../components/Button';

const NETWORKS = [
  {
    id: 'TRON_USDT',
    name: 'USDT TRC-20',
    sub: 'Tron Network',
    icon: '💵',
    iconBg: 'linear-gradient(135deg, #26A17B, #1A7A5C)',
    min: '10 USDT',
    time: '~1 мин (19 подтверждений)',
    warning: 'Отправляйте только USDT (TRC-20)',
  },
  {
    id: 'TON',
    name: 'TON',
    sub: 'TON Network',
    icon: '💎',
    iconBg: 'linear-gradient(135deg, #0098EA, #0077BB)',
    min: '1 TON',
    time: '~5 сек (1 подтверждение)',
    warning: 'Отправляйте только TON',
  },
];

export default function Deposit() {
  const { network } = useParams<{ network?: string }>();
  const { getDepositAddress } = useWalletStore();
  const [selectedNetwork, setSelectedNetwork] = useState(network || 'TRON_USDT');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const currentNet = NETWORKS.find((n) => n.id === selectedNetwork)!;

  useEffect(() => {
    loadAddress(selectedNetwork);
  }, [selectedNetwork]);

  async function loadAddress(net: string) {
    setLoading(true);
    setError('');
    setAddress('');
    try {
      const data = await getDepositAddress(net);
      if (!data.address) throw new Error('Адрес не получен');
      setAddress(data.address);
    } catch (err: any) {
      setError(err?.message || 'Ошибка получения адреса');
    } finally {
      setLoading(false);
    }
  }

  function haptic(type: 'light' | 'success' = 'light') {
    try {
      if (type === 'success') (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success');
      else (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light');
    } catch {}
  }

  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      const el = document.createElement('textarea');
      el.value = address;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    haptic('success');
    toast.success('Адрес скопирован');
    setTimeout(() => setCopied(false), 2000);
  }

  function shareAddress() {
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      const text = encodeURIComponent(`Мой адрес ${currentNet.name}:\n${address}`);
      tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(address)}&text=${text}`);
    } else {
      copyAddress();
    }
  }

  return (
    <div className="page">
      {/* Header */}
      <div className="page-header">
        <h1 className="page-title">Пополнить</h1>
      </div>

      {/* Network selection */}
      <div className="network-tabs">
        {NETWORKS.map((net) => (
          <button
            key={net.id}
            className={`network-card ${selectedNetwork === net.id ? 'active' : ''}`}
            onClick={() => { haptic(); setSelectedNetwork(net.id); }}
          >
            <span className="network-icon" style={{ background: net.iconBg }}>
              {net.icon}
            </span>
            <span className="network-info">
              <span className="network-name">{net.name}</span>
              <span className="network-sub">{net.sub}</span>
            </span>
          </button>
        ))}
      </div>

      {/* Address Card */}
      <div className="card" style={{ marginBottom: 16 }}>
        {loading ? (
          <div className="skeleton-wrap">
            <div className="skeleton" style={{ height: 200, borderRadius: 12, marginBottom: 16 }} />
            <div className="skeleton" style={{ height: 44, borderRadius: 8 }} />
          </div>
        ) : error ? (
          <div style={{ textAlign: 'center', padding: '24px 0' }}>
            <div style={{ fontSize: 13, color: 'var(--error)', marginBottom: 16, lineHeight: 1.6 }}>{error}</div>
            <Button variant="secondary" onClick={() => loadAddress(selectedNetwork)}>
              Повторить
            </Button>
          </div>
        ) : (
          <>
            {/* QR Code */}
            <div className="qr-wrap">
              <div className="qr-box">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=0&data=${encodeURIComponent(address)}`}
                  alt="Deposit QR"
                  style={{ width: '100%', height: '100%' }}
                />
              </div>
              <p className="qr-hint">Отсканируйте для пополнения</p>
            </div>

            {/* Address */}
            <div style={{ marginBottom: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-2)', textTransform: 'uppercase' as const, letterSpacing: '0.8px' }}>
              Ваш адрес {currentNet.name}
            </div>
            <div className="address-box">{address}</div>

            {/* Info rows */}
            <div style={{ marginBottom: 16 }}>
              <div className="info-row">
                <span className="info-label">Минимум</span>
                <span className="info-value">{currentNet.min}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Зачисление</span>
                <span className="info-value">{currentNet.time}</span>
              </div>
            </div>

            {/* Actions */}
            <Button onClick={copyAddress} style={{ marginBottom: 8 }}>
              {copied ? '✓ Скопировано!' : 'Копировать адрес'}
            </Button>
            <Button variant="secondary" onClick={shareAddress}>
              Поделиться адресом
            </Button>
          </>
        )}
      </div>

      {/* Warning */}
      {!loading && !error && (
        <div className="deposit-info">
          ⚠️ {currentNet.warning} на этот адрес! Другие монеты будут потеряны безвозвратно.
        </div>
      )}
    </div>
  );
}
