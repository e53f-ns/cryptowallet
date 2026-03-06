import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  Text,
  Spacer,
  Badge,
  Avatar,
  Divider,
  colors,
  spacing,
  radii,
  shadows,
} from '../design-system';

// ─── Constants ───────────────────────────────────────────────────────────────

const NAV_BAR_HEIGHT = 80;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function FadeUp({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <div className="ds-stagger ds-animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

function CopyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={colors.primaryLight} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={colors.primaryLight} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={colors.primaryLight} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="20" x2="12" y2="10" /><line x1="18" y1="20" x2="18" y2="4" /><line x1="6" y1="20" x2="6" y2="16" />
    </svg>
  );
}

function HeadphonesIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={colors.primaryLight} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 18v-6a9 9 0 0118 0v6" />
      <path d="M21 19a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3zM3 19a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2H3z" />
    </svg>
  );
}

function LogOutIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.error} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

// ─── Toggle component ────────────────────────────────────────────────────────

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      style={{
        width: 44,
        height: 26,
        borderRadius: 13,
        background: value ? colors.primaryLight : colors.surface2,
        border: `1px solid ${value ? colors.primaryLight : colors.border}`,
        position: 'relative',
        cursor: 'pointer',
        transition: 'all 150ms ease',
        padding: 0,
        flexShrink: 0,
      }}
    >
      <div style={{
        width: 20,
        height: 20,
        borderRadius: '50%',
        background: colors.white,
        position: 'absolute',
        top: 2,
        left: value ? 21 : 2,
        transition: 'left 150ms ease',
        boxShadow: shadows.sm,
      }} />
    </button>
  );
}

// ─── Progress bar ────────────────────────────────────────────────────────────

function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div style={{ marginBottom: spacing[3] }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: spacing[1] }}>
        <Text size="xs" color={colors.textSecondary}>{label}</Text>
        <Text size="xs" color={colors.textMuted}>
          {value.toLocaleString('ru-RU')} / {max.toLocaleString('ru-RU')} USDT
        </Text>
      </div>
      <div style={{
        height: 6,
        background: colors.surface2,
        borderRadius: radii.full,
        overflow: 'hidden',
      }}>
        <div style={{
          width: `${pct}%`,
          height: '100%',
          background: pct > 80 ? colors.warning : colors.primaryLight,
          borderRadius: radii.full,
          transition: 'width 300ms ease',
        }} />
      </div>
    </div>
  );
}

// ─── Section header ──────────────────────────────────────────────────────────

function SectionHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: spacing[2], marginBottom: spacing[3] }}>
      {icon}
      <Text size="sm" weight="bold">{title}</Text>
    </div>
  );
}

// ─── Row ─────────────────────────────────────────────────────────────────────

