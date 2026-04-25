import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useWalletStore } from '../stores/wallet';
import Button from '../components/Button';
import PinPad from '../components/PinPad';
import { toast } from '../stores/toast';

function useKeyboardOpen() {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const onFocus = useCallback(() => {
    setKeyboardOpen(true);
    document.body.classList.add('keyboard-open');
  }, []);

  const onBlur = useCallback(() => {
    setKeyboardOpen(false);
    document.body.classList.remove('keyboard-open');
  }, []);

  useEffect(() => {
    return () => {
      document.body.classList.remove('keyboard-open');
    };
  }, []);

  return { keyboardOpen, onFocus, onBlur };
}

function generateId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

type Step = 'form' | 'preview' | 'pin' | 'processing' | 'success' | 'error';

const NETWORKS = [
  {
    id: 'TRON_USDT',
    name: 'USDT TRC-20',
    sub: 'Tron Network',
    icon: '💵',
    iconBg: 'linear-gradient(135deg, #26A17B, #1A7A5C)',
    fee: '1 USDT',
  },
  {
    id: 'TON',
    name: 'TON',
    sub: 'TON Network',
    icon: '💎',
    iconBg: 'linear-gradient(135deg, #0098EA, #0077BB)',
    fee: '0.01 TON',
  },
];

