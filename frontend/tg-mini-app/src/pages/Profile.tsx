import { useEffect, useState } from 'react';
import { api } from '../api/client';
import Avatar from '../components/Avatar';
import Badge from '../components/Badge';
import Button from '../components/Button';

function getUserInfo() {
  try {
    const tg = (window as any).Telegram?.WebApp;
    const user = tg?.initDataUnsafe?.user;
    if (user) {
      return {
        name: [user.first_name, user.last_name].filter(Boolean).join(' ') || 'Пользователь',
        username: user.username ? `@${user.username}` : '',
      };
    }
  } catch {}
  return { name: 'Пользователь', username: '' };
}

interface KycStatus {
  level: 'none' | 'basic' | 'full';
  status: 'none' | 'pending' | 'verified' | 'rejected';
  limits?: {
    dailyLimit?: string;
    monthlyLimit?: string;
    perTransactionLimit?: string;
  };
}

interface ReferralInfo {
  code?: string;
  link?: string;
  totalEarned?: string;
  activeReferrals?: number;
  totalReferrals?: number;
  referrals?: Array<{ username: string; status: string; bonus: string; createdAt: string }>;
}

const KYC_STATUS_LABEL: Record<string, { label: string; variant: 'success' | 'warning' | 'error' | 'neutral' }> = {
  verified: { label: 'Верифицирован', variant: 'success' },
  VERIFIED: { label: 'Верифицирован', variant: 'success' },
  pending: { label: 'На проверке', variant: 'warning' },
  PENDING: { label: 'На проверке', variant: 'warning' },
  rejected: { label: 'Отклонено', variant: 'error' },
  REJECTED: { label: 'Отклонено', variant: 'error' },
  none: { label: 'Не верифицирован', variant: 'neutral' },
  NONE: { label: 'Не верифицирован', variant: 'neutral' },
};

const FALLBACK_KYC_INFO = KYC_STATUS_LABEL.none;

