import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import Button from '../components/Button';

function generateId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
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
  const [step, setStep] = useState<PayStep>('scan');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pin, setPin] = useState('');
  const [timer, setTimer] = useState(30);
  const [error, setError] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const idempotencyKeyRef = useRef(generateId());
  const navigate = useNavigate();

  const [qrInput, setQrInput] = useState('');
  const [scannerActive, setScannerActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraRequested, setCameraRequested] = useState(false);
  const scannerRef = useRef<any>(null);
  const scanLockRef = useRef(false);
  const videoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (step !== 'scan') {
      void stopScanner();
      return;
    }
    if (cameraRequested) void startScanner();
    return () => { void stopScanner(); };
  }, [step, cameraRequested]);

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) void stopScanner(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', () => void stopScanner());
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void stopScanner();
    };
  }, []);

  async function startScanner() {
    if (scannerRef.current) return;
    setCameraError('');
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const scanner = new Html5Qrcode('qr-reader', { verbose: false });
      scannerRef.current = scanner;
      const cameras = await Html5Qrcode.getCameras();
      let cameraId: string | undefined;
      if (cameras.length > 0) {
        const back = cameras.find(c =>
          c.label.toLowerCase().includes('back') ||
          c.label.toLowerCase().includes('rear') ||
          c.label.toLowerCase().includes('задн')
        );
        cameraId = back?.id || cameras[cameras.length - 1].id;
      }
      const config = { fps: 10, aspectRatio: 1.0, disableFlip: false };
      if (cameraId) {
        await scanner.start(cameraId, config, onScanSuccess, onScanFailure);
      } else {
        await scanner.start({ facingMode: 'environment' }, config, onScanSuccess, onScanFailure);
      }
      setScannerActive(true);
    } catch (err: any) {
      const msg = err.toString();
      if (msg.includes('NotAllowedError') || msg.includes('Permission')) {
        setCameraError('Нет доступа к камере. Разрешите доступ в настройках Telegram.');
      } else if (msg.includes('NotFoundError')) {
        setCameraError('Камера не найдена на устройстве.');
      } else if (msg.includes('NotReadableError')) {
        setCameraError('Камера занята другим приложением.');
      } else {
        setCameraError('Не удалось запустить камеру. Используйте ручной ввод.');
      }
      setScannerActive(false);
    }
  }

  function onScanSuccess(decodedText: string) {
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('medium'); } catch {}
    stopScanner();
    handleQrData(decodedText);
  }

  function onScanFailure(_msg: string) { /* silent */ }

  async function stopScanner() {
    if (scannerRef.current) {
      try { await scannerRef.current.stop(); await scannerRef.current.clear(); } catch {}
      scannerRef.current = null;
    }
    setScannerActive(false);
  }

  async function handleQrData(qrData: string) {
    if (!qrData.trim()) return;
    try {
      const data = await api.post('/payment/preview', { qrData, payNetwork: 'TRON_USDT' });
      setPreview(data);
      setTimer(data.expiresIn);
      setStep('preview');
    } catch (err: any) {
      setError(err.message || 'Не удалось обработать QR-код');
      setStep('error');
    }
  }

  async function handleManualSubmit() {
    if (!qrInput.trim()) return;
    scanLockRef.current = true;
    await handleQrData(qrInput);
  }

  useEffect(() => {
    if (step === 'preview' && timer > 0) {
      timerRef.current = setTimeout(() => setTimer(t => t - 1), 1000);
      return () => clearTimeout(timerRef.current);
    }
    if (step === 'preview' && timer === 0) {
      setError('Курс истёк. Пересканируйте QR.');
      setStep('error');
    }
  }, [step, timer]);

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
          setError(data.failureReason || 'Платёж не прошёл');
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
          setError(s.failureReason || 'Платёж не прошёл');
          setStep('error');
          return;
        }
      } catch {}
      await new Promise(r => setTimeout(r, 1000));
    }
    setError('Превышено время ожидания');
    setStep('error');
  }

  const handleConfirm = useCallback(async () => {
    if (!preview || pin.length < 4) return;
    setStep('processing');
    try {
      await api.post('/payment/confirm', { paymentId: preview.paymentId, pin }, {
        headers: { 'Idempotency-Key': idempotencyKeyRef.current },
      });
    } catch (err: any) {
      setError(err.message);
      setStep('error');
    }
  }, [preview, pin]);

  function handlePinDigit(digit: string) {
    if (pin.length >= 6) return;
    const newPin = pin + digit;
    setPin(newPin);
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
    if (newPin.length >= 4) setTimeout(() => setStep('processing'), 200);
  }

  useEffect(() => {
    if (step === 'processing' && pin.length >= 4 && preview) handleConfirm();
  }, [step]);

  function handleRetry() {
    setStep('scan');
    setError('');
    setPin('');
    setCameraError('');
    setCameraRequested(false);
    scanLockRef.current = false;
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

          {/* Camera viewport */}
          <div className="scanner-wrap">
            <div id="qr-reader" ref={videoRef} className="qr-reader-container" />
            <div className="scanner-overlay" aria-hidden="true">
              <div className="scanner-frame">
                <div className="scan-line" />
              </div>
            </div>

            {!cameraRequested && (
              <div className="scanner-state">
                <Button onClick={() => setCameraRequested(true)} style={{ marginBottom: 8, width: 'auto', padding: '12px 20px' }}>
                  Включить камеру
                </Button>
                <p style={{ fontSize: 12, color: 'var(--text-2)', textAlign: 'center' }}>
                  Для совместимости с iOS Telegram
                </p>
              </div>
            )}

            {cameraRequested && !scannerActive && !cameraError && (
              <div className="scanner-state">
                <div className="spinner-icon" style={{ fontSize: 40 }}>📷</div>
                <p>Запуск камеры...</p>
              </div>
            )}

            {cameraError && (
              <div className="scanner-state">
                <div style={{ fontSize: 40, marginBottom: 12 }}>📵</div>
                <p style={{ marginBottom: 12, lineHeight: 1.6 }}>{cameraError}</p>
                <Button size="sm" style={{ width: 'auto', padding: '10px 16px' }} onClick={() => { setCameraError(''); setCameraRequested(true); }}>
                  Повторить
                </Button>
              </div>
            )}
          </div>

          {scannerActive && (
            <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '12px 0 20px', textAlign: 'center' }}>
              Наведите камеру на QR-код кассы
            </p>
          )}

          {/* Manual fallback */}
          <div style={{ width: '100%', marginTop: 16 }}>
            <p style={{ fontSize: 12, color: 'var(--text-2)', textAlign: 'center', marginBottom: 10 }}>
              или введите данные вручную
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="field-input"
                style={{ flex: 1 }}
                value={qrInput}
                onChange={e => setQrInput(e.target.value)}
                placeholder="Вставьте содержимое QR"
                onKeyDown={e => e.key === 'Enter' && handleManualSubmit()}
              />
              <Button style={{ width: 'auto', padding: '14px 20px' }} onClick={handleManualSubmit}>
                →
              </Button>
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

          {/* Timer */}
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 16px',
            borderRadius: 'var(--radius-full)',
            background: timer <= 10 ? 'var(--warning-bg)' : 'var(--surface)',
            border: `1px solid ${timer <= 10 ? 'rgba(245,158,11,0.2)' : 'var(--border)'}`,
            color: timer <= 10 ? 'var(--warning)' : 'var(--text-2)',
            fontSize: 13,
            fontWeight: 600,
            marginBottom: 20,
          }}>
            ⏱ Курс зафиксирован на {timer} сек
          </div>

          <div className="sticky-cta">
            <Button onClick={() => { setPin(''); setStep('pin'); }} style={{ marginBottom: 8 }}>
              Оплатить
            </Button>
            <Button variant="ghost" onClick={() => navigate('/')}>Отмена</Button>
          </div>
        </div>
      )}

      {/* ── PIN ── */}
      {step === 'pin' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 24, textAlign: 'center' }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Введите PIN</h2>
          <p style={{ fontSize: 14, color: 'var(--text-2)', marginBottom: 0 }}>
            {preview?.fiatAmount?.toLocaleString('ru-RU')} ₽ → {preview?.recipient}
          </p>
          <div className="pin-dots">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className={`pin-dot ${pin.length > i ? 'filled' : ''}`} />
            ))}
          </div>
          <div className="pin-pad">
            {['1','2','3','4','5','6','7','8','9','','0','⌫'].map((key, i) => (
              <button
                key={i}
                className="pin-key"
                disabled={!key}
                onClick={() => {
                  if (key === '⌫') setPin(p => p.slice(0, -1));
                  else if (key) handlePinDigit(key);
                }}
              >
                {key}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── PROCESSING ── */}
      {step === 'processing' && (
        <div className="result-screen">
          <div className="spinner-icon">⏳</div>
          <h2 className="result-title">Обработка...</h2>
          <p className="result-desc">{paymentStatus || 'Подключаемся к платёжной системе'}</p>
        </div>
      )}

      {/* ── SUCCESS ── */}
      {step === 'success' && preview && (
        <div className="result-screen">
          <div className="result-icon">✅</div>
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
          <div className="result-icon">❌</div>
          <h2 className="result-title">Ошибка</h2>
          <p className="result-desc" style={{ color: 'var(--error)' }}>{error}</p>
          <div className="sticky-cta">
            <Button onClick={handleRetry} style={{ marginBottom: 8 }}>
              Попробовать снова
            </Button>
            <Button variant="ghost" onClick={() => navigate('/')}>На главную</Button>
          </div>
        </div>
      )}
    </div>
  );
}