function InfoRow({ left, right, style }: { left: React.ReactNode; right: React.ReactNode; style?: CSSProperties }) {
  return (
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: `${spacing[2]}px 0`,
      ...style,
    }}>
      {left}
      {right}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// PROFILE PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Profile() {
  const navigate = useNavigate();

  // Mock user data
  const userName = 'Алексей Иванов';
  const tgUsername = '@alexivanov';
  const kycVerified = false;
  const referralCode = 'REF-7K3M9X';
  const referralsCount = 3;
  const bonusEarned = 12.50;
  const dailyUsed = 150;
  const dailyLimit = 1000;
  const monthlyUsed = 2400;
  const monthlyLimit = 15000;

  const [pinEnabled, setPinEnabled] = useState(true);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [refCopied, setRefCopied] = useState(false);

  async function copyReferral() {
    try {
      await navigator.clipboard.writeText(referralCode);
    } catch {
      const el = document.createElement('textarea');
      el.value = referralCode;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setRefCopied(true);
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch {}
    setTimeout(() => setRefCopied(false), 2000);
  }

  function handleSupport() {
    try {
      (window as any).Telegram?.WebApp?.openTelegramLink?.('https://t.me/support_bot');
    } catch {
      window.open('https://t.me/support_bot', '_blank');
    }
  }

  function handleLogout() {
    try {
      (window as any).Telegram?.WebApp?.close?.();
    } catch {
      navigate('/');
    }
  }

  // ─── Styles ────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: spacing[4],
    paddingBottom: NAV_BAR_HEIGHT,
    minHeight: '100vh',
    background: colors.background,
  };

  const dividerLine: CSSProperties = {
    height: 1,
    background: `linear-gradient(90deg, transparent, ${colors.border}, transparent)`,
    margin: `${spacing[1]}px 0`,
  };

  // ─── Render ────────────────────────────────────────────────────────────

  return (
    <div style={pageStyle}>
      {/* Avatar + name */}
      <FadeUp delay={0}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: `${spacing[6]}px 0 ${spacing[4]}px` }}>
          <Avatar name={userName} size={72} />
          <Spacer size={3} />
          <Text size="lg" weight="bold" style={{ display: 'block' }}>{userName}</Text>
          <Spacer size={1} />
          <Text size="sm" color={colors.textSecondary}>{tgUsername}</Text>
          <Spacer size={3} />
          <div style={{ display: 'flex', alignItems: 'center', gap: spacing[2] }}>
            {kycVerified ? (
              <Badge status="success" dot>Верифицирован</Badge>
            ) : (
              <Badge status="warning" dot>Не верифицирован</Badge>
            )}
          </div>
          {!kycVerified && (
            <>
              <Spacer size={3} />
              <Button size="sm" onClick={() => navigate('/kyc')}>
                Пройти верификацию
              </Button>
            </>
          )}
        </div>
      </FadeUp>

      <Spacer size={2} />

      {/* Security */}
      <FadeUp delay={60}>
        <Card style={{ marginBottom: spacing[4] }}>
          <SectionHeader icon={<ShieldIcon />} title="Безопасность" />
          <InfoRow
            left={<Text size="sm" color={colors.textSecondary}>PIN-код</Text>}
            right={<Toggle value={pinEnabled} onChange={setPinEnabled} />}
          />
          <div style={dividerLine} />
          <InfoRow
            left={<Text size="sm" color={colors.textSecondary}>Биометрия</Text>}
            right={<Toggle value={biometricEnabled} onChange={setBiometricEnabled} />}
          />
        </Card>
      </FadeUp>

      {/* Referral */}
      <FadeUp delay={120}>
        <Card style={{ marginBottom: spacing[4] }}>
          <SectionHeader icon={<UsersIcon />} title="Реферальная программа" />

          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: spacing[2],
            padding: `${spacing[2]}px ${spacing[3]}px`,
            background: colors.surface2,
            borderRadius: radii.md,
            marginBottom: spacing[3],
          }}>
            <Text size="sm" weight="semibold" mono style={{ flex: 1 }}>{referralCode}</Text>
            <button
              onClick={copyReferral}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: refCopied ? colors.success : colors.textSecondary,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: `${spacing[1]}px ${spacing[2]}px`,
                borderRadius: radii.sm,
                transition: 'all 150ms ease',
              }}
            >
              {refCopied ? (
                <Text size="xs" color={colors.success}>Скопировано</Text>
              ) : (
                <>
                  <CopyIcon />
                  <Text size="xs" color={colors.textSecondary}>Копировать</Text>
                </>
              )}
            </button>
          </div>

          <InfoRow
            left={<Text size="sm" color={colors.textSecondary}>Рефералов</Text>}
            right={<Text size="sm" weight="semibold">{referralsCount}</Text>}
          />
          <div style={dividerLine} />
          <InfoRow
            left={<Text size="sm" color={colors.textSecondary}>Заработано бонусов</Text>}
            right={<Text size="sm" weight="semibold" color={colors.success}>{bonusEarned} USDT</Text>}
          />
        </Card>
      </FadeUp>

      {/* Limits */}
      <FadeUp delay={180}>
        <Card style={{ marginBottom: spacing[4] }}>
          <SectionHeader icon={<ChartIcon />} title="Лимиты" />
          <ProgressBar value={dailyUsed} max={dailyLimit} label="Дневной лимит" />
          <ProgressBar value={monthlyUsed} max={monthlyLimit} label="Месячный лимит" />
        </Card>
      </FadeUp>

      {/* Support */}
      <FadeUp delay={240}>
        <Card style={{ marginBottom: spacing[4] }}>
          <SectionHeader icon={<HeadphonesIcon />} title="Поддержка" />
          <Button fullWidth variant="secondary" size="md" onClick={handleSupport}>
            Написать в поддержку
          </Button>
        </Card>
      </FadeUp>

      {/* Logout */}
      <FadeUp delay={300}>
        <Spacer size={2} />
        <Button
          fullWidth
          variant="ghost"
          size="lg"
          icon={<LogOutIcon />}
          onClick={handleLogout}
          style={{ color: colors.error }}
        >
          Выйти из аккаунта
        </Button>
      </FadeUp>
    </div>
  );
}
