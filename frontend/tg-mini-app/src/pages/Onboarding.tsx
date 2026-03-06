import { useState, useEffect, useCallback, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Text,
  Spacer,
  colors,
  spacing,
  radii,
  shadows,
  gradients,
} from '../design-system';
import { easing } from '../design-system';

// ─── Types ───────────────────────────────────────────────────────────────────

type Step = 'welcome' | 'create-pin' | 'confirm-pin' | 'biometric' | 'done';

const STEP_ORDER: Step[] = ['welcome', 'create-pin', 'confirm-pin', 'biometric', 'done'];
const PROGRESS_STEPS: Step[] = ['create-pin', 'confirm-pin', 'biometric'];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function FadeUp({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <div className="ds-stagger ds-animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

// ─── Icons ───────────────────────────────────────────────────────────────────

function TelegramIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.479.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}

function FaceIdIcon({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke={colors.primaryLight} strokeWidth="2.5" strokeLinecap="round">
      {/* corners */}
      <path d="M8 20V12a4 4 0 014-4h8" />
      <path d="M44 8h8a4 4 0 014 4v8" />
      <path d="M56 44v8a4 4 0 01-4 4h-8" />
      <path d="M20 56h-8a4 4 0 01-4-4v-8" />
      {/* face */}
      <circle cx="24" cy="26" r="2" fill={colors.primaryLight} stroke="none" />
      <circle cx="40" cy="26" r="2" fill={colors.primaryLight} stroke="none" />
      <line x1="32" y1="24" x2="32" y2="34" />
      <path d="M24 42c2.5 3 5 4 8 4s5.5-1 8-4" fill="none" />
    </svg>
  );
}

function CheckAnimated({ size = 80 }: { size?: number }) {
  return (
    <div className="ds-animate-pop" style={{ display: 'inline-block' }}>
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none">
        <circle cx="40" cy="40" r="38" fill={colors.success} opacity={0.12} />
        <circle cx="40" cy="40" r="30" fill={colors.success} opacity={0.2} />
        <circle cx="40" cy="40" r="22" fill={colors.success} opacity={0.3} />
        <path
          d="M28 40l8 8 16-16"
          stroke={colors.success}
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            strokeDasharray: 48,
            strokeDashoffset: 48,
            animation: 'onb-check-draw 0.6s ease forwards 0.3s',
          }}
        />
      </svg>
    </div>
  );
}

// ─── Progress Bar ────────────────────────────────────────────────────────────

function StepProgress({ current }: { current: Step }) {
  const idx = PROGRESS_STEPS.indexOf(current);
  if (idx < 0) return null;
  const pct = ((idx + 1) / PROGRESS_STEPS.length) * 100;

  return (
    <div style={{
      height: 3,
      background: colors.surface2,
      borderRadius: radii.full,
      overflow: 'hidden',
      margin: `${spacing[4]}px 0 ${spacing[6]}px`,
    }}>
      <div style={{
        width: `${pct}%`,
        height: '100%',
        background: gradients.primary,
        borderRadius: radii.full,
        transition: `width 400ms ${easing.default}`,
      }} />
    </div>
  );
}

// ─── PIN Pad ─────────────────────────────────────────────────────────────────

interface PinPadProps {
  title: string;
  subtitle: string;
  value: string;
  error: string;
  shaking: boolean;
  onDigit: (d: string) => void;
  onDelete: () => void;
}

