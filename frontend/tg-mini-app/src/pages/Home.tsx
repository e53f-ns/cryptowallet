import { useEffect, useState, useRef, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';
import { useAuthStore } from '../stores/auth';
import NewsFeed from '../components/NewsFeed';
import {
  Text,
  Spacer,
  Skeleton,
  Avatar,
  TransactionItem,
  colors,
  fontSize,
  fontWeight,
  fontFamily,
  spacing,
  radii,
  gradients,
  shadows,
} from '../design-system';

// ─── Animated counter ────────────────────────────────────────────────────────

function useAnimatedNumber(target: number, duration = 800) {
  const [value, setValue] = useState(0);
  const prev = useRef(0);

  useEffect(() => {
    const start = prev.current;
    const diff = target - start;
    if (diff === 0) return;

    const startTime = performance.now();
    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(start + diff * eased);
      if (progress < 1) requestAnimationFrame(step);
      else prev.current = target;
    };
    requestAnimationFrame(step);
  }, [target, duration]);

  return value;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function mapTxType(t: string): 'deposit' | 'payment' | 'withdrawal' | 'swap' {
  if (t === 'DEPOSIT') return 'deposit';
  if (t === 'WITHDRAWAL') return 'withdrawal';
  if (t === 'SWAP') return 'swap';
  return 'payment';
}

function mapTxStatus(s: string): 'completed' | 'pending' | 'failed' | 'processing' {
  const map: Record<string, 'completed' | 'pending' | 'failed' | 'processing'> = {
    COMPLETED: 'completed',
    PENDING: 'pending',
    FAILED: 'failed',
    PROCESSING: 'processing',
    RATE_LOCKED: 'processing',
    DEBIT_RESERVED: 'processing',
    CANCELLED: 'failed',
    EXPIRED: 'failed',
  };
  return map[s] || 'pending';
}

const statusLabels: Record<string, string> = {
  COMPLETED: 'Готово',
  PENDING: 'В обработке',
  FAILED: 'Ошибка',
  PROCESSING: 'Обработка',
  RATE_LOCKED: 'Курс зафиксирован',
  DEBIT_RESERVED: 'Зарезервировано',
  CANCELLED: 'Отменён',
  EXPIRED: 'Истёк',
};

function txTitle(tx: any): string {
  if (tx.type === 'DEPOSIT') return 'Пополнение';
  if (tx.type === 'PAYMENT_QR') return tx.recipient || 'Оплата QR';
  if (tx.type === 'WITHDRAWAL') return 'Вывод';
  return tx.type;
}

// ─── Stagger animation wrapper ───────────────────────────────────────────────

function FadeUp({ delay, children, style }: { delay: number; children: React.ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="ds-stagger ds-animate-fade-up"
      style={{ animationDelay: `${delay}ms`, ...style }}
    >
      {children}
    </div>
  );
}

// ─── SVG Icons ───────────────────────────────────────────────────────────────

function BellIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 01-3.46 0" />
    </svg>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

function DepositIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v14" /><path d="M5 10l7 7 7-7" />
    </svg>
  );
}

function QRIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="3" height="3" />
      <path d="M21 14h-3v3" /><path d="M21 21h-3v-3" />
    </svg>
  );
}

function WithdrawIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21V7" /><path d="M5 14l7-7 7 7" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="16" y2="18" />
    </svg>
  );
}

function RetryIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 11-2.12-9.36L23 10" />
    </svg>
  );
}

