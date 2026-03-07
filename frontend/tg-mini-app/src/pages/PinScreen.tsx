import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { useAuthStore } from '../stores/auth';
import { colors, spacing, radii, fontFamily, fontWeight, fontSize, Text, Spacer } from '../design-system';

// ─── Keyframes injection ─────────────────────────────────────────────────────

const pinKeyframesInjected = { current: false };
function ensurePinKeyframes() {
  if (pinKeyframesInjected.current || typeof document === 'undefined') return;
  const id = 'pin-screen-keyframes';
  if (document.getElementById(id)) { pinKeyframesInjected.current = true; return; }
  const tag = document.createElement('style');
  tag.id = id;
  tag.textContent = `
@keyframes pin-shake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-10px)}40%,80%{transform:translateX(10px)}}
@keyframes pin-pop{0%{transform:scale(0.5);opacity:0.3}50%{transform:scale(1.2)}100%{transform:scale(1);opacity:1}}
@keyframes pin-fade-in{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}
`;
  document.head.appendChild(tag);
  pinKeyframesInjected.current = true;
}

// ─── Props ───────────────────────────────────────────────────────────────────

interface PinScreenProps {
  onSuccess: () => void;
  onResetPin?: () => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function PinScreen({ onSuccess, onResetPin }: PinScreenProps) {
  ensurePinKeyframes();

  const { verifyPin } = useAuthStore();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [attemptsLeft, setAttemptsLeft] = useState(5);
  const [locked, setLocked] = useState(false);
  const [lockTimer, setLockTimer] = useState(0);
  const [shaking, setShaking] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const lockInterval = useRef<ReturnType<typeof setInterval>>();

  // Lock countdown
  useEffect(() => {
    if (lockTimer > 0) {
      lockInterval.current = setInterval(() => {
        setLockTimer(prev => {
          if (prev <= 1) {
            setLocked(false);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(lockInterval.current);
    }
  }, [lockTimer]);

  // Auto-submit on 4 digits
  useEffect(() => {
    if (pin.length === 4) {
      handleVerify(pin);
    }
  }, [pin]);

  async function handleVerify(code: string) {
    if (locked || verifying) return;
    setVerifying(true);
    setError('');

    try {
      const result = await verifyPin(code);

      if (result.valid) {
        onSuccess();
        return;
      }

      setAttemptsLeft(result.attemptsLeft);
      triggerShake();

      if (result.locked || result.attemptsLeft <= 0) {
        setLocked(true);
        setLockTimer(30);
        setError('Слишком много попыток. Подождите 30 секунд');
      } else {
        setError(`Неверный PIN. Осталось попыток: ${result.attemptsLeft}`);
      }
    } catch (err: any) {
      triggerShake();
      setError(err.message || 'Ошибка проверки');
    } finally {
      setPin('');
      setVerifying(false);
    }
  }

  function triggerShake() {
    setShaking(true);
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('error'); } catch {}
    setTimeout(() => setShaking(false), 500);
  }

  function handleDigit(d: string) {
    if (locked || pin.length >= 4 || verifying) return;
    setPin(prev => prev + d);
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  function handleBackspace() {
    if (locked || verifying) return;
    setPin(prev => prev.slice(0, -1));
  }

  // ─── Styles ──────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    minHeight: '100vh',
    background: colors.background,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing[6],
    animation: 'pin-fade-in 400ms ease both',
  };

  const dotRowStyle: CSSProperties = {
    display: 'flex',
    gap: spacing[4],
    marginBottom: spacing[4],
    animation: shaking ? 'pin-shake 400ms ease' : 'none',
  };

  const dotStyle = (filled: boolean): CSSProperties => ({
    width: 16,
    height: 16,
    borderRadius: '50%',
    background: filled ? colors.primaryLight : 'transparent',
    border: `2px solid ${filled ? colors.primaryLight : colors.border}`,
    transition: 'all 150ms ease',
    animation: filled ? 'pin-pop 200ms ease' : 'none',
  });

  const keypadStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: spacing[2],
    maxWidth: 280,
    width: '100%',
  };

  const keyStyle: CSSProperties = {
    width: '100%',
    aspectRatio: '1.5',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: colors.surface2,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.lg,
    color: colors.white,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
    fontFamily,
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
    transition: 'transform 100ms ease, background 100ms ease',
  };

  const emptyKeyStyle: CSSProperties = {
    ...keyStyle,
    background: 'transparent',
    border: 'none',
    cursor: 'default',
  };

  const backKeyStyle: CSSProperties = {
    ...keyStyle,
    background: 'transparent',
    border: 'none',
  };

  // ─── Render ──────────────────────────────────────────────────────────────

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div style={pageStyle}>
      {/* Lock icon */}
      <div style={{ marginBottom: spacing[4] }}>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke={colors.primaryLight} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" />
          <path d="M7 11V7a5 5 0 0110 0v4" />
        </svg>
      </div>

      <Text size="lg" weight="bold" style={{ marginBottom: spacing[2] }}>
        Введите PIN-код
      </Text>

      {error ? (
        <Text size="xs" color={colors.error} style={{ marginBottom: spacing[4], textAlign: 'center' }}>
          {error}
        </Text>
      ) : locked ? (
        <Text size="xs" color={colors.warning} style={{ marginBottom: spacing[4] }}>
          Заблокировано на {lockTimer} сек
        </Text>
      ) : (
        <Text size="xs" color={colors.textSecondary} style={{ marginBottom: spacing[4] }}>
          Для входа в кошелёк
        </Text>
      )}

      {/* Dots */}
      <div style={dotRowStyle}>
        {[0, 1, 2, 3].map(i => (
          <div key={i} style={dotStyle(i < pin.length)} />
        ))}
      </div>

      <Spacer size={4} />

      {/* Keypad */}
      <div style={keypadStyle}>
        {digits.map(d => (
          <button
            key={d}
            style={keyStyle}
            onClick={() => handleDigit(d)}
            onTouchStart={e => { (e.currentTarget as HTMLElement).style.transform = 'scale(0.92)'; }}
            onTouchEnd={e => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
            disabled={locked}
          >
            {d}
          </button>
        ))}

        {/* Bottom row: empty / 0 / backspace */}
        {onResetPin ? (
          <button
            style={{ ...backKeyStyle, fontSize: fontSize.xs, color: colors.textSecondary }}
            onClick={onResetPin}
          >
            Сброс
          </button>
        ) : (
          <div style={emptyKeyStyle} />
        )}

        <button
          style={keyStyle}
          onClick={() => handleDigit('0')}
          onTouchStart={e => { (e.currentTarget as HTMLElement).style.transform = 'scale(0.92)'; }}
          onTouchEnd={e => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
          disabled={locked}
        >
          0
        </button>

        <button
          style={backKeyStyle}
          onClick={handleBackspace}
          disabled={locked}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 4H8l-7 8 7 8h13a2 2 0 002-2V6a2 2 0 00-2-2z" />
            <line x1="18" y1="9" x2="12" y2="15" />
            <line x1="12" y1="9" x2="18" y2="15" />
          </svg>
        </button>
      </div>
    </div>
  );
}
