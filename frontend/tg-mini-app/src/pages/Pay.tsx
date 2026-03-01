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

  // QR Scanner (placeholder — real implementation uses html5-qrcode)
  const [qrInput, setQrInput] = useState('');

  // Timer countdown
  useEffect(() => {
    if (step === 'preview' && timer > 0) {
      timerRef.current = setTimeout(() => setTimer((t) => t - 1), 1000);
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
          eventSource.close();
        } else if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(data.status)) {
          setError(data.failureReason || 'Платёж не прошёл');
          setStep('error');
          eventSource.close();
        }
      } catch {}
    };

    eventSource.onerror = () => {
      // Fallback: poll manually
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

        if (status.status === 'COMPLETED') {
          setStep('success');
          return;
        }
        if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(status.status)) {
          setError(status.failureReason || 'Платёж не прошёл');
          setStep('error');
          return;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 1000));
    }
    setError('Превышено время ожидания');
    setStep('error');
  }

  // Submit QR
  async function handleQrSubmit() {
    if (!qrInput.trim()) return;
    try {
      const data = await api.post('/payment/preview', {
        qrData: qrInput,
        payNetwork: 'TRON_USDT',
      });
      setPreview(data);
      setTimer(data.expiresIn);
      setStep('preview');
    } catch (err: any) {
      setError(err.message);
      setStep('error');
    }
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
    if (newPin.length >= 4) {
      // Auto-submit after 4 digits
      setTimeout(() => {
        setStep('processing');
        // Will trigger confirm
      }, 200);
    }
  }

  // Auto-confirm when pin ready and step changes to processing
  useEffect(() => {
    if (step === 'processing' && pin.length >= 4 && preview) {
      handleConfirm();
    }
  }, [step]);

  return (
    <div className="page pay">
      {/* SCAN */}
      {step === 'scan' && (
        <div className="scan-screen">
          <h1>Оплатить по QR</h1>
          <div className="qr-scanner-placeholder">
            <div className="scanner-frame">📷</div>
            <p>Наведите камеру на QR-код кассы</p>
          </div>
          {/* Dev: manual QR input */}
          <div className="dev-input">
            <input
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="QR data (dev mode)"
            />
            <button onClick={handleQrSubmit}>→</button>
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

          <button className="pay-btn" onClick={() => { setPin(''); setStep('pin'); }}>
            Оплатить 💳
          </button>
          <button className="cancel-btn" onClick={() => navigate('/')}>
            Отмена
          </button>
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
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`pin-dot ${pin.length > i ? 'filled' : ''}`} />
            ))}
          </div>
          <div className="pin-pad">
            {['1','2','3','4','5','6','7','8','9','','0','⌫'].map((key) => (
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
          <div className="success-amount">
            {preview.fiatAmount.toLocaleString('ru-RU')} ₽
          </div>
          <p>{preview.totalCrypto} USDT списано</p>
          <p className="success-recipient">{preview.recipient}</p>
          <button className="pay-btn" onClick={() => navigate('/')}>
            На главную 🏠
          </button>
        </div>
      )}

      {/* ERROR */}
      {step === 'error' && (
        <div className="error-screen">
          <div className="error-icon">❌</div>
          <h2>Ошибка</h2>
          <p className="error-text">{error}</p>
          <button className="pay-btn" onClick={() => { setStep('scan'); setError(''); setPin(''); idempotencyKeyRef.current = uuid(); }}>
            Попробовать снова
          </button>
          <button className="cancel-btn" onClick={() => navigate('/')}>
            На главную
          </button>
        </div>
      )}
    </div>
  );
}
