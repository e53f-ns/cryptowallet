import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { v4 as uuid } from 'uuid';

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
  const timerRef = useRef<NodeJS.Timeout>();
  const idempotencyKeyRef = useRef(uuid());
  const navigate = useNavigate();

  // QR Scanner
  const [qrInput, setQrInput] = useState('');
  const [scannerActive, setScannerActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraRequested, setCameraRequested] = useState(false);
  const scannerRef = useRef<any>(null);
  const scanLockRef = useRef(false);
  const videoRef = useRef<HTMLDivElement>(null);

  // Start camera scanner only by explicit user action (important for iOS WebView)
  useEffect(() => {
    if (step !== 'scan') {
      void stopScanner();
      return;
    }
    if (cameraRequested) {
      void startScanner();
    }
    return () => { void stopScanner(); };
  }, [step, cameraRequested]);

  // Extra stop guards on lifecycle events
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) void stopScanner();
    };
    const onBeforeUnload = () => { void stopScanner(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
      void stopScanner();
    };
  }, []);

  async function startScanner() {
    if (scannerRef.current) return;
    setCameraError('');

    try {
      // Dynamic import to avoid SSR issues
      const { Html5Qrcode } = await import('html5-qrcode');

      const scanner = new Html5Qrcode('qr-reader', { verbose: false });
      scannerRef.current = scanner;

      // Try to use back camera first (mobile)
      const cameras = await Html5Qrcode.getCameras();
      let cameraId: string | undefined;

      if (cameras.length > 0) {
        // Prefer back camera
        const backCamera = cameras.find(
          c => c.label.toLowerCase().includes('back') ||
               c.label.toLowerCase().includes('rear') ||
               c.label.toLowerCase().includes('задн')
        );
        cameraId = backCamera?.id || cameras[cameras.length - 1].id;
      }

      const config = {
        fps: 10,
        qrbox: { width: 220, height: 220 },
        aspectRatio: 1.0,
        disableFlip: false,
      };

      if (cameraId) {
        await scanner.start(cameraId, config, onScanSuccess, onScanFailure);
      } else {
        // Fallback: use facingMode
        await scanner.start(
          { facingMode: 'environment' },
          config,
          onScanSuccess,
          onScanFailure,
        );
      }

      setScannerActive(true);
    } catch (err: any) {
      console.error('[QR Scanner] Start error:', err);

      if (err.toString().includes('NotAllowedError') || err.toString().includes('Permission')) {
        setCameraError('Нет доступа к камере. Разрешите доступ в настройках Telegram.');
      } else if (err.toString().includes('NotFoundError')) {
        setCameraError('Камера не найдена на устройстве.');
      } else if (err.toString().includes('NotReadableError')) {
        setCameraError('Камера занята другим приложением.');
      } else {
        setCameraError('Не удалось запустить камеру. Используйте ручной ввод.');
      }
      setScannerActive(false);
    }
  }

  function onScanSuccess(decodedText: string) {
    // Multi-scan protection: lock after first successful scan
    if (scanLockRef.current) return;
    scanLockRef.current = true;

    // Haptic feedback (Telegram Mini App)
    try {
      (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('medium');
    } catch {}

    stopScanner();
    handleQrData(decodedText);
  }

  function onScanFailure(_errorMessage: string) {
    // Silent — scanning continues
  }

  async function stopScanner() {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        await scannerRef.current.clear();
      } catch {}
      scannerRef.current = null;
    }
    setScannerActive(false);
  }

  // Process scanned QR data
  async function handleQrData(qrData: string) {
    if (!qrData.trim()) return;
    try {
      const data = await api.post('/payment/preview', {
        qrData,
        payNetwork: 'TRON_USDT',
      });
      setPreview(data);
      setTimer(data.expiresIn);
      setStep('preview');
    } catch (err: any) {
      setError(err.message || 'Не удалось обработать QR-код');
      setStep('error');
    }
  }

  // Manual QR input submit
  async function handleManualSubmit() {
    if (!qrInput.trim()) return;
    scanLockRef.current = true;
    await handleQrData(qrInput);
  }

  // Timer countdown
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

  // SSE status listener
  useEffect(() => {
    if (step !== 'processing' || !preview) return;

    const eventSource = new EventSource(
      `${import.meta.env.VITE_API_URL || 'http://localhost:3000/api'}/payment/${preview.paymentId}/events`,
    );

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setPaymentStatus(data.status);

        if (data.status === 'COMPLETED') {
          setStep('success');
          try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch {}
          eventSource.close();
        } else if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(data.status)) {
          setError(data.failureReason || 'Платёж не прошёл');
          try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('error'); } catch {}
          setStep('error');
          eventSource.close();
        }
      } catch {}
    };

    eventSource.onerror = () => {
      eventSource.close();
      pollStatus(preview.paymentId);
    };

    return () => eventSource.close();
  }, [step, preview]);

  async function pollStatus(paymentId: string) {
    for (let i = 0; i < 30; i++) {
      try {
        const status = await api.get(`/payment/${paymentId}/status`);
        setPaymentStatus(status.status);
        if (status.status === 'COMPLETED') { setStep('success'); return; }
        if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(status.status)) {
          setError(status.failureReason || 'Платёж не прошёл');
          setStep('error');
          return;
        }
      } catch {}
      await new Promise(r => setTimeout(r, 1000));
    }
    setError('Превышено время ожидания');
    setStep('error');
  }

  // Confirm payment
  const handleConfirm = useCallback(async () => {
    if (!preview || pin.length < 4) return;
    setStep('processing');
    try {
      await api.post('/payment/confirm', {
        paymentId: preview.paymentId,
        pin,
      }, {
        headers: { 'Idempotency-Key': idempotencyKeyRef.current },
      });
    } catch (err: any) {
      setError(err.message);
      setStep('error');
    }
  }, [preview, pin]);

  // PIN input
  function handlePinDigit(digit: string) {
    if (pin.length >= 6) return;
    const newPin = pin + digit;
    setPin(newPin);

    // Haptic
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}

    if (newPin.length >= 4) {
      setTimeout(() => setStep('processing'), 200);
    }
  }

  useEffect(() => {
    if (step === 'processing' && pin.length >= 4 && preview) {
      handleConfirm();
    }
  }, [step]);

  // Reset for retry
  function handleRetry() {
    setStep('scan');
    setError('');
    setPin('');
    setCameraError('');
    setCameraRequested(false);
    scanLockRef.current = false;
    idempotencyKeyRef.current = uuid();
  }

  return (
    <div className="page pay">
      {/* SCAN */}
      {step === 'scan' && (
        <div className="scan-screen">
          <h1>Оплатить по QR</h1>

          {/* Camera viewport */}
          <div className="qr-scanner-wrap">
            <div id="qr-reader" ref={videoRef} className="qr-reader-container" />

            <div className="scanner-overlay" aria-hidden="true">
              <div className="scanner-frame">
                <div className="scan-line" />
              </div>
            </div>

            {!cameraRequested && (
              <div className="scanner-loading">
                <button className="start-camera-btn" onClick={() => setCameraRequested(true)}>
                  Включить камеру
                </button>
                <p>Запуск по кнопке для совместимости с iOS Telegram</p>
              </div>
            )}

            {cameraRequested && !scannerActive && !cameraError && (
              <div className="scanner-loading">
                <div className="spinner">📷</div>
                <p>Запуск камеры...</p>
              </div>
            )}

            {cameraError && (
              <div className="scanner-error">
                <div style={{ fontSize: 48, marginBottom: 12 }}>📵</div>
                <p>{cameraError}</p>
                <button className="start-camera-btn" onClick={() => { setCameraError(''); setCameraRequested(true); }}>
                  Попробовать ещё раз
                </button>
              </div>
            )}
          </div>

          {scannerActive && (
            <p className="scan-hint">Наведите камеру на QR-код кассы</p>
          )}

          {/* Manual input fallback */}
          <div className="sticky-cta manual-input-section">
            <p className="manual-label">или введите данные вручную</p>
            <div className="dev-input">
              <input
                value={qrInput}
                onChange={e => setQrInput(e.target.value)}
                placeholder="Вставьте содержимое QR"
                onKeyDown={e => e.key === 'Enter' && handleManualSubmit()}
              />
              <button onClick={handleManualSubmit}>Скан</button>
            </div>
          </div>
        </div>
      )}

      {/* PREVIEW */}
      {step === 'preview' && preview && (
        <div className="preview-screen">
          <h1>Оплата</h1>
          <div className="preview-card">
            <div className="preview-recipient">{preview.recipient || 'Получатель'}</div>
            <div className="preview-fiat">
              {preview.fiatAmount.toLocaleString('ru-RU')} {preview.fiatCurrency}
            </div>
            <div className="preview-divider" />
            <div className="preview-row">
              <span>Сумма в крипте</span>
              <span>{preview.cryptoAmount} USDT</span>
            </div>
            <div className="preview-row">
              <span>Курс</span>
              <span>1 USDT = {preview.rate} ₽</span>
            </div>
            <div className="preview-row">
              <span>Комиссия ({preview.spread})</span>
              <span>{preview.fee} USDT</span>
            </div>
            <div className="preview-row total">
              <span>Итого</span>
              <span>{preview.totalCrypto} USDT</span>
            </div>
          </div>

          <div className={`timer ${timer <= 10 ? 'warning' : ''}`}>
            ⏱ Курс зафиксирован на {timer} сек
          </div>

          <div className="sticky-cta">
            <button className="pay-btn" onClick={() => { setPin(''); setStep('pin'); }}>
              Оплатить 💳
            </button>
            <button className="cancel-btn" onClick={() => navigate('/')}>Отмена</button>
          </div>
        </div>
      )}

      {/* PIN */}
      {step === 'pin' && (
        <div className="pin-screen">
          <h2>Введите PIN</h2>
          <p className="pin-hint">
            {preview?.fiatAmount?.toLocaleString('ru-RU')} ₽ → {preview?.recipient}
          </p>
          <div className="pin-dots">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className={`pin-dot ${pin.length > i ? 'filled' : ''}`} />
            ))}
          </div>
          <div className="pin-pad">
            {['1','2','3','4','5','6','7','8','9','','0','⌫'].map(key => (
              <button
                key={key}
                className="pin-key"
                onClick={() => {
                  if (key === '⌫') setPin(pin.slice(0, -1));
                  else if (key) handlePinDigit(key);
                }}
                disabled={!key}
              >
                {key}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* PROCESSING */}
      {step === 'processing' && (
        <div className="processing-screen">
          <div className="spinner">⏳</div>
          <h2>Обработка платежа...</h2>
          <p className="status-text">{paymentStatus || 'Подключаемся...'}</p>
        </div>
      )}

      {/* SUCCESS */}
      {step === 'success' && preview && (
        <div className="success-screen">
          <div className="success-icon">✅</div>
          <h2>Оплата прошла!</h2>
          <div className="success-amount">{preview.fiatAmount.toLocaleString('ru-RU')} ₽</div>
          <p>{preview.totalCrypto} USDT списано</p>
          <p className="success-recipient">{preview.recipient}</p>
          <div className="sticky-cta">
            <button className="pay-btn" onClick={() => navigate('/')}>Continue / На главную 🏠</button>
          </div>
        </div>
      )}

      {/* ERROR */}
      {step === 'error' && (
        <div className="error-screen">
          <div className="error-icon">❌</div>
          <h2>Ошибка</h2>
          <p className="error-text">{error}</p>
          <div className="sticky-cta">
            <button className="pay-btn" onClick={handleRetry}>Попробовать снова</button>
            <button className="cancel-btn" onClick={() => navigate('/')}>На главную</button>
          </div>
        </div>
      )}
    </div>
  );
}