// ─── Error banner ────────────────────────────────────────────────────────────

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: `${spacing[3]}px ${spacing[4]}px`,
      background: 'rgba(239,68,68,0.1)',
      border: '1px solid rgba(239,68,68,0.3)',
      borderRadius: radii.lg,
      marginBottom: spacing[4],
    }}>
      <Text size="xs" color={colors.error} style={{ flex: 1 }}>
        {message}
      </Text>
      <button
        onClick={onRetry}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          background: 'none',
          border: 'none',
          color: colors.error,
          cursor: 'pointer',
          padding: `${spacing[1]}px ${spacing[2]}px`,
          fontSize: fontSize.xs,
          fontWeight: fontWeight.semibold,
          fontFamily,
        }}
      >
        <RetryIcon /> Повторить
      </button>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// HOME PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Home() {
  const {
    wallets, totalFiat, transactions, rate,
    balanceLoading, txLoading, rateLoading,
    balanceError, txError, rateError,
    fetchBalance, fetchTransactions, fetchRate,
  } = useWalletStore();
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [greeting, setGreeting] = useState('');

  // Resolve display name + avatar: store → Telegram initDataUnsafe → fallback
  const tgUser = (window as any).Telegram?.WebApp?.initDataUnsafe?.user;
  const displayName = user?.firstName || tgUser?.first_name || null;
  const avatarUrl = tgUser?.photo_url || undefined;

  // Computed balance values
  const usdtWallet = wallets.find((w) => w.network === 'TRON_USDT');
  const usdtBalance = usdtWallet ? Number(usdtWallet.balance) : 0;
  const rubEquivalent = totalFiat ? Number(totalFiat) : 0;
  const animatedUsdt = useAnimatedNumber(usdtBalance);
  const animatedRub = useAnimatedNumber(rubEquivalent);

  // Rate
  const rateValue = rate?.rawRate ?? 0;
  const hasRate = rate !== null;

  // Transactions (limit 3)
  const displayTx = transactions.slice(0, 3);

  // Initial fetch + 30s auto-refresh
  useEffect(() => {
    fetchBalance();
    fetchTransactions(3);
    fetchRate();

    const interval = setInterval(() => {
      fetchBalance();
      fetchTransactions(3);
      fetchRate();
    }, 30_000);

    const h = new Date().getHours();
    if (h < 6) setGreeting('Не спится?');
    else if (h < 12) setGreeting('Доброе утро');
    else if (h < 18) setGreeting('Добрый день');
    else setGreeting('Добрый вечер');

    return () => clearInterval(interval);
  }, []);

  // Retry all
  const retryAll = () => {
    fetchBalance();
    fetchTransactions(3);
    fetchRate();
  };

  // ─── Styles ──────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: `${spacing[4]}px ${spacing[4]}px ${spacing[12]}px`,
    minHeight: '100vh',
    background: colors.background,
  };

  const headerStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing[2],
    marginBottom: spacing[6],
  };

  const greetingBlockStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: spacing[3],
  };

  const bellBtnStyle: CSSProperties = {
    width: 40,
    height: 40,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '50%',
    background: colors.surface2,
    border: `1px solid ${colors.border}`,
    cursor: 'pointer',
    position: 'relative',
  };

  const balanceLabelStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[2],
  };

  const eyeBtnStyle: CSSProperties = {
    background: 'rgba(255,255,255,0.06)',
    border: 'none',
    borderRadius: radii.full,
    width: 32,
    height: 32,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
  };

  const actionsRowStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: spacing[2],
  };

  const actionBtnStyle = (isCta = false): CSSProperties => ({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: spacing[2],
    padding: `${spacing[3]}px ${spacing[1]}px`,
    background: isCta ? gradients.primary : colors.surface2,
    border: `1px solid ${isCta ? 'rgba(61,43,168,0.5)' : colors.border}`,
    borderRadius: radii.lg,
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
    boxShadow: isCta ? shadows.button : 'none',
    transition: 'transform 150ms ease',
  });

  const actionIconWrapStyle = (isCta: boolean): CSSProperties => ({
    width: 44,
    height: 44,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    background: isCta ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.06)',
    color: colors.white,
  });

  const sectionHeaderStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing[3],
  };

  const allBtnStyle: CSSProperties = {
    background: 'none',
    border: 'none',
    color: colors.primaryLight,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    fontFamily,
    cursor: 'pointer',
    padding: 0,
  };

  // ─── Render ──────────────────────────────────────────────────────────────

  const actions = [
    { icon: <DepositIcon />, label: 'Пополнить', path: '/deposit/TRON_USDT', cta: false },
    { icon: <QRIcon />, label: 'Оплатить', path: '/pay', cta: true },
    { icon: <WithdrawIcon />, label: 'Вывести', path: '/withdraw', cta: false },
    { icon: <HistoryIcon />, label: 'История', path: '/history', cta: false },
  ];

  const hasError = balanceError || txError || rateError;
  const isFirstLoad = balanceLoading && wallets.length === 0;

  return (
    <div style={pageStyle}>
      {/* ── Header: avatar + greeting + bell ── */}
      <FadeUp delay={0}>
        <div style={headerStyle}>
          <div style={greetingBlockStyle}>
            <Avatar src={avatarUrl} name={displayName || 'User'} size={42} />
            <div>
              <Text size="xs" color={colors.textSecondary} weight="medium">
                {greeting}
              </Text>
              <Text size="lg" weight="bold" style={{ display: 'block', marginTop: 2 }}>
                {displayName || 'CryptoWallet'}
              </Text>
            </div>
          </div>
          <button style={bellBtnStyle} onClick={() => navigate('/notifications')}>
            <BellIcon />
            <span style={{
              position: 'absolute',
              top: 8,
              right: 9,
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: colors.error,
              border: `2px solid ${colors.surface2}`,
            }} />
          </button>
        </div>
      </FadeUp>

      {/* ── Error banner ── */}
      {hasError && (
        <ErrorBanner
          message={balanceError || txError || rateError || 'Ошибка загрузки'}
          onRetry={retryAll}
        />
      )}

      {/* ── Balance Card ── */}
      <FadeUp delay={80}>
        <div style={{
          position: 'relative',
          overflow: 'hidden',
          background: 'linear-gradient(160deg, #1C1C27 0%, #13131A 100%)',
          border: '1px solid #27187E40',
          borderRadius: radii.xl,
          padding: spacing[6],
        }}>
          {/* GlowOrb */}
          <div style={{
            position: 'absolute',
            top: -40,
            right: -40,
            width: 160,
            height: 160,
            borderRadius: '50%',
            background: '#27187E',
            opacity: 0.3,
            filter: 'blur(60px)',
            pointerEvents: 'none',
          }} />

          <div style={balanceLabelStyle}>
            <Text size="xs" weight="semibold" color={colors.textMuted} style={{ letterSpacing: '0.5px', textTransform: 'uppercase' }}>
              Основной баланс
            </Text>
            <button style={eyeBtnStyle} onClick={() => setBalanceHidden(!balanceHidden)}>
              <EyeIcon open={!balanceHidden} />
            </button>
          </div>

          {isFirstLoad ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
              <Skeleton width="55%" height={32} />
              <Skeleton width="40%" height={16} />
            </div>
          ) : balanceHidden ? (
            <div style={{ fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, fontFamily, color: colors.white, letterSpacing: '4px' }}>
              ••••••
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: spacing[2] }}>
              {/* USDT logo */}
              <div style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                background: '#26A17B',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}>
                <span style={{ color: '#fff', fontSize: 14, fontWeight: 800, lineHeight: 1 }}>T</span>
              </div>
              <span style={{
                fontSize: fontSize['2xl'],
                fontWeight: 700,
                fontFamily,
                color: '#FFFFFF',
                letterSpacing: '-0.5px',
                lineHeight: 1.2,
              }}>
                {animatedUsdt.toFixed(2)}
              </span>
              <span style={{ fontSize: fontSize.sm, fontWeight: fontWeight.medium, color: colors.textSecondary, alignSelf: 'flex-end', marginBottom: 3 }}>
                USDT
              </span>
            </div>
          )}

          {/* Divider + fiat row */}
          <div style={{
            height: 1,
            background: `linear-gradient(90deg, transparent, ${colors.border}, transparent)`,
            margin: `${spacing[4]}px 0 ${spacing[3]}px`,
          }} />

          {isFirstLoad ? (
            <Skeleton width="65%" height={14} />
          ) : (
            <div style={{
              fontSize: fontSize.sm,
              fontFamily,
              fontWeight: fontWeight.medium,
              color: colors.textSecondary,
              fontVariantNumeric: 'tabular-nums',
            }}>
              {balanceHidden
                ? '•••••• ₽  |  курс •••• ₽'
                : `≈ ${Math.round(animatedRub).toLocaleString('ru-RU')} ₽${hasRate ? `  |  курс ${rateValue.toFixed(2)} ₽` : ''}`
              }
            </div>
          )}
        </div>
      </FadeUp>

      <Spacer size={4} />

      {/* ── News Feed ── */}
      <FadeUp delay={130}>
        <NewsFeed />
      </FadeUp>

      <Spacer size={4} />

      {/* ── Action Buttons (4 in a row) ── */}
      <FadeUp delay={180}>
        <div style={actionsRowStyle}>
          {actions.map((a, i) => (
            <button
              key={i}
              style={actionBtnStyle(a.cta)}
              onClick={() => navigate(a.path)}
              onTouchStart={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(0.95)'; }}
              onTouchEnd={(e) => { (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
            >
              <div style={actionIconWrapStyle(a.cta)}>
                {a.icon}
              </div>
              <Text size="xs" weight="semibold" color={colors.white}>
                {a.label}
              </Text>
            </button>
          ))}
        </div>
      </FadeUp>

      <Spacer size={6} />

      {/* ── Recent Transactions ── */}
      <FadeUp delay={280}>
        <div style={sectionHeaderStyle}>
          <Text size="md" weight="bold">Последние операции</Text>
          <button style={allBtnStyle} onClick={() => navigate('/history')}>
            Все →
          </button>
        </div>
      </FadeUp>

      {txLoading && transactions.length === 0 ? (
        /* Skeleton loading state */
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={68} radius={radii.lg} style={{ animationDelay: `${300 + i * 80}ms` }} />
          ))}
        </div>
      ) : txError && transactions.length === 0 ? (
        /* Error state */
        <FadeUp delay={340}>
          <div style={{
            textAlign: 'center',
            padding: `${spacing[6]}px 0`,
            color: colors.textMuted,
          }}>
            <div style={{ marginBottom: spacing[3] }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke={colors.error} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <Text size="sm" color={colors.textSecondary}>Не удалось загрузить операции</Text>
            <button
              onClick={() => fetchTransactions(3)}
              style={{
                marginTop: spacing[3],
                background: colors.surface2,
                border: `1px solid ${colors.border}`,
                borderRadius: radii.md,
                padding: `${spacing[2]}px ${spacing[4]}px`,
                color: colors.primaryLight,
                fontSize: fontSize.sm,
                fontWeight: fontWeight.semibold,
                fontFamily,
                cursor: 'pointer',
              }}
            >
              Повторить
            </button>
          </div>
        </FadeUp>
      ) : displayTx.length === 0 ? (
        /* Empty state */
        <FadeUp delay={340}>
          <div style={{
            textAlign: 'center',
            padding: `${spacing[8]}px 0`,
            color: colors.textMuted,
          }}>
            <div style={{ marginBottom: spacing[3] }}>
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </div>
            <Text size="sm" color={colors.textSecondary}>Нет операций</Text>
            <div style={{ marginTop: spacing[1] }}>
              <Text size="xs" color={colors.textMuted}>Пополните кошелёк и начните оплачивать</Text>
            </div>
          </div>
        </FadeUp>
      ) : (
        /* Transaction list */
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
          {displayTx.map((tx, i) => (
            <FadeUp key={tx.id} delay={340 + i * 80}>
              <TransactionItem
                type={mapTxType(tx.type)}
                title={txTitle(tx)}
                subtitle={new Date(tx.createdAt).toLocaleString('ru-RU', {
                  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                })}
                amount={Number(tx.amount).toFixed(2)}
                fiatAmount={tx.fiatAmount ? `${Number(tx.fiatAmount).toLocaleString('ru-RU')} ₽` : undefined}
                status={mapTxStatus(tx.status)}
                statusLabel={statusLabels[tx.status] || tx.status}
              />
            </FadeUp>
          ))}
        </div>
      )}

      <Spacer size={6} />

      {/* ── Rate Banner USDT/RUB ── */}
      <FadeUp delay={520}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: `${spacing[4]}px ${spacing[4]}px`,
            background: colors.surface2,
            border: `1px solid ${colors.border}`,
            borderRadius: radii.lg,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: spacing[3] }}>
            <div style={{
              width: 38,
              height: 38,
              borderRadius: radii.md,
              background: 'rgba(39,24,126,0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={colors.primaryLight} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="1" x2="12" y2="23" />
                <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
              </svg>
            </div>
            <div>
              <Text size="sm" weight="semibold">USDT / RUB</Text>
              <Text size="xs" color={colors.textSecondary} style={{ display: 'block', marginTop: 2 }}>
                {rate?.sources?.length
                  ? `${rate.sources.length} ${rate.sources.length === 1 ? 'биржа' : rate.sources.length < 5 ? 'биржи' : 'бирж'}`
                  : 'Курс обновляется'}
              </Text>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            {rateLoading && !hasRate ? (
              <Skeleton width={70} height={20} />
            ) : hasRate ? (
              <>
                <Text size="md" weight="bold" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {rateValue.toFixed(2)} ₽
                </Text>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: 3,
                  marginTop: 2,
                }}>
                  <Text size="xs" weight="semibold" color={colors.textMuted}>
                    спред {rate!.spread}%
                  </Text>
                </div>
              </>
            ) : rateError ? (
              <Text size="xs" color={colors.error}>Ошибка</Text>
            ) : (
              <Skeleton width={70} height={20} />
            )}
          </div>
        </div>
      </FadeUp>

      {/* bottom padding for nav bar */}
      <Spacer size={8} />
    </div>
  );
}