export default function Profile() {
  const { name, username } = getUserInfo();

  const [kyc, setKyc] = useState<KycStatus | null>(null);
  const [referral, setReferral] = useState<ReferralInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/kyc/status').then((data: any) => setKyc(data)).catch(() => null),
      api.get('/referral').then((data: any) => setReferral(data)).catch(() => null),
      api.get('/auth/me').catch(() => null),
    ]).finally(() => setLoading(false));
  }, []);

  async function copyLink() {
    const link = referral?.link || referral?.code || '';
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const el = document.createElement('textarea');
      el.value = link;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch {}
    setTimeout(() => setCopied(false), 2000);
  }

  function shareRef() {
    const link = referral?.link || '';
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink && link) {
      const text = encodeURIComponent('Присоединяйся к RightWallet — быстрые платежи в USDT!');
      tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${text}`);
    } else {
      copyLink();
    }
  }

  function handleLogout() {
    try {
      api.setToken('');
      (window as any).Telegram?.WebApp?.close?.();
    } catch {}
  }

  // Safe lookup — fallback if status is unknown or undefined
  const kycInfo = (kyc?.status && KYC_STATUS_LABEL[kyc.status]) || FALLBACK_KYC_INFO;

  const settings = [
    {
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 01-3.46 0" />
        </svg>
      ),
      label: 'Уведомления',
      sub: 'Настройка оповещений',
      onClick: undefined as (() => void) | undefined,
    },
    {
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <path d="M2 12h20" />
          <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
        </svg>
      ),
      label: 'Язык',
      sub: 'Русский',
      onClick: undefined as (() => void) | undefined,
    },
    {
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      ),
      label: 'Поддержка',
      sub: 'Написать в чат',
      onClick: () => {
        try { (window as any).Telegram?.WebApp?.openTelegramLink('https://t.me/rightwallet_support'); } catch {}
      },
    },
  ];

  return (
    <div className="page">
      {/* Hero */}
      <div className="profile-hero">
        {loading ? (
          <>
            <div className="skeleton" style={{ width: 88, height: 88, borderRadius: '50%' }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
              <div className="skeleton" style={{ width: 140, height: 22, borderRadius: 8 }} />
              <div className="skeleton" style={{ width: 100, height: 16, borderRadius: 6 }} />
            </div>
          </>
        ) : (
          <>
            <Avatar name={name} size="xl" />
            <div>
              <div className="profile-name">{name}</div>
              {username && <div className="profile-username">{username}</div>}
            </div>
          </>
        )}
      </div>

      {/* KYC Card */}
      <div className="kyc-card" style={{ marginBottom: 16 }}>
        <div className="kyc-icon" style={{
          background: kyc?.status?.toLowerCase() === 'verified' ? 'var(--success-bg)' : 'var(--surface-2)',
          color: kyc?.status?.toLowerCase() === 'verified' ? 'var(--success)' : 'var(--text-2)',
        }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2l7 3.5v5c0 5.25-3 8.5-7 10.5-4-2-7-5.25-7-10.5v-5L12 2z" />
            {kyc?.status?.toLowerCase() === 'verified' && <path d="M9 12l2 2 4-4" />}
          </svg>
        </div>
        <div className="kyc-info">
          <div className="kyc-title">Верификация KYC</div>
          <div className="kyc-sub">
            {loading
              ? 'Загрузка...'
              : `Уровень: ${kyc?.level?.toLowerCase() === 'full' ? 'Полный' : kyc?.level?.toLowerCase() === 'basic' ? 'Базовый' : 'Нет'}`}
          </div>
        </div>
        {!loading && <Badge variant={kycInfo.variant}>{kycInfo.label}</Badge>}
      </div>

      {/* Limits */}
      {kyc?.limits && (
        <div className="card card-sm" style={{ marginBottom: 16 }}>
          <div className="card-title">Лимиты</div>
          {kyc.limits.perTransactionLimit && (
            <div className="info-row">
              <span className="info-label">На транзакцию</span>
              <span className="info-value">{Number(kyc.limits.perTransactionLimit).toLocaleString('ru-RU')} ₽</span>
            </div>
          )}
          {kyc.limits.dailyLimit && (
            <div className="info-row">
              <span className="info-label">Дневной</span>
              <span className="info-value">{Number(kyc.limits.dailyLimit).toLocaleString('ru-RU')} ₽</span>
            </div>
          )}
          {kyc.limits.monthlyLimit && (
            <div className="info-row" style={{ borderBottom: 'none' }}>
              <span className="info-label">Месячный</span>
              <span className="info-value">{Number(kyc.limits.monthlyLimit).toLocaleString('ru-RU')} ₽</span>
            </div>
          )}
        </div>
      )}

      {/* Referral */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-title">Реферальная программа</div>

        {loading ? (
          <div className="skeleton-wrap" style={{ marginBottom: 12 }}>
            <div className="skeleton" style={{ height: 60, borderRadius: 10 }} />
          </div>
        ) : referral?.code ? (
          <div className="ref-code-box">
            <div className="ref-code-label">Ваш код</div>
            <div className="ref-code-value">{referral.code}</div>
          </div>
        ) : null}

        {!loading && (referral?.totalEarned !== undefined || referral?.activeReferrals !== undefined) && (
          <div className="ref-stats">
            {referral?.totalEarned !== undefined && (
              <div className="ref-stat">
                <div className="ref-stat-value" style={{ color: 'var(--success)' }}>
                  {Number(referral.totalEarned).toFixed(2)}
                </div>
                <div className="ref-stat-label">USDT заработано</div>
              </div>
            )}
            {referral?.activeReferrals !== undefined && (
              <div className="ref-stat">
                <div className="ref-stat-value">{referral.activeReferrals}</div>
                <div className="ref-stat-label">Активных</div>
              </div>
            )}
            {referral?.totalReferrals !== undefined && (
              <div className="ref-stat">
                <div className="ref-stat-value">{referral.totalReferrals}</div>
                <div className="ref-stat-label">Всего</div>
              </div>
            )}
          </div>
        )}

        {/* Share buttons */}
        <div style={{ display: 'flex', gap: 8 }}>
          <Button onClick={shareRef} style={{ flex: 1, fontSize: 13, height: 44, minHeight: 44 }}>
            Поделиться
          </Button>
          <Button
            variant="secondary"
            style={{ flex: 1, fontSize: 13, height: 44, minHeight: 44 }}
            onClick={copyLink}
          >
            {copied ? '✓ Скопировано' : 'Копировать'}
          </Button>
        </div>

        {/* Referrals list */}
        {referral?.referrals && referral.referrals.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 10, textTransform: 'uppercase' as const, letterSpacing: '0.8px' }}>
              Приглашённые
            </p>
            {referral.referrals.slice(0, 5).map((r, i) => (
              <div key={i} style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 0',
                borderBottom: i < Math.min(referral.referrals!.length, 5) - 1 ? '1px solid var(--border)' : 'none',
              }}>
                <div style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: r.status === 'active' || r.status === 'ACTIVE' ? 'var(--success)' : 'var(--warning)',
                  flexShrink: 0,
                }} />
                <div style={{ flex: 1, fontSize: 13 }}>{r.username || 'Пользователь'}</div>
                <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  {new Date(r.createdAt).toLocaleDateString('ru-RU')}
                </div>
                {r.bonus && (
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--success)' }}>
                    +{r.bonus}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Settings */}
      <div className="card card-sm" style={{ marginBottom: 16 }}>
        {settings.map((item, i) => (
          <div
            key={i}
            className="settings-item"
            onClick={item.onClick}
            style={i === settings.length - 1 ? { borderBottom: 'none' } : {}}
          >
            <div className="settings-icon" style={{ color: 'var(--text-2)' }}>
              {item.icon}
            </div>
            <div className="settings-text">
              <div className="settings-label">{item.label}</div>
              <div className="settings-sub">{item.sub}</div>
            </div>
            <div className="settings-arrow">›</div>
          </div>
        ))}
      </div>

      {/* Logout */}
      <Button variant="danger" onClick={handleLogout} style={{ marginBottom: 32 }}>
        Выйти
      </Button>
    </div>
  );
}
