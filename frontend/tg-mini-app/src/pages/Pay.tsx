import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import Button from '../components/Button';
import PinPad from '../components/PinPad';
import { toast } from '../stores/toast';

function generateId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function useKeyboardOpen() {
  const onFocus = useCallback(() => {
    document.body.classList.add('keyboard-open');
  }, []);
  const onBlur = useCallback(() => {
    document.body.classList.remove('keyboard-open');
  }, []);
  useEffect(() => () => { document.body.classList.remove('keyboard-open'); }, []);
  return { onFocus, onBlur };
}

type PayStep = 'scan' | 'preview' | 'pin' | 'processing' | 'success' | 'error';

interface Preview {
  paymentId: string;
  fiatAmount: number;
  fiatCurrency: string;
  cryptoAmount: string;
  cryptoNetwork: string;
  rate: string;
  spread: string;
  fee: string;
  totalCrypto: string;
  recipient: string;
  expiresIn: number;
}

export default function Pay() {
  const { onFocus, onBlur } = useKeyboardOpen();
  const [step, setStep] = useState<PayStep>('scan');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [timer, setTimer] = useState(30);
  const [error, setError] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const idempotencyKeyRef = useRef(generateId());
  const navigate = useNavigate();

  // ── QR via Telegram native popup ──────────────────────────────────────────
  function handleScanQr() {
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.showScanQrPopup) {
      setScanning(true);
      try {
        tg.showScanQrPopup(
          { text: 'Сканируйте QR-код СБП' },
          (qrData: string) => {
            setScanning(false);
            if (qrData) {
              try { tg.closeScanQrPopup?.(); } catch {}
              try { tg.HapticFeedback?.impactOccurred('medium'); } catch {}
              handleQrData(qrData);
            }
            return true;
          }
        );
      } catch {
        setScanning(false);
      }
    } else {
      document.getElementById('qr-manual-input')?.focus();
    }
  }

  async function handleQrData(qrData: string) {
    if (!qrData.trim()) return;
    try {
      const data = await api.post('/payment/preview', { qrData, payNetwork: 'TRON_USDT' });
      setPreview(data);
      setTimer(data.expiresIn || 30);
      setStep('preview');
    } catch (err: any) {
      const msg = err.message || 'Не удалось обработать QR-код';
      toast.error(msg);
      setError(msg);
      setStep('error');
    }
  }

  async function handleManualSubmit() {
    if (!qrInput.trim()) {
      toast.warning('Вставьте содержимое QR-кода');
      return;
    }
    await handleQrData(qrInput);
  }

  // ── Preview timer ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (step === 'preview' && timer > 0) {
      timerRef.current = setTimeout(() => setTimer((t) => t - 1), 1000);
      return () => clearTimeout(timerRef.current);
    }
    if (step === 'preview' && timer === 0) {
      toast.warning('Курс истёк. Пересканируйте QR.');
      setError('Курс истёк. Пересканируйте QR.');
      setStep('error');
    }
  }, [step, timer]);

  // ── Payment status SSE ─────────────────────────────────────────────────────
  useEffect(() => {
    if (step !== 'processing' || !preview) return;
    const es = new EventSource(
      `${import.meta.env.VITE_API_URL || 'http://localhost:3000/api'}/payment/${preview.paymentId}/events`
    );
    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setPaymentStatus(data.status);
        if (data.status === 'COMPLETED') {
          setStep('success');
          try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch {}
          es.close();
        } else if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(data.status)) {
          const msg = data.failureReason || 'Платёж не прошёл';
          setError(msg);
          toast.error(msg);
          try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('error'); } catch {}
          setStep('error');
          es.close();
        }
      } catch {}
    };
    es.onerror = () => { es.close(); pollStatus(preview.paymentId); };
    return () => es.close();
  }, [step, preview]);

  async function pollStatus(paymentId: string) {
    for (let i = 0; i < 30; i++) {
      try {
        const s = await api.get(`/payment/${paymentId}/status`);
        setPaymentStatus(s.status);
        if (s.status === 'COMPLETED') { setStep('success'); return; }
        if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(s.status)) {
          const msg = s.failureReason || 'Платёж не прошёл';
          setError(msg);
          toast.error(msg);
          setStep('error');
          return;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 1000));
    }
    const msg = 'Превышено время ожидания';
    setError(msg);
    toast.error(msg);
    setStep('error');
  }

  async function handlePinSuccess(pin: string) {
    if (!preview) return;
    setStep('processing');
    try {
      await api.post('/payment/confirm', { paymentId: preview.paymentId, pin }, {
        headers: { 'Idempotency-Key': idempotencyKeyRef.current },
      });
    } catch (err: any) {
      const msg = err.message || 'Ошибка подтверждения';
      setError(msg);
      toast.error(msg);
      setStep('error');
    }
  }

  function handleRetry() {
    setStep('scan');
    setError('');
    setQrInput('');
    setScanning(false);
    idempotencyKeyRef.current = generateId();
  }

  return (
    <div className="page" style={{ paddingBottom: 'calc(100px + env(safe-area-inset-bottom, 0px))' }}>

      {/* ── SCAN ── */}
      {step === 'scan' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 8 }}>
          <div className="page-header" style={{ alignSelf: 'stretch', justifyContent: 'center' }}>
            <h1 className="page-title">Оплатить по QR</h1>
          </div>

          <div className="scan-hero">
            <div className="scan-icon-wrap">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <path d="M14 14h2M14 17v4M17 14h4M21 17v4M17 17h1" />
              </svg>
            </div>
            <Button
              onClick={handleScanQr}
              style={{ width: 'auto', padding: '14px 28px' }}
            >
              {scanning ? 'Открываем…' : 'Сканировать QR'}
            </Button>
            <p className="scan-hint">
              Нажмите для сканирования QR-кода через Telegram
            </p>
          </div>

          {/* Manual fallback */}
          <div style={{ width: '100%', marginTop: 8 }}>
            <p style={{ fontSize: 12, color: 'var(--text-2)', textAlign: 'center', marginBottom: 10 }}>
              или введите данные вручную
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="qr-manual-input"
                className="field-input"
                style={{ flex: 1 }}
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Вставьте содержимое QR"
                onKeyDown={(e) => e.key === 'Enter' && handleManualSubmit()}
                onFocus={onFocus}
                onBlur={onBlur}
              />
              <Button style={{ width: 'auto', padding: '14px 20px' }} onClick={handleManualSubmit}>→</Button>
            </div>
          </div>
        </div>
      )}

      {/* ── PREVIEW ── */}
      {step === 'preview' && preview && (
        <div style={{ paddingTop: 8 }}>
          <div className="page-header">
            <button className="back-btn" onClick={() => setStep('scan')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5M12 5l-7 7 7 7" />
              </svg>
            </button>
            <h1 className="page-title">Подтверждение</h1>
          </div>

          <div className="preview-card" style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 8 }}>
              {preview.recipient || 'Получатель'}
            </div>
            <div className="preview-amount">
              {preview.fiatAmount.toLocaleString('ru-RU')} {preview.fiatCurrency}
            </div>
            <div className="preview-divider" />
            {[
              ['Сумма в крипте', `${preview.cryptoAmount} USDT`],
              ['Курс', `1 USDT = ${preview.rate} ₽`],
              [`Комиссия (${preview.spread})`, `${preview.fee} USDT`],
            ].map(([label, value]) => (
              <div key={label} className="info-row">
                <span className="info-label">{label}</span>
                <span className="info-value">{value}</span>
              </div>
            ))}
            <div className="info-row" style={{ borderBottom: 'none' }}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>Итого</span>
              <span style={{ fontWeight: 700, fontSize: 15 }}>{preview.totalCrypto} USDT</span>
            </div>
          </div>

          <div className={`timer-pill ${timer <= 10 ? 'warning' : ''}`}>
            ⏱ Курс зафиксирован на {timer} сек
          </div>

          <div className="sticky-cta">
            <Button onClick={() => setStep('pin')} style={{ marginBottom: 8 }}>Оплатить</Button>
            <Button variant="ghost" onClick={() => navigate('/')}>Отмена</Button>
          </div>
        </div>
      )}

      {/* ── PIN (via reusable PinPad) ── */}
      {step === 'pin' && preview && (
        <PinPad
          mode="verify"
          title="Введите PIN"
          subtitle={`${preview.fiatAmount.toLocaleString('ru-RU')} ₽ → ${preview.recipient}`}
          onSuccess={handlePinSuccess}
          onCancel={() => setStep('preview')}
        />
      )}

      {/* ── PROCESSING ── */}
      {step === 'processing' && (
        <div className="result-screen">
          <div className="spinner-icon">⏳</div>
          <h2 className="result-title">Обработка…</h2>
          <p className="result-desc">{paymentStatus || 'Подключаемся к платёжной системе'}</p>
        </div>
      )}

      {/* ── SUCCESS ── */}
      {step === 'success' && preview && (
        <div className="result-screen">
          <div className="result-icon success">✓</div>
          <h2 className="result-title">Оплата прошла!</h2>
          <p style={{ fontSize: 32, fontWeight: 800, letterSpacing: -1, margin: '4px 0 8px' }}>
            {preview.fiatAmount.toLocaleString('ru-RU')} {preview.fiatCurrency}
          </p>
          <p className="result-desc">{preview.totalCrypto} USDT · {preview.recipient}</p>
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
            <Button onClick={handleRetry} style={{ marginBottom: 8 }}>Попробовать снова</Button>
            <Button variant="ghost" onClick={() => navigate('/')}>На главную</Button>
          </div>
        </div>
      )}
    </div>
  );
}
