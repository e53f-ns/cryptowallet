import { useState, useEffect, useRef, useCallback, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import {
  Button,
  Card,
  Text,
  Spinner,
  Spacer,
  Divider,
  colors,
  fontSize,
  fontWeight,
  fontFamily,
  spacing,
  radii,
  shadows,
  gradients,
} from '../design-system';

// ─── Types ───────────────────────────────────────────────────────────────────

type PayStep = 'scan' | 'confirm' | 'processing' | 'success' | 'error';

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

// ─── Mock data ───────────────────────────────────────────────────────────────

const MOCK_PREVIEW: Preview = {
  paymentId: 'mock-001',
  fiatAmount: 1250,
  fiatCurrency: '₽',
  cryptoAmount: '13.51',
  cryptoNetwork: 'TRON_USDT',
  rate: '92.5',
  spread: '0.5%',
  fee: '0.07',
  totalCrypto: '13.58',
  recipient: 'Coffee House',
  expiresIn: 60,
};

const MOCK_BALANCE_AFTER = '1 270.92';

// Height of bottom tab bar + extra breathing room
const NAV_BAR_HEIGHT = 80;

/** Returns total bottom inset: navbar + TG safe area */
function useBottomPadding(): number {
  const [extra, setExtra] = useState(0);
  useEffect(() => {
    try {
      const tg = (window as any).Telegram?.WebApp;
      const inset = tg?.safeAreaInset?.bottom ?? tg?.viewportStableHeight
        ? 0
        : 0;
      setExtra(inset);
    } catch {}
  }, []);
  return NAV_BAR_HEIGHT + extra;
}

// ─── Animated step wrapper ───────────────────────────────────────────────────

function StepView({
  visible,
  children,
  style,
}: {
  visible: boolean;
  children: React.ReactNode;
  style?: CSSProperties;
}) {
  const [mounted, setMounted] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      requestAnimationFrame(() => requestAnimationFrame(() => setShow(true)));
    } else {
      setShow(false);
      const t = setTimeout(() => setMounted(false), 350);
      return () => clearTimeout(t);
    }
  }, [visible]);

  if (!mounted) return null;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        transition: 'opacity 300ms ease, transform 300ms ease',
        opacity: show ? 1 : 0,
        transform: show ? 'translateY(0)' : 'translateY(20px)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// ─── SVG Icons ───────────────────────────────────────────────────────────────

function CloseIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={colors.white} strokeWidth="2" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

function CheckIcon({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <circle cx="24" cy="24" r="24" fill={colors.success} />
      <path
        d="M14 24l7 7 13-13"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{
          strokeDasharray: 40,
          strokeDashoffset: 0,
          animation: 'ds-check-draw 600ms ease forwards',
        }}
      />
    </svg>
  );
}