export default function Withdraw() {
  const navigate = useNavigate();
  const { wallets, fetchBalance } = useWalletStore();
  const { keyboardOpen, onFocus, onBlur } = useKeyboardOpen();

  const [step, setStep] = useState<Step>('form');
  const [selectedNetwork, setSelectedNetwork] = useState('TRON_USDT');
  const [address, setAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState('');
  const [timer, setTimer] = useState(30);
  const idempotencyKey = useRef(generateId());

  const currentNet = NETWORKS.find((n) => n.id === selectedNetwork)!;
  const availableBalance = wallets.find((w) => w.network === selectedNetwork)?.balance || '0';
  const tokenLabel = selectedNetwork === 'TRON_USDT' ? 'USDT' : 'TON';

  useEffect(() => {
    fetchBalance();
  }, []);

  useEffect(() => {
    if (step === 'preview' && timer > 0) {
      const t = setTimeout(() => setTimer((t) => t - 1), 1000);
      return () => clearTimeout(t);
    }
    if (step === 'preview' && timer === 0) {
      toast.warning('Курс истёк. Начните заново.');
      setError('Курс истёк. Начните заново.');
      setStep('error');
    }
  }, [step, timer]);

  async function handlePreview() {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) { toast.error('Введите сумму'); return; }
    if (!address.trim()) { toast.error('Введите адрес кошелька'); return; }
    if (amt > parseFloat(availableBalance)) { toast.error('Недостаточно средств'); return; }

    setError('');
    try {
      const data = await api.post('/withdrawal/preview', {
        amount: amt,
        network: selectedNetwork,
        method: { type: 'CRYPTO', details: address },
      });
      setPreview(data);
      setTimer(data.expiresIn || 60);
      setStep('preview');
    } catch (err: any) {
      const msg = err.message || 'Ошибка создания вывода';
      toast.error(msg);
      setError(msg);
      setStep('error');
    }
  }

  async function handlePinSuccess(pin: string) {
    if (!preview) return;
    setStep('processing');
    try {
      await api.post('/withdrawal/confirm', { withdrawalId: preview.withdrawalId, pin }, {
        headers: { 'Idempotency-Key': idempotencyKey.current },
      });
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        try {
          const st = await api.get(`/withdrawal/${preview.withdrawalId}/status`);
          if (st.status === 'COMPLETED') {
            setStep('success');
            try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch {}
            return;
          }
          if (['FAILED', 'CANCELLED'].includes(st.status)) {
            toast.error('Вывод не удался');
            setError('Вывод не удался');
            setStep('error');
            return;
          }
        } catch {}
      }
      setStep('success');
    } catch (err: any) {
      const msg = err.message || 'Ошибка подтверждения';
      toast.error(msg);
      setError(msg);
      setStep('error');
    }
  }

  function reset() {
    setStep('form');
    setError('');
    idempotencyKey.current = generateId();
  }

  const netTotal = preview
    ? (parseFloat(preview.cryptoAmount || amount) - parseFloat(preview.fee || '0')).toFixed(4)
    : '';

  return (
    <div
      className="page"
      style={{ paddingBottom: keyboardOpen ? 'calc(16px + env(safe-area-inset-bottom, 0px))' : 'calc(100px + env(safe-area-inset-bottom, 0px))' }}
    >

      {/* ── FORM ── */}
      {step === 'form' && (
        <div>
          <div className="page-header">
            <h1 className="page-title">Вывести</h1>
          </div>

          {/* Network */}
          <div style={{ marginBottom: 20 }}>
            <p className="field-label" style={{ marginBottom: 10 }}>Выберите сеть</p>
            <div className="network-tabs">
              {NETWORKS.map((net) => (
                <button
                  key={net.id}
                  className={`network-card ${selectedNetwork === net.id ? 'active' : ''}`}
                  onClick={() => setSelectedNetwork(net.id)}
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
          </div>

          {/* Address */}
          <div className="field-wrap">
            <label className="field-label">Адрес кошелька</label>
            <input
              className="field-input"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={selectedNetwork === 'TRON_USDT' ? 'T...' : 'UQ...'}
              autoComplete="off"
              spellCheck={false}
              onFocus={onFocus}
              onBlur={onBlur}
            />
          </div>

          {/* Amount */}
          <div className="field-wrap">
            <label className="field-label">Сумма</label>
            <div className="amount-input-row" style={{ padding: '12px 0 4px' }}>
              <input
                type="number"
                className="amount-input"
                style={{ width: 160 }}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                onFocus={onFocus}
                onBlur={onBlur}
              />
              <span className="amount-currency-label">{tokenLabel}</span>
            </div>
            <p className="amount-sub">
              Доступно: {parseFloat(availableBalance).toFixed(4)} {tokenLabel}
            </p>

            <div className="preset-row">
              {['10', '50', '100', '500'].map((v) => (
                <button key={v} className="preset-btn" onClick={() => setAmount(v)}>
                  {v}
                </button>
              ))}
              <button
                className="preset-btn"
                onClick={() => setAmount((parseFloat(availableBalance) * 0.95).toFixed(4))}
              >
                95%
              </button>
            </div>
          </div>

          {/* Fee info */}
          {amount && parseFloat(amount) > 0 && (
            <div className="card card-sm" style={{ marginBottom: 16 }}>
              <div className="info-row">
                <span className="info-label">Сумма</span>
                <span className="info-value">{amount} {tokenLabel}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Комиссия сети</span>
                <span className="info-value">{currentNet.fee}</span>
              </div>
            </div>
          )}

          <div className="sticky-cta">
            <Button
              onClick={handlePreview}
              disabled={!amount || !address || parseFloat(amount || '0') <= 0}
            >
              Вывести
            </Button>
          </div>
        </div>
      )}

      {/* ── PREVIEW ── */}
      {step === 'preview' && preview && (
        <div>
          <div className="page-header">
            <button className="back-btn" onClick={() => setStep('form')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5M12 5l-7 7 7 7" />
              </svg>
            </button>
            <h1 className="page-title">Подтверждение</h1>
          </div>

          <div className="preview-card" style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 8, wordBreak: 'break-all' as const }}>
              → {address}
            </div>
            <div className="preview-amount" style={{ marginBottom: 12 }}>
              {preview.cryptoAmount || amount} {tokenLabel}
            </div>
            <div className="preview-divider" />
            <div className="info-row">
              <span className="info-label">Комиссия сети</span>
              <span className="info-value">{preview.fee || currentNet.fee}</span>
            </div>
            <div className="info-row" style={{ borderBottom: 'none' }}>
              <span style={{ fontWeight: 700 }}>Итого к получению</span>
              <span style={{ fontWeight: 700, color: 'var(--success)' }}>
                {netTotal} {tokenLabel}
              </span>
            </div>
          </div>

          <div className={`timer-pill ${timer <= 10 ? 'warning' : ''}`}>
            ⏱ Курс зафиксирован на {timer} сек
          </div>

          <div className="sticky-cta">
            <Button onClick={() => setStep('pin')} style={{ marginBottom: 8 }}>
              Подтвердить вывод
            </Button>
            <Button variant="ghost" onClick={() => navigate('/')}>Отмена</Button>
          </div>
        </div>
      )}

      {/* ── PIN (via reusable PinPad) ── */}
      {step === 'pin' && preview && (
        <PinPad
          mode="verify"
          title="Введите PIN"
          subtitle={`Вывод ${preview.cryptoAmount || amount} ${tokenLabel}`}
          onSuccess={handlePinSuccess}
          onCancel={() => setStep('preview')}
        />
      )}

      {/* ── PROCESSING ── */}
      {step === 'processing' && (
        <div className="result-screen">
          <div className="spinner-icon">💸</div>
          <h2 className="result-title">Отправляем…</h2>
          <p className="result-desc">Транзакция обрабатывается в сети {currentNet.name}</p>
        </div>
      )}

      {/* ── SUCCESS ── */}
      {step === 'success' && (
        <div className="result-screen">
          <div className="result-icon success">✓</div>
          <h2 className="result-title">Вывод отправлен!</h2>
          <p style={{ fontSize: 28, fontWeight: 800, margin: '4px 0 8px', letterSpacing: -1 }}>
            {preview?.cryptoAmount || amount} {tokenLabel}
          </p>
          <p className="result-desc" style={{ wordBreak: 'break-all' }}>{address}</p>
          <div className="sticky-cta">
            <Button onClick={() => navigate('/')}>На главную</Button>
          </div>
        </div>
      )}

      {/* ── ERROR ── */}
      {step === 'error' && (
        <div className="result-screen">
          <div className="result-icon error">!</div>
          <h2 className="result-title">Ошибка</h2>
          <p className="result-desc" style={{ color: 'var(--error)' }}>{error}</p>
          <div className="sticky-cta">
            <Button onClick={reset} style={{ marginBottom: 8 }}>
              Попробовать снова
            </Button>
            <Button variant="ghost" onClick={() => navigate('/')}>На главную</Button>
          </div>
        </div>
      )}
    </div>
  );
}
