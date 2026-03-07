import { useState, useEffect, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';
import { api } from '../api/client';
import {
  Button,
  Card,
  Text,
  Spacer,
  Badge,
  Avatar,
  Skeleton,
  colors,
  spacing,
  radii,
  shadows,
} from '../design-system';

// ─── Constants ───────────────────────────────────────────────────────────────

const NAV_BAR_HEIGHT = 80;

// ─── Types ───────────────────────────────────────────────────────────────────

interface ProfileData {
  id: string;
  telegramId: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  kycStatus: string;
  kycLevel: number;
  hasPin: boolean;
  referralCode: string;
  referralsCount: number;
  createdAt: string;
  limits: {
    dailyUsed: number;
    dailyLimit: number;
    monthlyUsed: number;
    monthlyLimit: number;
  } | null;
}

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
  const { user: authUser, logout } = useAuthStore();

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [pinEnabled, setPinEnabled] = useState(true);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [refCopied, setRefCopied] = useState(false);
  const [referralInfo, setReferralInfo] = useState<{
    stats: { total: number; totalBonus: string };
    shareLink: string;
    shareText: string;
  } | null>(null);

  useEffect(() => {
    loadProfile();
    loadReferralInfo();
  }, []);

  async function loadReferralInfo() {
    try {
      const data = await api.get('/referral');
      setReferralInfo(data);
    } catch {}
  }

  function handleInviteFriend() {
    const link = referralInfo?.shareLink || '';
    const text = referralInfo?.shareText || `Присоединяйся к CryptoWallet: ${link}`;
    try {
      (window as any).Telegram?.WebApp?.openTelegramLink?.(
        `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`
      );
    } catch {
      navigator.share?.({ text, url: link }).catch(() => {
        navigator.clipboard.writeText(link);
      });
    }
  }

  async function loadProfile() {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const data = await api.get('/user/profile');
      setProfile(data);
      setPinEnabled(data.hasPin);
    } catch (err: any) {
      setProfileError(err.message);
    } finally {
      setProfileLoading(false);
    }
  }

  // Derived data — prefer API profile → auth store → Telegram initDataUnsafe
  const tgUser = (window as any).Telegram?.WebApp?.initDataUnsafe?.user;
  const userName = profile
    ? [profile.firstName, profile.lastName].filter(Boolean).join(' ')
      || [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ')
      || 'User'
    : authUser
      ? [authUser.firstName, authUser.lastName].filter(Boolean).join(' ')
        || [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ')
        || 'User'
      : [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(' ')
        || 'User';
  const tgUsername = profile?.username
    ? `@${profile.username}`
    : authUser?.username
      ? `@${authUser.username}`
      : tgUser?.username
        ? `@${tgUser.username}`
        : '';
  const kycVerified = (profile?.kycStatus || authUser?.kycStatus) === 'VERIFIED'
    || (profile?.kycStatus || authUser?.kycStatus) === 'FULL';
  const kycStatus = profile?.kycStatus || authUser?.kycStatus || 'NONE';
  const referralCode = profile?.referralCode || authUser?.referralCode || '';
  const referralsCount = profile?.referralsCount ?? 0;
  const limits = profile?.limits;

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
    logout();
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
          {profileLoading ? (
            <>
              <Skeleton width={72} height={72} radius={36} />
              <Spacer size={3} />
              <Skeleton width={140} height={22} />
              <Spacer size={1} />
              <Skeleton width={100} height={16} />
            </>
          ) : (
            <>
              <Avatar src={tgUser?.photo_url} name={userName} size={72} />
              <Spacer size={3} />
              <Text size="lg" weight="bold" style={{ display: 'block' }}>{userName}</Text>
              <Spacer size={1} />
              {tgUsername && <Text size="sm" color={colors.textSecondary}>{tgUsername}</Text>}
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
            </>
          )}
        </div>
      </FadeUp>

      {profileError && (
        <div style={{
          padding: `${spacing[3]}px ${spacing[4]}px`,
          background: 'rgba(239,68,68,0.1)',
          border: '1px solid rgba(239,68,68,0.3)',
          borderRadius: radii.lg,
          marginBottom: spacing[4],
          textAlign: 'center',
        }}>
          <Text size="xs" color={colors.error}>{profileError}</Text>
          <Spacer size={2} />
          <Button size="sm" variant="secondary" onClick={loadProfile}>Повторить</Button>
        </div>
      )}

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

          {referralCode && (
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
          )}

          <InfoRow
            left={<Text size="sm" color={colors.textSecondary}>Рефералов</Text>}
            right={<Text size="sm" weight="semibold">{referralInfo?.stats?.total ?? referralsCount}</Text>}
          />
          <InfoRow
            left={<Text size="sm" color={colors.textSecondary}>Заработано</Text>}
            right={<Text size="sm" weight="semibold" color={colors.success}>{referralInfo?.stats?.totalBonus ?? '0.00'} USDT</Text>}
          />
          <Spacer size={3} />
          <Button
            fullWidth
            size="md"
            onClick={handleInviteFriend}
            icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>}
          >
            Пригласить друга
          </Button>
        </Card>
      </FadeUp>

      {/* Limits */}
      <FadeUp delay={180}>
        <Card style={{ marginBottom: spacing[4] }}>
          <SectionHeader icon={<ChartIcon />} title="Лимиты" />
          {profileLoading ? (
            <>
              <Skeleton height={30} />
              <Spacer size={3} />
              <Skeleton height={30} />
            </>
          ) : limits ? (
            <>
              <ProgressBar value={limits.dailyUsed} max={limits.dailyLimit} label="Дневной лимит" />
              <ProgressBar value={limits.monthlyUsed} max={limits.monthlyLimit} label="Месячный лимит" />
            </>
          ) : (
            <Text size="sm" color={colors.textMuted}>Нет данных о лимитах</Text>
          )}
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