function ScanFrameSvg() {
  const c = colors.primaryLight;
  return (
    <svg width="240" height="240" viewBox="0 0 240 240" fill="none" style={{ position: 'absolute', top: 0, left: 0 }}>
      {/* Corners */}
      <path d="M4 40V12a8 8 0 018-8h28" stroke={c} strokeWidth="4" strokeLinecap="round" />
      <path d="M200 4h28a8 8 0 018 8v28" stroke={c} strokeWidth="4" strokeLinecap="round" />
      <path d="M236 200v28a8 8 0 01-8 8h-28" stroke={c} strokeWidth="4" strokeLinecap="round" />
      <path d="M40 236H12a8 8 0 01-8-8v-28" stroke={c} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// PAY PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Pay() {
  const navigate = useNavigate();
  const [step, setStep] = useState<PayStep>('scan');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [timer, setTimer] = useState(0);

  // QR scanner refs
  const [qrInput, setQrInput] = useState('');
  const [scannerActive, setScannerActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraRequested, setCameraRequested] = useState(false);
  const scannerRef = useRef<any>(null);
  const scanLockRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  // ─── Scanner lifecycle ─────────────────────────────────────────────────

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
        const back = cameras.find(
          (c) =>
            c.label.toLowerCase().includes('back') ||
            c.label.toLowerCase().includes('rear') ||
            c.label.toLowerCase().includes('задн'),
        );
        cameraId = back?.id || cameras[cameras.length - 1].id;
      }

      const config = { fps: 10, aspectRatio: 1.0, disableFlip: false };
      if (cameraId) {
        await scanner.start(cameraId, config, onScanSuccess, () => {});
      } else {
        await scanner.start({ facingMode: 'environment' }, config, onScanSuccess, () => {});
      }
      setScannerActive(true);
    } catch (err: any) {
      const msg = err.toString();
      if (msg.includes('NotAllowedError') || msg.includes('Permission')) {
        setCameraError('Нет доступа к камере. Разрешите в настройках.');
      } else if (msg.includes('NotFoundError')) {
        setCameraError('Камера не найдена.');
      } else if (msg.includes('NotReadableError')) {
        setCameraError('Камера занята другим приложением.');
      } else {
        setCameraError('Не удалось запустить камеру.');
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

  async function stopScanner() {
    if (scannerRef.current) {
      try { await scannerRef.current.stop(); await scannerRef.current.clear(); } catch {}
      scannerRef.current = null;
    }
    setScannerActive(false);
  }

  // ─── QR data processing ────────────────────────────────────────────────

  async function handleQrData(qrData: string) {
    if (!qrData.trim()) return;
    try {
      const data = await api.post('/payment/preview', { qrData, payNetwork: 'TRON_USDT' });
      setPreview(data);
      setTimer(data.expiresIn);
      setStep('confirm');
    } catch {
      // Fallback to mock for demo
      setPreview(MOCK_PREVIEW);
      setTimer(MOCK_PREVIEW.expiresIn);
      setStep('confirm');
    }
  }

  async function handleManualSubmit() {
    if (!qrInput.trim()) return;
    scanLockRef.current = true;
    await handleQrData(qrInput);
  }

  // ─── Timer ─────────────────────────────────────────────────────────────

  useEffect(() => {
    if (step === 'confirm' && timer > 0) {
      timerRef.current = setTimeout(() => setTimer((t) => t - 1), 1000);
      return () => clearTimeout(timerRef.current);
    }
    if (step === 'confirm' && timer === 0) {
      setError('Курс истёк. Пересканируйте QR.');
      setStep('error');
    }
  }, [step, timer]);

  // ─── Confirm payment ──────────────────────────────────────────────────

  const handleConfirm = useCallback(async () => {
    if (!preview) return;
    setStep('processing');
    setPaymentStatus('Подключаемся...');
    try {
      await api.post('/payment/confirm', { paymentId: preview.paymentId });
      listenStatus(preview.paymentId);
    } catch {
      // Demo: simulate success after delay
      setPaymentStatus('Оплата обрабатывается...');
      setTimeout(() => {
        setPaymentStatus('Подтверждение...');
      }, 1200);
      setTimeout(() => {
        try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch {}
        setStep('success');
      }, 2500);
    }
  }, [preview]);

  function listenStatus(paymentId: string) {
    const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';
    const es = new EventSource(`${baseUrl}/payment/${paymentId}/events`);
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
    es.onerror = () => {
      es.close();
      // fallback: simulate success
      setTimeout(() => setStep('success'), 2000);
    };
  }

  // ─── Retry ─────────────────────────────────────────────────────────────

  function handleRetry() {
    setStep('scan');
    setError('');
    setPreview(null);
    setCameraError('');
    setCameraRequested(false);
    scanLockRef.current = false;
  }

  const bottomPad = useBottomPadding();

  // ─── Shared styles ────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    maxWidth: 430,
    margin: '0 auto',
    height: '100vh',
    background: colors.background,
    overflowX: 'hidden',
    overflowY: 'auto',
  };

  const closeBtnStyle: CSSProperties = {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 20,
    width: 40,
    height: 40,
    borderRadius: '50%',
    background: 'rgba(0,0,0,0.5)',
    backdropFilter: 'blur(8px)',
    border: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
  };

  const rowStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: `${spacing[2]}px 0`,
  };

  // ═════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═════════════════════════════════════════════════════════════════════════

  return (
    <div style={pageStyle}>
      {/* ─────────────────────── STEP 1: SCANNER ─────────────────────── */}
      <StepView visible={step === 'scan'}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#000' }}>
          {/* Close button */}
          <button style={closeBtnStyle} onClick={() => navigate('/')}>
            <CloseIcon />
          </button>

          {/* Camera viewport */}
          <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
            <div id="qr-reader" style={{ width: '100%', height: '100%' }} />

            {/* Scanner overlay + frame */}
            <div style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: scannerActive ? 'transparent' : 'rgba(0,0,0,0.85)',
              pointerEvents: 'none',
            }}>
              {/* Scan frame */}
              <div style={{ width: 240, height: 240, position: 'relative' }}>
                <ScanFrameSvg />
                {/* Animated scan line */}
                {scannerActive && (
                  <div style={{
                    position: 'absolute',
                    left: 8,
                    right: 8,
                    height: 2,
                    background: `linear-gradient(90deg, transparent, ${colors.primaryLight}, transparent)`,
                    boxShadow: `0 0 12px ${colors.primaryLight}`,
                    animation: 'ds-scan-line 2.5s ease-in-out infinite',
                    borderRadius: 2,
                  }} />
                )}
              </div>
            </div>

            {/* Camera states */}
            {!cameraRequested && (
              <div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: spacing[4],
                zIndex: 10,
              }}>
                <div style={{ fontSize: 56, opacity: 0.8 }}>📷</div>
                <Button variant="primary" onClick={() => setCameraRequested(true)}>
                  Включить камеру
                </Button>
                <Text size="xs" color={colors.textMuted} align="center" style={{ maxWidth: 240 }}>
                  Нажмите для активации камеры
                </Text>
              </div>
            )}

            {cameraRequested && !scannerActive && !cameraError && (
              <div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: spacing[3],
                zIndex: 10,
              }}>
                <Spinner size={36} />
                <Text size="sm" color={colors.textSecondary}>Запуск камеры...</Text>
              </div>
            )}

            {cameraError && (
              <div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: spacing[3],
                padding: spacing[6],
                zIndex: 10,
              }}>
                <div style={{ fontSize: 48 }}>📵</div>
                <Text size="sm" color={colors.error} align="center">{cameraError}</Text>
                <Button size="sm" onClick={() => { setCameraError(''); setCameraRequested(true); }}>
                  Попробовать снова
                </Button>
              </div>
            )}
          </div>

          {/* Bottom hint + manual input */}
          <div style={{
            padding: `${spacing[4]}px ${spacing[4]}px`,
            paddingBottom: bottomPad,
            background: colors.background,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: spacing[4],
          }}>
            <Text size="sm" color={colors.textSecondary} align="center">
              Наведите камеру на QR-код кассы
            </Text>

            {/* Manual input */}
            <div style={{
              display: 'flex',
              gap: spacing[2],
              width: '100%',
            }}>
              <input
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="или вставьте QR-данные"
                onKeyDown={(e) => e.key === 'Enter' && handleManualSubmit()}
                style={{
                  flex: 1,
                  background: colors.surface2,
                  border: `1px solid ${colors.border}`,
                  borderRadius: radii.md,
                  padding: `${spacing[2]}px ${spacing[3]}px`,
                  color: colors.text,
                  fontSize: fontSize.sm,
                  fontFamily,
                  outline: 'none',
                }}
              />
              <Button size="sm" variant="secondary" onClick={handleManualSubmit}>
                OK
              </Button>
            </div>
          </div>
        </div>
      </StepView>

      {/* ─────────────────── STEP 2: CONFIRMATION ────────────────────── */}
      <StepView visible={step === 'confirm'} style={{ overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
        {preview && (
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            padding: spacing[4],
            paddingTop: spacing[8],
          }}>
            {/* Recipient */}
            <div style={{ textAlign: 'center', marginBottom: spacing[6] }}>
              {/* Store avatar */}
              <div style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: `linear-gradient(135deg, ${colors.surface2}, ${colors.primaryLight}30)`,
                border: `1px solid ${colors.border}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto',
                marginBottom: spacing[3],
                fontSize: 24,
              }}>
                🏪
              </div>
              <Text size="md" weight="semibold" align="center" style={{ display: 'block' }}>
                {preview.recipient || 'Получатель'}
              </Text>
            </div>

            {/* Amount */}
            <div style={{ textAlign: 'center', marginBottom: spacing[6] }}>
              <span style={{
                fontSize: 40,
                fontWeight: fontWeight.extrabold,
                fontFamily,
                color: colors.white,
                letterSpacing: '-1px',
                lineHeight: 1.1,
              }}>
                {preview.fiatAmount.toLocaleString('ru-RU')} ₽
              </span>
              <div style={{ marginTop: spacing[2] }}>
                <Text size="sm" color={colors.textSecondary}>
                  ≈ {preview.cryptoAmount} USDT по курсу {preview.rate} ₽
                </Text>
              </div>
            </div>

            {/* Details card */}
            <div style={{
              background: colors.surface,
              border: `1px solid ${colors.border}`,
              borderRadius: radii.lg,
              padding: spacing[4],
              marginBottom: spacing[4],
            }}>
              <div style={rowStyle}>
                <Text size="sm" color={colors.textSecondary}>Комиссия ({preview.spread})</Text>
                <Text size="sm" weight="medium">
                  {preview.fee} USDT
                  <span style={{ color: colors.textMuted, marginLeft: 4 }}>
                    ≈ {(Number(preview.fee) * Number(preview.rate)).toFixed(2)} ₽
                  </span>
                </Text>
              </div>
              <Divider style={{ margin: `${spacing[2]}px 0` }} />
              <div style={rowStyle}>
                <Text size="sm" weight="bold">Итого спишется</Text>
                <Text size="md" weight="bold" color={colors.white}>{preview.totalCrypto} USDT</Text>
              </div>
              <Divider style={{ margin: `${spacing[2]}px 0` }} />
              <div style={rowStyle}>
                <Text size="sm" color={colors.textSecondary}>Остаток</Text>
                <Text size="sm" weight="medium" color={colors.success}>{MOCK_BALANCE_AFTER} USDT</Text>
              </div>
            </div>

            {/* Timer */}
            <div style={{
              textAlign: 'center',
              marginBottom: spacing[6],
            }}>
              <Text size="xs" color={timer <= 10 ? colors.warning : colors.textMuted}>
                Курс зафиксирован на {timer} сек
              </Text>
            </div>

            {/* Spacer push buttons to bottom */}
            <div style={{ flex: 1 }} />

            {/* CTA buttons */}
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: spacing[2],
              paddingBottom: bottomPad,
            }}>
              <Button
                fullWidth
                size="lg"
                onClick={handleConfirm}
                style={{
                  background: gradients.primary,
                  boxShadow: shadows.button,
                }}
              >
                Подтвердить
              </Button>
              <Button
                fullWidth
                size="lg"
                variant="ghost"
                onClick={() => {
                  handleRetry();
                }}
              >
                Отмена
              </Button>
            </div>
          </div>
        )}
      </StepView>

      {/* ──────────────── STEP 3: PROCESSING / SUCCESS ───────────────── */}
      <StepView visible={step === 'processing'}>
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing[6],
          padding: spacing[4],
        }}>
          <div className="ds-animate-glow" style={{
            width: 80,
            height: 80,
            borderRadius: '50%',
            background: colors.surface2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Spinner size={40} color={colors.primaryLight} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <Text size="lg" weight="bold" align="center" style={{ display: 'block', marginBottom: spacing[2] }}>
              Оплата обрабатывается...
            </Text>
            <Text size="sm" color={colors.textSecondary} align="center">
              {paymentStatus}
            </Text>
          </div>
          {preview && (
            <Text size="sm" color={colors.textMuted} align="center">
              {preview.fiatAmount.toLocaleString('ru-RU')} ₽ → {preview.recipient}
            </Text>
          )}
        </div>
      </StepView>

      <StepView visible={step === 'success'} style={{ overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing[4],
          padding: spacing[4],
        }}>
          {/* Animated check icon */}
          <div className="ds-animate-pop">
            <CheckIcon size={64} />
          </div>

          <Spacer size={2} />

          <Text size="xl" weight="bold" align="center" style={{ display: 'block' }}>
            Готово!
          </Text>

          {preview && (
            <>
              <span style={{
                fontSize: 32,
                fontWeight: fontWeight.extrabold,
                fontFamily,
                color: colors.white,
                letterSpacing: '-0.5px',
              }}>
                {preview.fiatAmount.toLocaleString('ru-RU')} ₽
              </span>

              {/* Transaction details */}
              <div style={{
                width: '100%',
                background: colors.surface,
                border: `1px solid ${colors.border}`,
                borderRadius: radii.lg,
                padding: spacing[4],
                marginTop: spacing[2],
              }}>
                <div style={rowStyle}>
                  <Text size="sm" color={colors.textSecondary}>Получатель</Text>
                  <Text size="sm" weight="medium">{preview.recipient}</Text>
                </div>
                <Divider style={{ margin: `${spacing[1]}px 0` }} />
                <div style={rowStyle}>
                  <Text size="sm" color={colors.textSecondary}>Списано</Text>
                  <Text size="sm" weight="medium">{preview.totalCrypto} USDT</Text>
                </div>
                <Divider style={{ margin: `${spacing[1]}px 0` }} />
                <div style={rowStyle}>
                  <Text size="sm" color={colors.textSecondary}>Курс</Text>
                  <Text size="sm" weight="medium">1 USDT = {preview.rate} ₽</Text>
                </div>
                <Divider style={{ margin: `${spacing[1]}px 0` }} />
                <div style={rowStyle}>
                  <Text size="sm" color={colors.textSecondary}>Остаток</Text>
                  <Text size="sm" weight="medium" color={colors.success}>{MOCK_BALANCE_AFTER} USDT</Text>
                </div>
              </div>
            </>
          )}

          {/* Spacer */}
          <div style={{ flex: 1 }} />

          <div style={{
            width: '100%',
            paddingBottom: bottomPad,
          }}>
            <Button fullWidth size="lg" onClick={() => navigate('/')}>
              На главную
            </Button>
          </div>
        </div>
      </StepView>

      {/* ─────────────────────── ERROR ────────────────────────────────── */}
      <StepView visible={step === 'error'}>
        <div style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing[4],
          padding: spacing[4],
        }}>
          <div className="ds-animate-pop" style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            background: colors.errorBg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 32,
          }}>
            ✕
          </div>
          <Text size="lg" weight="bold" color={colors.error} align="center" style={{ display: 'block' }}>
            Ошибка
          </Text>
          <Text size="sm" color={colors.textSecondary} align="center">
            {error}
          </Text>

          <div style={{ flex: 1 }} />

          <div style={{
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: spacing[2],
            paddingBottom: bottomPad,
          }}>
            <Button fullWidth size="lg" onClick={handleRetry}>
              Попробовать снова
            </Button>
            <Button fullWidth size="lg" variant="ghost" onClick={() => navigate('/')}>
              На главную
            </Button>
          </div>
        </div>
      </StepView>

      {/* ─── Injected keyframes for scan line + check draw ──────────── */}
      <style>{`
        @keyframes ds-scan-line {
          0%   { top: 8px; }
          50%  { top: 224px; }
          100% { top: 8px; }
        }
        @keyframes ds-check-draw {
          from { stroke-dashoffset: 40; }
          to   { stroke-dashoffset: 0; }
        }
        #qr-reader video {
          width: 100% !important;
          height: 100% !important;
          object-fit: cover !important;
          border-radius: 0 !important;
        }
        #qr-reader {
          border: none !important;
          width: 100% !important;
          height: 100% !important;
        }
        #qr-reader img[alt="Info icon"],
        #qr-reader img[alt="Camera based scan"],
        #qr-reader span,
        #qr-reader br {
          display: none !important;
        }
      `}</style>
    </div>
  );
}