function PinPad({ title, subtitle, value, error, shaking, onDigit, onDelete }: PinPadProps) {
  const dotStyle = (filled: boolean, hasError: boolean): CSSProperties => ({
    width: 16,
    height: 16,
    borderRadius: '50%',
    border: `2px solid ${hasError ? colors.error : filled ? colors.primaryLight : colors.border}`,
    background: filled
      ? hasError ? colors.error : colors.primaryLight
      : 'transparent',
    transition: 'all 200ms ease',
  });

  const keyStyle: CSSProperties = {
    width: 72,
    height: 72,
    borderRadius: '50%',
    border: 'none',
    background: colors.surface,
    color: colors.text,
    fontSize: 24,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 120ms ease',
    WebkitTapHighlightColor: 'transparent',
  };

  const emptyKeyStyle: CSSProperties = {
    ...keyStyle,
    background: 'transparent',
    cursor: 'default',
  };

  const deleteKeyStyle: CSSProperties = {
    ...keyStyle,
    background: 'transparent',
    fontSize: 20,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, justifyContent: 'center' }}>
      <FadeUp delay={0}>
        <div style={{ textAlign: 'center', marginBottom: spacing[8] }}>
          <Text size="xl" weight="bold" style={{ display: 'block', marginBottom: spacing[2] }}>
            {title}
          </Text>
          <Text size="sm" color={colors.textSecondary}>
            {subtitle}
          </Text>
        </div>
      </FadeUp>

      {/* Dots */}
      <div
        style={{
          display: 'flex',
          gap: spacing[4],
          marginBottom: spacing[2],
          animation: shaking ? 'onb-shake 0.4s ease' : 'none',
        }}
      >
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={dotStyle(i < value.length, !!error)} />
        ))}
      </div>

      {/* Error text */}
      <div style={{ height: 28, display: 'flex', alignItems: 'center' }}>
        {error && (
          <Text size="xs" color={colors.error} style={{ animation: 'ds-fade-in 200ms ease' }}>
            {error}
          </Text>
        )}
      </div>

      <Spacer size={4} />

      {/* Numpad */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 72px)',
        gap: spacing[3],
        justifyContent: 'center',
      }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) => {
          if (k === '') return <div key="empty" style={emptyKeyStyle} />;
          if (k === 'del') {
            return (
              <button key="del" style={deleteKeyStyle} onClick={onDelete}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 4H8l-7 8 7 8h13a2 2 0 002-2V6a2 2 0 00-2-2z" />
                  <line x1="18" y1="9" x2="12" y2="15" />
                  <line x1="12" y1="9" x2="18" y2="15" />
                </svg>
              </button>
            );
          }
          return (
            <button key={k} style={keyStyle} onClick={() => onDigit(k)}>
              {k}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// ONBOARDING PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Onboarding() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('welcome');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [shaking, setShaking] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const userName = 'Алексей';

  // ─── Step transition ───────────────────────────────────────────────────

  const goTo = useCallback((next: Step) => {
    setTransitioning(true);
    setTimeout(() => {
      setStep(next);
      setTransitioning(false);
    }, 250);
  }, []);

  // ─── PIN logic ─────────────────────────────────────────────────────────

  function handleCreateDigit(d: string) {
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    haptic();
    if (next.length === 4) {
      setTimeout(() => goTo('confirm-pin'), 300);
    }
  }

  function handleConfirmDigit(d: string) {
    if (confirmPin.length >= 4) return;
    const next = confirmPin + d;
    setConfirmPin(next);
    haptic();
    if (next.length === 4) {
      setTimeout(() => {
        if (next === pin) {
          goTo('biometric');
        } else {
          setPinError('PIN-коды не совпадают');
          setShaking(true);
          hapticError();
          setTimeout(() => {
            setShaking(false);
            setConfirmPin('');
            setPinError('');
          }, 1200);
        }
      }, 300);
    }
  }

  function haptic() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light'); } catch {}
  }

  function hapticError() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('error'); } catch {}
  }

  function handleTelegramAuth() {
    haptic();
    goTo('create-pin');
  }

  // ─── Inject shake keyframe ─────────────────────────────────────────────

  useEffect(() => {
    const id = 'onb-keyframes';
    if (document.getElementById(id)) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `
      @keyframes onb-shake {
        0%, 100% { transform: translateX(0); }
        20% { transform: translateX(-8px); }
        40% { transform: translateX(8px); }
        60% { transform: translateX(-6px); }
        80% { transform: translateX(6px); }
      }
      @keyframes onb-check-draw {
        to { stroke-dashoffset: 0; }
      }
    `;
    document.head.appendChild(style);
  }, []);

  // ─── Styles ────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: spacing[4],
    minHeight: '100vh',
    background: colors.background,
    display: 'flex',
    flexDirection: 'column',
    opacity: transitioning ? 0 : 1,
    transform: transitioning ? 'translateY(8px)' : 'translateY(0)',
    transition: `opacity 250ms ${easing.default}, transform 250ms ${easing.default}`,
  };

  // ─── Step: Welcome ─────────────────────────────────────────────────────

  if (step === 'welcome') {
    return (
      <div style={{ ...pageStyle, justifyContent: 'center', alignItems: 'center' }}>
        {/* Logo / glow */}
        <FadeUp delay={0}>
          <div style={{
            width: 96,
            height: 96,
            borderRadius: '50%',
            background: gradients.primary,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: shadows.glowLg,
            marginBottom: spacing[6],
          }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </div>
        </FadeUp>

        <FadeUp delay={80}>
          <Text size="2xl" weight="extrabold" style={{ display: 'block', textAlign: 'center', marginBottom: spacing[2] }}>
            CryptoWallet
          </Text>
        </FadeUp>

        <FadeUp delay={160}>
          <Text size="sm" color={colors.textSecondary} style={{ display: 'block', textAlign: 'center', marginBottom: spacing[8], lineHeight: 1.5 }}>
            Безопасный кошелёк для USDT
          </Text>
        </FadeUp>

        <FadeUp delay={240}>
          <div style={{ width: '100%', maxWidth: 320 }}>
            <Button
              fullWidth
              size="lg"
              icon={<TelegramIcon />}
              onClick={handleTelegramAuth}
            >
              Войти через Telegram
            </Button>

            <Spacer size={3} />

            <Text size="xs" color={colors.textMuted} align="center" style={{ display: 'block', lineHeight: 1.5 }}>
              Быстрая регистрация за 10 секунд
            </Text>

            <Spacer size={4} />

            <Text size="xs" color={colors.textMuted} align="center" style={{ display: 'block', lineHeight: 1.6 }}>
              Нажимая кнопку, вы соглашаетесь с{' '}
              <span style={{ color: colors.primaryLight, cursor: 'pointer' }}>
                условиями использования
              </span>
            </Text>
          </div>
        </FadeUp>
      </div>
    );
  }

  // ─── Step: Create PIN ──────────────────────────────────────────────────

  if (step === 'create-pin') {
    return (
      <div style={pageStyle}>
        <StepProgress current="create-pin" />
        <PinPad
          title="Создайте PIN-код"
          subtitle="Он защитит ваш кошелёк"
          value={pin}
          error=""
          shaking={false}
          onDigit={handleCreateDigit}
          onDelete={() => setPin(pin.slice(0, -1))}
        />
      </div>
    );
  }

  // ─── Step: Confirm PIN ─────────────────────────────────────────────────

  if (step === 'confirm-pin') {
    return (
      <div style={pageStyle}>
        <StepProgress current="confirm-pin" />
        <PinPad
          title="Повторите PIN-код"
          subtitle="Введите PIN-код ещё раз"
          value={confirmPin}
          error={pinError}
          shaking={shaking}
          onDigit={handleConfirmDigit}
          onDelete={() => { setConfirmPin(confirmPin.slice(0, -1)); setPinError(''); }}
        />
      </div>
    );
  }

  // ─── Step: Biometric ───────────────────────────────────────────────────

  if (step === 'biometric') {
    return (
      <div style={{ ...pageStyle, justifyContent: 'center', alignItems: 'center' }}>
        <StepProgress current="biometric" />

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <FadeUp delay={0}>
            <div style={{ marginBottom: spacing[6] }}>
              <FaceIdIcon size={80} />
            </div>
          </FadeUp>

          <FadeUp delay={80}>
            <Text size="xl" weight="bold" style={{ display: 'block', textAlign: 'center', marginBottom: spacing[2] }}>
              Включить биометрию?
            </Text>
          </FadeUp>

          <FadeUp delay={140}>
            <Text size="sm" color={colors.textSecondary} style={{ display: 'block', textAlign: 'center', marginBottom: spacing[8], lineHeight: 1.5, maxWidth: 260 }}>
              Входите быстрее с Face ID
            </Text>
          </FadeUp>

          <FadeUp delay={200}>
            <div style={{ width: '100%', maxWidth: 320 }}>
              <Button fullWidth size="lg" onClick={() => goTo('done')}>
                Включить
              </Button>
              <Spacer size={3} />
              <Button fullWidth size="lg" variant="ghost" onClick={() => goTo('done')}>
                Пропустить
              </Button>
            </div>
          </FadeUp>
        </div>
      </div>
    );
  }

  // ─── Step: Done ────────────────────────────────────────────────────────

  return (
    <div style={{ ...pageStyle, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <FadeUp delay={0}>
          <CheckAnimated size={96} />
        </FadeUp>

        <Spacer size={6} />

        <FadeUp delay={200}>
          <Text size="2xl" weight="extrabold" style={{ display: 'block', textAlign: 'center' }}>
            Кошелёк готов!
          </Text>
        </FadeUp>

        <Spacer size={2} />

        <FadeUp delay={300}>
          <Text size="md" color={colors.textSecondary} style={{ display: 'block', textAlign: 'center' }}>
            Добро пожаловать, {userName}
          </Text>
        </FadeUp>

        <Spacer size={8} />

        <FadeUp delay={400}>
          <div style={{ width: '100%', maxWidth: 320 }}>
            <Button fullWidth size="lg" onClick={() => navigate('/')} style={{ animation: 'ds-glow-pulse 3s ease-in-out infinite' }}>
              Начать пользоваться
            </Button>
          </div>
        </FadeUp>
      </div>
    </div>
  );
}
