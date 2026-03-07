import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { v4 as uuid } from 'uuid';
import {
  Button,
  Card,
  Input,
  Text,
  Spacer,
  Spinner,
  Badge,
  Divider,
  colors,
  spacing,
  radii,
  shadows,
  gradients,
} from '../design-system';

// ─── Constants ───────────────────────────────────────────────────────────────

const NAV_BAR_HEIGHT = 80;
const RATE = 92.5;

type Step = 'method' | 'form' | 'confirm' | 'processing' | 'success' | 'error';

interface Method {
  id: string;
  label: string;
  icon: string;
  time: string;
  limit: string;
  inputLabel: string;
  inputPlaceholder: string;
  inputType: string;
}

const methods: Method[] = [
  {
    id: 'CARD',
    label: 'На карту',
    icon: '💳',
    time: '2-3 минуты',
    limit: 'до 500 000 ₽/день',
    inputLabel: 'Номер карты',
    inputPlaceholder: '0000 0000 0000 0000',
    inputType: 'text',
  },
  {
    id: 'SBP',
    label: 'По СБП',
    icon: '📱',
    time: 'Моментально',
    limit: 'до 100 000 ₽/день',
    inputLabel: 'Номер телефона',
    inputPlaceholder: '+7 999 123-45-67',
    inputType: 'tel',
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function FadeUp({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <div className="ds-stagger ds-animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

function ArrowLeftIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 12H5" /><path d="M12 19l-7-7 7-7" />
    </svg>
  );
}

function CheckCircleIcon({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="11" fill={colors.success} opacity={0.15} />
      <circle cx="12" cy="12" r="9" fill={colors.success} opacity={0.25} />
      <path d="M8 12l3 3 5-5" stroke={colors.success} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ErrorCircleIcon({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="11" fill={colors.error} opacity={0.15} />
      <circle cx="12" cy="12" r="9" fill={colors.error} opacity={0.25} />
      <path d="M15 9l-6 6M9 9l6 6" stroke={colors.error} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// WITHDRAW PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Withdraw() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('method');
  const [selectedMethod, setSelectedMethod] = useState<Method>(methods[0]);
  const [details, setDetails] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [detailsError, setDetailsError] = useState('');
  const [amountError, setAmountError] = useState('');
  const idempotencyKey = useRef(uuid());

  const amountNum = parseFloat(amount) || 0;
  const fiatAmount = (amountNum * RATE).toFixed(2);
  const fee = (amountNum * 0.015).toFixed(2); // 1.5%
  const netUsdt = (amountNum - parseFloat(fee)).toFixed(2);
  const netFiat = (parseFloat(netUsdt) * RATE).toFixed(2);

  // ─── Styles ────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: spacing[4],
    paddingBottom: NAV_BAR_HEIGHT,
    minHeight: '100vh',
    background: colors.background,
  };

  const methodCardStyle = (active: boolean): CSSProperties => ({
    flex: 1,
    padding: spacing[4],
    background: active
      ? 'linear-gradient(135deg, rgba(39,24,126,0.15), rgba(61,43,168,0.08))'
      : colors.surface,
    border: `1.5px solid ${active ? colors.primaryLight : colors.border}`,
    borderRadius: radii.lg,
    cursor: 'pointer',
    transition: 'all 150ms ease',
    boxShadow: active ? shadows.glow : 'none',
    WebkitTapHighlightColor: 'transparent',
    textAlign: 'left' as const,
  });

  const infoRowStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: `${spacing[2]}px 0`,
  };

  const dividerLine: CSSProperties = {
    height: 1,
    background: `linear-gradient(90deg, transparent, ${colors.border}, transparent)`,
    margin: `${spacing[1]}px 0`,
  };

  // ─── Validation ────────────────────────────────────────────────────────

  function validateForm(): boolean {
    let valid = true;
    setDetailsError('');
    setAmountError('');

    if (!details.trim()) {
      setDetailsError('Заполните это поле');
      valid = false;
    } else if (selectedMethod.id === 'CARD' && details.replace(/\s/g, '').length < 16) {
      setDetailsError('Введите корректный номер карты');
      valid = false;
    } else if (selectedMethod.id === 'SBP' && details.replace(/\D/g, '').length < 10) {
      setDetailsError('Введите корректный номер телефона');
      valid = false;
    }

    if (!amountNum || amountNum < 1) {
      setAmountError('Минимум 1 USDT');
      valid = false;
    }

    return valid;
  }

  function handleContinue() {
    if (!validateForm()) return;
    setStep('confirm');
  }

  async function handleConfirm() {
    setStep('processing');
    try {
      await api.post('/withdrawal/confirm', {
        method: selectedMethod.id,
        details,
        amount: amountNum,
        network: 'TRON_USDT',
      }, { headers: { 'Idempotency-Key': idempotencyKey.current } });
      setStep('success');
    } catch (err: any) {
      setError(err?.message || 'Не удалось выполнить вывод');
      setStep('error');
    }
  }

  function handleReset() {
    setStep('method');
    setDetails('');
    setAmount('');
    setError('');
    idempotencyKey.current = uuid();
  }

  // ─── Step: Method ──────────────────────────────────────────────────────

  if (step === 'method') {
    return (
      <div style={pageStyle}>
        <FadeUp delay={0}>
          <Text size="xl" weight="bold" style={{ display: 'block', marginTop: spacing[2], marginBottom: spacing[6] }}>
            Вывести средства
          </Text>
        </FadeUp>

        <FadeUp delay={60}>
          <Text size="xs" weight="semibold" color={colors.textMuted} style={{
            display: 'block',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            marginBottom: spacing[3],
          }}>
            Выберите способ
          </Text>
          <div style={{ display: 'flex', gap: spacing[3], marginBottom: spacing[4] }}>
            {methods.map((m) => {
              const active = selectedMethod.id === m.id;
              return (
                <button
                  key={m.id}
                  style={methodCardStyle(active)}
                  onClick={() => setSelectedMethod(m)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: spacing[2], marginBottom: spacing[2] }}>
                    <span style={{ fontSize: 22 }}>{m.icon}</span>
                    <Text size="md" weight="bold">{m.label}</Text>
                  </div>
                  <Text size="xs" color={colors.textSecondary} style={{ display: 'block', marginBottom: spacing[1] }}>
                    {m.time}
                  </Text>
                  <div style={{
                    display: 'inline-flex',
                    padding: '2px 8px',
                    background: colors.surface2,
                    borderRadius: radii.full,
                  }}>
                    <Text size="xs" color={colors.textMuted}>{m.limit}</Text>
                  </div>
                </button>
              );
            })}
          </div>
        </FadeUp>

        <FadeUp delay={120}>
          <Button fullWidth size="lg" onClick={() => setStep('form')}>
            Далее
          </Button>
        </FadeUp>
      </div>
    );
  }

  // ─── Step: Form ────────────────────────────────────────────────────────

  if (step === 'form') {
    return (
      <div style={pageStyle}>
        <FadeUp delay={0}>
          <div style={{ display: 'flex', alignItems: 'center', gap: spacing[3], marginTop: spacing[2], marginBottom: spacing[6] }}>
            <button
              style={{ background: 'none', border: 'none', color: colors.textSecondary, cursor: 'pointer', padding: 0, display: 'flex' }}
              onClick={() => setStep('method')}
            >
              <ArrowLeftIcon />
            </button>
            <Text size="xl" weight="bold">
              {selectedMethod.label}
            </Text>
            <Badge status="info" style={{ marginLeft: 'auto' }}>{selectedMethod.time}</Badge>
          </div>
        </FadeUp>

        <FadeUp delay={60}>
          <Input
            label={selectedMethod.inputLabel}
            value={details}
            onChange={setDetails}
            placeholder={selectedMethod.inputPlaceholder}
            type={selectedMethod.inputType}
            error={detailsError}
          />
        </FadeUp>

        <FadeUp delay={120}>
          <Input
            label="Сумма (USDT)"
            value={amount}
            onChange={(v) => { setAmount(v); setAmountError(''); }}
            placeholder="0.00"
            type="number"
            error={amountError}
          />
          {amountNum > 0 && (
            <div style={{
              marginTop: -spacing[3],
              marginBottom: spacing[4],
              padding: `${spacing[2]}px ${spacing[3]}px`,
              background: colors.surface,
              borderRadius: radii.md,
              border: `1px solid ${colors.border}`,
            }}>
              <Text size="sm" color={colors.textSecondary}>
                ≈ {parseFloat(fiatAmount).toLocaleString('ru-RU')} ₽ по курсу {RATE} ₽
              </Text>
            </div>
          )}
        </FadeUp>

        {amountNum > 0 && (
          <FadeUp delay={180}>
            <div style={{
              background: colors.surface,
              border: `1px solid ${colors.border}`,
              borderRadius: radii.lg,
              padding: spacing[4],
              marginBottom: spacing[4],
            }}>
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Комиссия (1.5%)</Text>
                <Text size="sm" weight="semibold">{fee} USDT</Text>
              </div>
              <div style={dividerLine} />
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>К получению</Text>
                <Text size="sm" weight="bold" color={colors.success}>
                  ≈ {parseFloat(netFiat).toLocaleString('ru-RU')} ₽
                </Text>
              </div>
            </div>
          </FadeUp>
        )}

        <FadeUp delay={240}>
          <Button fullWidth size="lg" onClick={handleContinue}>
            Продолжить
          </Button>
        </FadeUp>
      </div>
    );
  }

  // ─── Step: Confirm ─────────────────────────────────────────────────────

  if (step === 'confirm') {
    return (
      <div style={pageStyle}>
        <FadeUp delay={0}>
          <div style={{ display: 'flex', alignItems: 'center', gap: spacing[3], marginTop: spacing[2], marginBottom: spacing[6] }}>
            <button
              style={{ background: 'none', border: 'none', color: colors.textSecondary, cursor: 'pointer', padding: 0, display: 'flex' }}
              onClick={() => setStep('form')}
            >
              <ArrowLeftIcon />
            </button>
            <Text size="xl" weight="bold">Подтверждение</Text>
          </div>
        </FadeUp>

        <FadeUp delay={60}>
          <Card style={{ marginBottom: spacing[4] }}>
            <div style={infoRowStyle}>
              <Text size="sm" color={colors.textSecondary}>Способ</Text>
              <Text size="sm" weight="semibold">{selectedMethod.icon} {selectedMethod.label}</Text>
            </div>
            <div style={dividerLine} />
            <div style={infoRowStyle}>
              <Text size="sm" color={colors.textSecondary}>Получатель</Text>
              <Text size="sm" weight="semibold" mono>{details}</Text>
            </div>
            <div style={dividerLine} />
            <div style={infoRowStyle}>
              <Text size="sm" color={colors.textSecondary}>Сумма</Text>
              <Text size="sm" weight="semibold">{amountNum} USDT</Text>
            </div>
            <div style={dividerLine} />
            <div style={infoRowStyle}>
              <Text size="sm" color={colors.textSecondary}>Комиссия (1.5%)</Text>
              <Text size="sm" weight="semibold">{fee} USDT</Text>
            </div>
            <div style={dividerLine} />
            <div style={infoRowStyle}>
              <Text size="sm" color={colors.textSecondary}>Итого списание</Text>
              <Text size="sm" weight="bold">{amountNum} USDT</Text>
            </div>
            <div style={dividerLine} />
            <div style={infoRowStyle}>
              <Text size="sm" color={colors.textSecondary}>К получению</Text>
              <Text size="md" weight="bold" color={colors.success}>
                ≈ {parseFloat(netFiat).toLocaleString('ru-RU')} ₽
              </Text>
            </div>
            <div style={dividerLine} />
            <div style={infoRowStyle}>
              <Text size="sm" color={colors.textSecondary}>Время</Text>
              <Text size="sm" weight="semibold">{selectedMethod.time}</Text>
            </div>
          </Card>
        </FadeUp>

        <FadeUp delay={120}>
          <Button fullWidth size="lg" onClick={handleConfirm}>
            Подтвердить вывод
          </Button>
          <Spacer size={3} />
          <Button fullWidth size="md" variant="ghost" onClick={() => setStep('form')}>
            Назад
          </Button>
        </FadeUp>
      </div>
    );
  }

  // ─── Step: Processing ──────────────────────────────────────────────────

  if (step === 'processing') {
    return (
      <div style={{ ...pageStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <Spinner size={56} />
        <Spacer size={6} />
        <Text size="lg" weight="bold" style={{ display: 'block', textAlign: 'center' }}>
          Обрабатываем вывод...
        </Text>
        <Spacer size={2} />
        <Text size="sm" color={colors.textSecondary} style={{ display: 'block', textAlign: 'center' }}>
          {selectedMethod.time}
        </Text>
      </div>
    );
  }

  // ─── Step: Success ─────────────────────────────────────────────────────

  if (step === 'success') {
    return (
      <div style={{ ...pageStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <FadeUp delay={0}>
          <div style={{ textAlign: 'center' }}>
            <CheckCircleIcon />
            <Spacer size={4} />
            <Text size="xl" weight="bold" style={{ display: 'block' }}>Вывод отправлен!</Text>
            <Spacer size={2} />
            <Text size="2xl" weight="extrabold" color={colors.success} style={{ display: 'block' }}>
              ≈ {parseFloat(netFiat).toLocaleString('ru-RU')} ₽
            </Text>
            <Spacer size={2} />
            <Text size="sm" color={colors.textSecondary} mono style={{ display: 'block' }}>
              {details}
            </Text>
            <Spacer size={8} />
            <Button fullWidth size="lg" onClick={() => navigate('/')}>
              На главную
            </Button>
          </div>
        </FadeUp>
      </div>
    );
  }

  // ─── Step: Error ───────────────────────────────────────────────────────

  return (
    <div style={{ ...pageStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <FadeUp delay={0}>
        <div style={{ textAlign: 'center' }}>
          <ErrorCircleIcon />
          <Spacer size={4} />
          <Text size="xl" weight="bold" style={{ display: 'block' }}>Ошибка</Text>
          <Spacer size={2} />
          <Text size="sm" color={colors.textSecondary} style={{ display: 'block', maxWidth: 280, lineHeight: 1.5 }}>
            {error || 'Не удалось выполнить вывод. Попробуйте ещё раз.'}
          </Text>
          <Spacer size={8} />
          <Button fullWidth size="lg" onClick={handleReset}>
            Попробовать снова
          </Button>
          <Spacer size={3} />
          <Button fullWidth size="md" variant="ghost" onClick={() => navigate('/')}>
            На главную
          </Button>
        </div>
      </FadeUp>
    </div>
  );
}
