import { useState, type CSSProperties } from 'react';
import {
  Button,
  Text,
  Spacer,
  colors,
  spacing,
  radii,
} from '../design-system';

// ─── Types ───────────────────────────────────────────────────────────────────

const NAV_BAR_HEIGHT = 80;

type NotifType = 'success' | 'info' | 'warning' | 'error';

interface Notification {
  id: string;
  type: NotifType;
  text: string;
  time: string;
  read: boolean;
}

// ─── Mock data ───────────────────────────────────────────────────────────────

const INITIAL_NOTIFICATIONS: Notification[] = [
  { id: '1', type: 'success', text: 'Оплата прошла успешно — 1 250 ₽', time: '2 мин назад', read: false },
  { id: '2', type: 'info', text: 'Пополнение +500 USDT зачислено', time: '1 час назад', read: false },
  { id: '3', type: 'warning', text: 'Курс USDT вырос на 2.3%', time: '3 часа назад', read: false },
  { id: '4', type: 'error', text: 'Вывод на карту отклонён', time: 'Вчера', read: true },
  { id: '5', type: 'info', text: 'Добро пожаловать в RightWallet!', time: '3 дня назад', read: true },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function FadeUp({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <div className="ds-stagger ds-animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

const TYPE_COLORS: Record<NotifType, string> = {
  success: colors.success,
  info: colors.primaryLight,
  warning: colors.warning,
  error: colors.error,
};

const TYPE_BG: Record<NotifType, string> = {
  success: colors.successBg,
  info: 'rgba(61,43,168,0.12)',
  warning: colors.warningBg,
  error: colors.errorBg,
};

// ─── Icons ───────────────────────────────────────────────────────────────────

function NotifIcon({ type }: { type: NotifType }) {
  const color = TYPE_COLORS[type];
  const bg = TYPE_BG[type];
  const size = 36;

  const iconContent = (() => {
    switch (type) {
      case 'success':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        );
      case 'info':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
        );
      case 'warning':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        );
      case 'error':
        return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
        );
    }
  })();

  return (
    <div style={{
      width: size,
      height: size,
      borderRadius: '50%',
      background: bg,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    }}>
      {iconContent}
    </div>
  );
}

function BellOffIcon() {
  return (
    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.73 21a2 2 0 01-3.46 0" />
      <path d="M18.63 13A17.89 17.89 0 0118 8" />
      <path d="M6.26 6.26A5.86 5.86 0 006 8c0 7-3 9-3 9h14" />
      <path d="M18 8a6 6 0 00-9.33-5" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

function CheckAllIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 7l-8 8-4-4" /><path d="M22 7l-8 8" />
    </svg>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// NOTIFICATIONS PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Notifications() {
  const [notifications, setNotifications] = useState<Notification[]>(INITIAL_NOTIFICATIONS);

  const unreadCount = notifications.filter((n) => !n.read).length;

  function markRead(id: string) {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light'); } catch {}
  }

  function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('success'); } catch {}
  }

  // ─── Styles ────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: spacing[4],
    paddingBottom: NAV_BAR_HEIGHT,
    minHeight: '100vh',
    background: colors.background,
  };

  const notifStyle = (read: boolean): CSSProperties => ({
    display: 'flex',
    alignItems: 'flex-start',
    gap: spacing[3],
    padding: spacing[4],
    background: read ? colors.surface : colors.surface2,
    borderRadius: radii.lg,
    marginBottom: spacing[2],
    cursor: read ? 'default' : 'pointer',
    transition: 'all 200ms ease',
    position: 'relative',
    border: `1px solid ${read ? colors.border : 'rgba(61,43,168,0.2)'}`,
    WebkitTapHighlightColor: 'transparent',
  });

  const unreadDotStyle: CSSProperties = {
    position: 'absolute',
    left: 8,
    top: '50%',
    transform: 'translateY(-50%)',
    width: 6,
    height: 6,
    borderRadius: '50%',
    background: colors.primaryLight,
  };

  // ─── Empty state ───────────────────────────────────────────────────────

  if (notifications.length === 0) {
    return (
      <div style={pageStyle}>
        <FadeUp delay={0}>
          <Text size="xl" weight="bold" style={{ display: 'block', marginTop: spacing[2], marginBottom: spacing[6] }}>
            Уведомления
          </Text>
        </FadeUp>

        <FadeUp delay={80}>
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: `${spacing[12]}px 0`,
          }}>
            <BellOffIcon />
            <Spacer size={4} />
            <Text size="md" weight="semibold" color={colors.textSecondary}>
              Нет уведомлений
            </Text>
            <Spacer size={1} />
            <Text size="sm" color={colors.textMuted}>
              Здесь появятся ваши уведомления
            </Text>
          </div>
        </FadeUp>
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────

  return (
    <div style={pageStyle}>
      {/* Header */}
      <FadeUp delay={0}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: spacing[2],
          marginBottom: spacing[4],
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: spacing[2] }}>
            <Text size="xl" weight="bold">Уведомления</Text>
            {unreadCount > 0 && (
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 22,
                height: 22,
                borderRadius: radii.full,
                background: colors.primaryLight,
                padding: '0 6px',
              }}>
                <Text size="xs" weight="bold" color={colors.white}>{unreadCount}</Text>
              </div>
            )}
          </div>

          {unreadCount > 0 && (
            <button
              onClick={markAllRead}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                background: 'none',
                border: 'none',
                color: colors.primaryLight,
                cursor: 'pointer',
                padding: `${spacing[1]}px ${spacing[2]}px`,
                borderRadius: radii.sm,
                fontSize: 13,
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              <CheckAllIcon />
              <Text size="xs" color={colors.primaryLight}>Прочитать все</Text>
            </button>
          )}
        </div>
      </FadeUp>

      {/* List */}
      {notifications.map((notif, idx) => (
        <FadeUp key={notif.id} delay={60 + idx * 40}>
          <div
            style={notifStyle(notif.read)}
            onClick={() => !notif.read && markRead(notif.id)}
          >
            {/* Unread dot */}
            {!notif.read && <div style={unreadDotStyle} />}

            {/* Icon */}
            <div style={{ marginLeft: !notif.read ? 8 : 0, transition: 'margin 200ms ease' }}>
              <NotifIcon type={notif.type} />
            </div>

            {/* Content */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <Text
                size="sm"
                weight={notif.read ? 'regular' : 'semibold'}
                style={{ display: 'block', lineHeight: 1.4, marginBottom: spacing[1] }}
              >
                {notif.text}
              </Text>
              <Text size="xs" color={colors.textMuted}>
                {notif.time}
              </Text>
            </div>
          </div>
        </FadeUp>
      ))}
    </div>
  );
}
