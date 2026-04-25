import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import Button from '../components/Button';
import PinPad from '../components/PinPad';
import { toast } from '../stores/toast';
import { useSelfCustodyStore } from '../stores/selfCustody';

function generateId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

type Step = 'form' | 'preview' | 'pin' | 'processing' | 'success' | 'error';

export default function Transfer() {
  const navigate = useNavigate();
  const sc = useSelfCustodyStore();

  const [step, setStep] = useState<Step>('form');
  const [mode, setMode] = useState<'internal' | 'onchain'>(sc.hasSelfCustody ? 'onchain' : 'internal');
  const [username, setUsername] = useState('');
  const [address, setAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [txHash, setTxHash] = useState('');
  const idempotencyKey = useRef(generateId());

  function haptic(type: string = 'light') {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred(type); } catch {}
  }

  async function handlePreview() {
    const amountNum = parseFloat(amount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error('Введите корректную сумму');
      return;
    }

    if (mode === 'onchain') {
      if (!address.trim() || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address.trim())) {
        toast.error('Введите корректный TRON адрес');
        return;
      }
      setPreview({ type: 'onchain', to: address.trim(), amount: amountNum });
      setStep('preview');
      haptic();
      return;
    }

    if (!username.trim()) {
      toast.error('Заполните все поля');
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/transfer/preview', {
        recipientUsername: username.replace('@', '').trim(),
        amount: amountNum,
        network: 'TRON_USDT',
      });
      setPreview(data);
      setStep('preview');
      haptic();
    } catch (err: any) {
      toast.error(err?.message || 'Получатель не найден');
    } finally {
      setLoading(false);
    }
  }

  async function handlePinSuccess(pin: string) {
    setStep('processing');
    haptic('medium');
    try {
      if (mode === 'onchain' && sc.hasSelfCustody) {
        // Self-custody on-chain transfer: unlock → build → sign → broadcast
        const unlocked = await sc.unlock(pin);
        if (!unlocked) throw new Error('Неверный PIN');
        const unsignedTx = await sc.buildTransfer(address.trim(), parseFloat(amount));
        const signedTx = await sc.sign(unsignedTx);
        const result = await sc.broadcast(signedTx);
        if (!result.success) throw new Error('Broadcast failed');
        setTxHash(result.txHash);
        // Notify server (UX hint, not trusted)
        api.post('/wallet/notify-tx', {
          txHash: result.txHash,
          network: 'TRON_USDT',
          amount: amount,
          recipient: address.trim(),
        }).catch(() => {});
      } else {
        // Internal transfer (custodial)
        await api.post('/transfer/execute', {
          recipientId: preview.recipientId,
          amount: parseFloat(amount),
          network: 'TRON_USDT',
        }, {
          headers: { 'Idempotency-Key': idempotencyKey.current },
        });
      }
      setStep('success');
      haptic('heavy');
      try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch {}
    } catch (err: any) {
      const msg = err?.message || 'Ошибка перевода';
      toast.error(msg);
      setError(msg);
      setStep('error');
      try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('error'); } catch {}
    }
  }

  function reset() {
    setStep('form');
    setError('');
    idempotencyKey.current = generateId();
  }

  return (
    <div className="page">

      {/* ── FORM ── */}
      {step === 'form' && (
        <div>
          <div className="page-header">
            <button className="back-btn" onClick={() => navigate(-1)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5M12 5l-7 7 7 7" />
              </svg>
            </button>
            <h1 className="page-title">Перевод</h1>
          </div>

          {sc.hasSelfCustody && (
            <div style={{ display: 'flex', gap: 4, marginBottom: 16, background: 'var(--surface-2)', borderRadius: 10, padding: 3 }}>
              <button
                onClick={() => { haptic(); setMode('onchain'); }}
                style={{
                  flex: 1, padding: '8px 0', borderRadius: 8, border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                  background: mode === 'onchain' ? 'var(--primary)' : 'transparent',
                  color: mode === 'onchain' ? '#fff' : 'var(--text-2)',
                }}
              >On-chain</button>
              <button
                onClick={() => { haptic(); setMode('internal'); }}
                style={{
                  flex: 1, padding: '8px 0', borderRadius: 8, border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                  background: mode === 'internal' ? 'var(--primary)' : 'transparent',
                  color: mode === 'internal' ? '#fff' : 'var(--text-2)',
                }}
              >Внутренний</button>
            </div>
          )}

          <div className="field-wrap" style={{ marginBottom: 16 }}>
            <label className="field-label">{mode === 'onchain' ? 'Адрес TRON' : 'Получатель'}</label>
            {mode === 'onchain' ? (
              <input
                className="field-input"
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="T..."
                autoComplete="off"
                style={{ fontFamily: 'monospace', fontSize: 13 }}
              />
            ) : (
              <input
                className="field-input"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="@username в Telegram"
                autoComplete="off"
              />
            )}
          </div>

          <div className="field-wrap" style={{ marginBottom: 8 }}>
            <label className="field-label">Сумма</label>
            <div className="amount-input-row" style={{ padding: '12px 0 4px' }}>
              <input
                type="number"
                className="amount-input"
                style={{ width: 160 }}
                value={amount}
                onChange={e => setAmount(e.target.value)}
                placeholder="0.00"
                inputMode="decimal"
                step="0.01"
                min="0.01"
              />
              <span className="amount-currency-label">USDT</span>
            </div>
            <p className="amount-sub">
              Комиссия: бесплатно (внутренний перевод)
            </p>
          </div>

          <div className="sticky-cta">
            <Button
              onClick={handlePreview}
              disabled={loading || (mode === 'internal' ? !username.trim() : !address.trim()) || !amount.trim()}
            >
              {loading ? 'Поиск...' : 'Далее'}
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
            <div style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 8, wordBreak: 'break-all' }}>
              {mode === 'onchain'
                ? `Адрес: ${address.trim()}`
                : `Получатель: @${username.replace('@', '')}`}
            </div>
            <div className="preview-amount" style={{ marginBottom: 12 }}>
              {parseFloat(amount).toFixed(2)} USDT
            </div>
            <div className="preview-divider" />
            <div className="info-row">
              <span className="info-label">Сумма</span>
              <span className="info-value">{parseFloat(amount).toFixed(2)} USDT</span>
            </div>
            <div className="info-row">
              <span className="info-label">Комиссия</span>
              <span className="info-value" style={{ color: 'var(--success)' }}>0 USDT</span>
            </div>
            <div className="info-row" style={{ borderBottom: 'none' }}>
              <span style={{ fontWeight: 700 }}>Итого</span>
              <span style={{ fontWeight: 700 }}>{parseFloat(amount).toFixed(2)} USDT</span>
            </div>
          </div>

          <div className="sticky-cta">
            <Button onClick={() => { haptic(); setStep('pin'); }} style={{ marginBottom: 8 }}>
              Подтвердить
            </Button>
            <Button variant="ghost" onClick={() => navigate('/')}>Отмена</Button>
          </div>
        </div>
      )}

      {/* ── PIN ── */}
      {step === 'pin' && (
        <PinPad
          mode="verify"
          title="Введите PIN"
          subtitle={`Перевод ${parseFloat(amount).toFixed(2)} USDT → @${username.replace('@', '')}`}
          onSuccess={handlePinSuccess}
          onCancel={() => setStep('preview')}
        />
      )}

      {/* ── PROCESSING ── */}
      {step === 'processing' && (
        <div className="result-screen">
          <div className="spinner-icon">💸</div>
          <h2 className="result-title">Отправляем...</h2>
          <p className="result-desc">Внутренний перевод обрабатывается</p>
        </div>
      )}

      {/* ── SUCCESS ── */}
      {step === 'success' && (
        <div className="result-screen">
          <div className="result-icon success">✓</div>
          <h2 className="result-title">Перевод выполнен!</h2>
          <p style={{ fontSize: 28, fontWeight: 800, margin: '4px 0 8px', letterSpacing: -1 }}>
            {parseFloat(amount).toFixed(2)} USDT
          </p>
          <p className="result-desc" style={{ wordBreak: 'break-all' }}>
            {mode === 'onchain'
              ? `→ ${address.slice(0, 10)}...${address.slice(-6)}`
              : `→ @${username.replace('@', '')}`}
          </p>
          {txHash && (
            <p style={{ fontSize: 11, color: 'var(--text-2)', marginTop: 8, fontFamily: 'monospace', wordBreak: 'break-all' }}>
              TX: {txHash.slice(0, 16)}...
            </p>
          )}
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
