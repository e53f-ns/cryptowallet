import { useState, useEffect, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import {
  Button,
  Card,
  Text,
  Spacer,
  Spinner,
  Badge,
  colors,
  spacing,
  radii,
  shadows,
  gradients,
} from '../design-system';
import { easing } from '../design-system';

// ─── Types ───────────────────────────────────────────────────────────────────

const NAV_BAR_HEIGHT = 80;

type KycStep = 'loading' | 'intro' | 'requirements' | 'sdk' | 'pending' | 'approved' | 'rejected';

interface KycStatus {
  status: string;
  level: number;
  rejectReason: string | null;
  limits: {
    perTx: number;
    daily: number;
    monthly: number;
    dailyCount: number;
    label: string;
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function FadeUp({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <div className="ds-stagger ds-animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

// ─── Icons ───────────────────────────────────────────────────────────────────

function ShieldCheckIcon({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none">
      <path
        d="M36 6L12 18v16c0 16 10.3 30.8 24 36 13.7-5.2 24-20 24-36V18L36 6z"
        fill={`url(#shieldGrad)`}
        opacity={0.15}
      />
      <path
        d="M36 10L16 20v14c0 14 9 27 20 32 11-5 20-18 20-32V20L36 10z"
        stroke={colors.primaryLight}
        strokeWidth="2"
        fill="none"
      />
      <path
        d="M28 36l6 6 10-12"
        stroke={colors.success}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="shieldGrad" x1="12" y1="6" x2="60" y2="70">
          <stop stopColor={colors.primary} />
          <stop offset="1" stopColor={colors.primaryLight} />
        </linearGradient>
      </defs>
    </svg>
  );
}

function CheckCircleIcon({ size = 72 }: { size?: number }) {
  return (
    <div className="ds-animate-pop">
      <svg width={size} height={size} viewBox="0 0 72 72" fill="none">
        <circle cx="36" cy="36" r="34" fill={colors.success} opacity={0.12} />
        <circle cx="36" cy="36" r="26" fill={colors.success} opacity={0.2} />
        <path d="M26 36l7 7 13-13" stroke={colors.success} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function ErrorCircleIcon({ size = 72 }: { size?: number }) {
  return (
    <div className="ds-animate-pop">
      <svg width={size} height={size} viewBox="0 0 72 72" fill="none">
        <circle cx="36" cy="36" r="34" fill={colors.error} opacity={0.12} />
        <circle cx="36" cy="36" r="26" fill={colors.error} opacity={0.2} />
        <path d="M28 28l16 16M44 28l-16 16" stroke={colors.error} strokeWidth="3.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

function PassportIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={colors.primaryLight} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <circle cx="12" cy="10" r="3" />
      <path d="M8 18h8" />
    </svg>
  );
}

function LightIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={colors.warning} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

// ─── Benefit item ────────────────────────────────────────────────────────────

function BenefitItem({ text, delay }: { text: string; delay: number }) {
  return (
    <FadeUp delay={delay}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: spacing[3],
        padding: `${spacing[3]}px 0`,
      }}>
        <div style={{
          width: 28,
          height: 28,
          borderRadius: '50%',
          background: colors.successBg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={colors.success} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </div>
        <Text size="sm" color={colors.text}>{text}</Text>
      </div>
    </FadeUp>
  );
}

// ─── Requirement item ────────────────────────────────────────────────────────

function RequirementItem({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: spacing[3],
      padding: `${spacing[3]}px ${spacing[4]}px`,
      background: colors.surface,
      border: `1px solid ${colors.border}`,
      borderRadius: radii.md,
      marginBottom: spacing[2],
    }}>
      <div style={{ flexShrink: 0 }}>{icon}</div>
      <Text size="sm">{text}</Text>
    </div>
  );
}

// ─── Progress bar ────────────────────────────────────────────────────────────

function StepIndicator({ current }: { current: number }) {
  return (
    <div style={{ display: 'flex', gap: spacing[2], marginBottom: spacing[6] }}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{
          flex: 1,
          height: 3,
          borderRadius: radii.full,
          background: i <= current ? colors.primaryLight : colors.surface2,
          transition: 'background 300ms ease',
        }} />
      ))}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// KYC PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Kyc() {
  const navigate = useNavigate();
  const [step, setStep] = useState<KycStep>('loading');
  const [status, setStatus] = useState<KycStatus | null>(null);
  const [error, setError] = useState('');

  const pageStyle: CSSProperties = {
    padding: spacing[4],
    paddingBottom: NAV_BAR_HEIGHT,
    minHeight: '100vh',
    background: colors.background,
  };

  const centerStyle: CSSProperties = {
    ...pageStyle,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
  };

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

  const fmt = (n: number) => n.toLocaleString('ru-RU');

  // ─── Load status ───────────────────────────────────────────────────────

  useEffect(() => {
    loadStatus();
  }, []);

  async function loadStatus() {
    try {
      const data = await api.get('/kyc/status');
      setStatus(data);
      switch (data.status) {
        case 'NONE': setStep('intro'); break;
        case 'PENDING':
        case 'ON_HOLD': setStep('pending'); break;
        case 'VERIFIED':
        case 'BASIC':
        case 'FULL': setStep('approved'); break;
        case 'REJECTED':
        case 'ERROR': setStep('rejected'); break;
        default: setStep('intro');
      }
    } catch {
      setStep('intro');
    }
  }

  async function startKyc() {
    try {
      setStep('sdk');
      const { accessToken } = await api.post('/kyc/init', {});

      // @ts-ignore
      if (window.SumsubWebSdk) {
        // @ts-ignore
        const instance = window.SumsubWebSdk.init(accessToken, () => {
          return api.post('/kyc/init', {}).then((d: any) => d.accessToken);
        })
          .withConf({ lang: 'ru', theme: 'dark' })
          .withOptions({ addViewportTag: false, adaptIframeHeight: true })
          .on('idCheck.onStepCompleted', () => {})
          .on('idCheck.onError', () => {
            setError('Ошибка верификации');
            setStep('rejected');
          })
          .build();
        instance.launch('#sumsub-websdk-container');
      }
    } catch (err: any) {
      setError(err?.message || 'Ошибка запуска верификации');
      setStep('intro');
    }
  }

  // ─── Loading ───────────────────────────────────────────────────────────

  if (step === 'loading') {
    return (
      <div style={centerStyle}>
        <Spinner size={40} />
        <Spacer size={4} />
        <Text size="sm" color={colors.textSecondary}>Загрузка...</Text>
      </div>
    );
  }

  // ─── Step 1: Intro ─────────────────────────────────────────────────────

  if (step === 'intro') {
    return (
      <div style={pageStyle}>
        <Spacer size={4} />
        <StepIndicator current={0} />

        <FadeUp delay={0}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: spacing[6] }}>
            <ShieldCheckIcon />
            <Spacer size={4} />
            <Text size="xl" weight="bold" style={{ display: 'block', textAlign: 'center' }}>
              Верификация личности
            </Text>
          </div>
        </FadeUp>

        <div style={{ marginBottom: spacing[6] }}>
          <BenefitItem text="Повышение лимитов до 100 000 ₽/день" delay={80} />
          <BenefitItem text="Защита вашего аккаунта" delay={140} />
          <BenefitItem text="Соответствие требованиям законодательства" delay={200} />
        </div>

        <FadeUp delay={260}>
          <Button fullWidth size="lg" onClick={() => setStep('requirements')}>
            Начать верификацию
          </Button>
          <Spacer size={3} />
          <Text size="xs" color={colors.textMuted} align="center" style={{ display: 'block' }}>
            Займёт около 2 минут
          </Text>
        </FadeUp>

        {error && (
          <>
            <Spacer size={3} />
            <Text size="xs" color={colors.error} align="center" style={{ display: 'block' }}>{error}</Text>
          </>
        )}
      </div>
    );
  }

  // ─── Step 2: Requirements ──────────────────────────────────────────────

  if (step === 'requirements') {
    return (
      <div style={pageStyle}>
        <Spacer size={4} />
        <StepIndicator current={1} />

        <FadeUp delay={0}>
          <Text size="xl" weight="bold" style={{ display: 'block', marginBottom: spacing[2] }}>
            Что понадобится
          </Text>
          <Text size="sm" color={colors.textSecondary} style={{ display: 'block', marginBottom: spacing[6] }}>
            Подготовьте заранее для быстрой проверки
          </Text>
        </FadeUp>

        <FadeUp delay={80}>
          <RequirementItem icon={<PassportIcon />} text="Паспорт РФ (разворот с фото)" />
        </FadeUp>
        <FadeUp delay={140}>
          <RequirementItem icon={<LightIcon />} text="Хорошее освещение" />
        </FadeUp>
        <FadeUp delay={200}>
          <RequirementItem icon={<CameraIcon />} text="Камера устройства" />
        </FadeUp>

        <Spacer size={6} />

        <FadeUp delay={260}>
          <Button fullWidth size="lg" onClick={startKyc}>
            Продолжить
          </Button>
          <Spacer size={3} />
          <Button fullWidth variant="ghost" size="md" onClick={() => setStep('intro')}>
            Назад
          </Button>
        </FadeUp>
      </div>
    );
  }

  // ─── SDK ───────────────────────────────────────────────────────────────

  if (step === 'sdk') {
    return (
      <div style={pageStyle}>
        <Spacer size={4} />
        <StepIndicator current={2} />

        <Text size="lg" weight="bold" style={{ display: 'block', marginBottom: spacing[4] }}>
          Верификация
        </Text>

        <div id="sumsub-websdk-container" style={{ minHeight: 400, width: '100%' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: spacing[8] }}>
            <Spinner size={32} />
            <Spacer size={3} />
            <Text size="sm" color={colors.textSecondary}>Sumsub SDK загружается...</Text>
            <Spacer size={1} />
            <Text size="xs" color={colors.textMuted}>(В dev-режиме SDK недоступен)</Text>
          </div>
        </div>

        <Button fullWidth variant="ghost" size="md" onClick={() => { setStep('intro'); loadStatus(); }}>
          Назад
        </Button>
      </div>
    );
  }

  // ─── Pending ───────────────────────────────────────────────────────────

  if (step === 'pending') {
    return (
      <div style={centerStyle}>
        <FadeUp delay={0}>
          <div style={{ textAlign: 'center' }}>
            <Spinner size={56} />
            <Spacer size={6} />
            <Text size="xl" weight="bold" style={{ display: 'block' }}>
              Проверка данных...
            </Text>
            <Spacer size={2} />
            <Text size="sm" color={colors.textSecondary} style={{ display: 'block', lineHeight: 1.5, maxWidth: 280 }}>
              Ваши документы на проверке. Обычно это занимает 5-15 минут.
            </Text>
            <Spacer size={4} />
            <Badge status="pending" dot>На проверке</Badge>
            <Spacer size={8} />
            <Button size="md" onClick={loadStatus}>
              Обновить статус
            </Button>
            <Spacer size={3} />
            <Button variant="ghost" size="sm" onClick={() => navigate('/')}>
              На главную
            </Button>
          </div>
        </FadeUp>
      </div>
    );
  }

  // ─── Approved ──────────────────────────────────────────────────────────

  if (step === 'approved') {
    return (
      <div style={centerStyle}>
        <FadeUp delay={0}>
          <div style={{ textAlign: 'center' }}>
            <CheckCircleIcon />
            <Spacer size={4} />
            <Text size="xl" weight="bold" style={{ display: 'block' }}>
              Верификация пройдена!
            </Text>
            <Spacer size={2} />
            <Badge status="success" dot>{status?.limits.label || 'Верифицирован'}</Badge>
          </div>
        </FadeUp>

        <Spacer size={6} />

        {status && (
          <FadeUp delay={120}>
            <Card style={{ width: '100%', maxWidth: 340 }}>
              <Text size="xs" weight="semibold" color={colors.textMuted} style={{
                display: 'block',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                marginBottom: spacing[3],
              }}>
                Новые лимиты
              </Text>
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Транзакция</Text>
                <Text size="sm" weight="semibold">до {fmt(status.limits.perTx)} ₽</Text>
              </div>
              <div style={dividerLine} />
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>В день</Text>
                <Text size="sm" weight="semibold">до {fmt(status.limits.daily)} ₽</Text>
              </div>
              <div style={dividerLine} />
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>В месяц</Text>
                <Text size="sm" weight="semibold">до {fmt(status.limits.monthly)} ₽</Text>
              </div>
              <div style={dividerLine} />
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Платежей/день</Text>
                <Text size="sm" weight="semibold">до {status.limits.dailyCount}</Text>
              </div>
            </Card>
          </FadeUp>
        )}

        <Spacer size={6} />

        <FadeUp delay={200}>
          <div style={{ width: '100%', maxWidth: 340 }}>
            <Button fullWidth size="lg" onClick={() => navigate('/')}>
              На главную
            </Button>
          </div>
        </FadeUp>
      </div>
    );
  }

  // ─── Rejected ──────────────────────────────────────────────────────────

  return (
    <div style={centerStyle}>
      <FadeUp delay={0}>
        <div style={{ textAlign: 'center' }}>
          <ErrorCircleIcon />
          <Spacer size={4} />
          <Text size="xl" weight="bold" style={{ display: 'block' }}>
            Верификация отклонена
          </Text>
          {(status?.rejectReason || error) && (
            <>
              <Spacer size={2} />
              <Text size="sm" color={colors.textSecondary} style={{ display: 'block', lineHeight: 1.5, maxWidth: 280 }}>
                {status?.rejectReason || error}
              </Text>
            </>
          )}
        </div>
      </FadeUp>

      <Spacer size={6} />

      <FadeUp delay={120}>
        <Card style={{ width: '100%', maxWidth: 340 }}>
          <Text size="xs" weight="semibold" color={colors.textMuted} style={{
            display: 'block',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            marginBottom: spacing[3],
          }}>
            Рекомендации
          </Text>
          <RequirementItem icon={<CameraIcon />} text="Убедитесь, что фото чёткое" />
          <RequirementItem icon={<LightIcon />} text="Хорошее освещение" />
          <RequirementItem icon={<PassportIcon />} text="Все данные на документе читаемы" />
        </Card>
      </FadeUp>

      <Spacer size={6} />

      <FadeUp delay={200}>
        <div style={{ width: '100%', maxWidth: 340 }}>
          <Button fullWidth size="lg" onClick={startKyc}>
            Попробовать снова
          </Button>
          <Spacer size={3} />
          <Button fullWidth variant="ghost" size="md" onClick={() => navigate('/')}>
            На главную
          </Button>
        </div>
      </FadeUp>
    </div>
  );
}
