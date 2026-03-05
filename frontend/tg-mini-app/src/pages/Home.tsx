import { useEffect, useState, useRef, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';
import {
  Card,
  GlowOrb,
  Avatar,
  TransactionItem,
  Text,
  Spacer,
  Skeleton,
  colors,
  fontSize,
  fontWeight,
  fontFamily,
  spacing,
  radii,
  gradients,
  shadows,
  glass,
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

// ─── Mock data (used when API unavailable) ───────────────────────────────────

const MOCK_USER = { name: 'Алексей', avatar: '' };

const MOCK_BALANCE = { usdt: 1284.50, rub: 118_974 };

const MOCK_RATE = { usdtRub: 92.5, change24h: +1.2 };

const MOCK_TRANSACTIONS = [
  {
    id: '1',
    type: 'DEPOSIT' as const,
    title: 'Пополнение USDT',
    subtitle: '12 мар, 14:32',
    amount: '500.00',
    fiatAmount: '46 250 ₽',
    status: 'completed' as const,
    statusLabel: 'Готово',
  },
  {
    id: '2',
    type: 'PAYMENT_QR' as const,
    title: 'Coffee House',
    subtitle: '11 мар, 09:15',
    amount: '4.80',
    fiatAmount: '444 ₽',
    status: 'completed' as const,
    statusLabel: 'Готово',
  },
  {
    id: '3',
    type: 'WITHDRAWAL' as const,
    title: 'Вывод на карту',
    subtitle: '10 мар, 18:44',
    amount: '200.00',
    fiatAmount: '18 500 ₽',
    status: 'pending' as const,
    statusLabel: 'В обработке',
  },
];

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
  };
  return map[s] || 'pending';
}

const statusLabels: Record<string, string> = {
  COMPLETED: 'Готово',
  PENDING: 'В обработке',
  FAILED: 'Ошибка',
  PROCESSING: 'Обработка',
};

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

// ─── Action button icons (SVG) ───────────────────────────────────────────────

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

// ═════════════════════════════════════════════════════════════════════════════
// HOME PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Home() {
  const { wallets, totalFiat, transactions, loading, fetchBalance, fetchTransactions } =
    useWalletStore();
  const navigate = useNavigate();
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [greeting, setGreeting] = useState('');

  // Computed balance values
  const usdtWallet = wallets.find((w) => w.network === 'TRON_USDT');
  const usdtBalance = usdtWallet ? Number(usdtWallet.balance) : MOCK_BALANCE.usdt;
  const rubEquivalent = totalFiat && Number(totalFiat) > 0 ? Number(totalFiat) : MOCK_BALANCE.rub;
  const animatedUsdt = useAnimatedNumber(usdtBalance);
  const animatedRub = useAnimatedNumber(rubEquivalent);

  // Transactions: real or mock
  const displayTx = transactions.length > 0
    ? transactions.slice(0, 3)
    : MOCK_TRANSACTIONS;

  useEffect(() => {
    fetchBalance();
    fetchTransactions(5);
    const interval = setInterval(() => {
      fetchBalance();
      fetchTransactions(5);
    }, 30_000);

    const h = new Date().getHours();
    if (h < 6) setGreeting('Не спится?');
    else if (h < 12) setGreeting('Доброе утро');
    else if (h < 18) setGreeting('Добрый день');
    else setGreeting('Добрый вечер');

    return () => clearInterval(interval);
  }, []);

  // ─── Styles ──────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: `${spacing[4]}px ${spacing[4]}px ${spacing[12]}px`,
    minHeight: '100vh',
    background: colors.background,
    maxWidth: 430,
    margin: '0 auto',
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

  const usdtStyle: CSSProperties = {
    fontSize: fontSize['2xl'],
    fontWeight: fontWeight.extrabold,
    fontFamily,
    color: colors.text,
    letterSpacing: '-0.5px',
    lineHeight: 1.2,
  };

  const rubStyle: CSSProperties = {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textSecondary,
    marginTop: spacing[1],
    fontVariantNumeric: 'tabular-nums',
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

  return (
    <div style={pageStyle}>
      {/* ── Header: avatar + greeting + bell ── */}
      <FadeUp delay={0}>
        <div style={headerStyle}>
          <div style={greetingBlockStyle}>
            <Avatar name={MOCK_USER.name} size={42} />
            <div>
              <Text size="xs" color={colors.textSecondary} weight="medium">
                {greeting}
              </Text>
              <Text size="lg" weight="bold" style={{ display: 'block', marginTop: 2 }}>
                Привет, {MOCK_USER.name}
              </Text>
            </div>
          </div>
          <button style={bellBtnStyle} onClick={() => {}}>
            <BellIcon />
            {/* notification dot */}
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
          {/* GlowOrb — right top corner */}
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

          {balanceHidden ? (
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
          <div style={{
            fontSize: fontSize.sm,
            fontFamily,
            fontWeight: fontWeight.medium,
            color: colors.textSecondary,
            fontVariantNumeric: 'tabular-nums',
          }}>
            {balanceHidden
              ? '•••••• ₽  |  курс •••• ₽'
              : `≈ ${Math.round(animatedRub).toLocaleString('ru-RU')} ₽  |  курс ${MOCK_RATE.usdtRub} ₽`
            }
          </div>

          {loading && (
            <div style={{ marginTop: spacing[3] }}>
              <Skeleton width="60%" height={14} />
            </div>
          )}
        </div>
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

      {loading && transactions.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={68} radius={radii.lg} style={{ animationDelay: `${300 + i * 80}ms` }} />
          ))}
        </div>
      ) : displayTx.length === 0 ? (
        <FadeUp delay={340}>
          <div style={{
            textAlign: 'center',
            padding: `${spacing[8]}px 0`,
            color: colors.textMuted,
          }}>
            <div style={{ fontSize: 40, marginBottom: spacing[3] }}>📋</div>
            <Text size="sm" color={colors.textSecondary}>Нет операций</Text>
            <div style={{ marginTop: spacing[1] }}>
              <Text size="xs" color={colors.textMuted}>Пополните кошелёк и начните оплачивать</Text>
            </div>
          </div>
        </FadeUp>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
          {displayTx.map((tx, i) => {
            // Real API transaction
            if ('createdAt' in tx && !('title' in tx)) {
              const realTx = tx as any;
              return (
                <FadeUp key={realTx.id} delay={340 + i * 80}>
                  <TransactionItem
                    type={mapTxType(realTx.type)}
                    title={
                      realTx.type === 'DEPOSIT'
                        ? 'Пополнение'
                        : realTx.type === 'PAYMENT_QR'
                          ? (realTx.recipient || 'Оплата QR')
                          : realTx.type === 'WITHDRAWAL'
                            ? 'Вывод'
                            : realTx.type
                    }
                    subtitle={new Date(realTx.createdAt).toLocaleString('ru-RU', {
                      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                    })}
                    amount={Number(realTx.amount).toFixed(2)}
                    fiatAmount={realTx.fiatAmount ? `${Number(realTx.fiatAmount).toLocaleString('ru-RU')} ₽` : undefined}
                    status={mapTxStatus(realTx.status)}
                    statusLabel={statusLabels[realTx.status] || realTx.status}
                  />
                </FadeUp>
              );
            }

            // Mock transaction
            const mockTx = tx as typeof MOCK_TRANSACTIONS[number];
            return (
              <FadeUp key={mockTx.id} delay={340 + i * 80}>
                <TransactionItem
                  type={mapTxType(mockTx.type)}
                  title={mockTx.title}
                  subtitle={mockTx.subtitle}
                  amount={mockTx.amount}
                  fiatAmount={mockTx.fiatAmount}
                  status={mockTx.status}
                  statusLabel={mockTx.statusLabel}
                />
              </FadeUp>
            );
          })}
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
              fontSize: 18,
            }}>
              💱
            </div>
            <div>
              <Text size="sm" weight="semibold">USDT / RUB</Text>
              <Text size="xs" color={colors.textSecondary} style={{ display: 'block', marginTop: 2 }}>
                Курс обновлён
              </Text>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <Text size="md" weight="bold" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {MOCK_RATE.usdtRub.toFixed(2)} ₽
            </Text>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 3,
              marginTop: 2,
            }}>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M6 2v8M3 5l3-3 3 3" stroke={colors.success} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <Text size="xs" weight="semibold" color={colors.success}>
                +{MOCK_RATE.change24h}%
              </Text>
            </div>
          </div>
        </div>
      </FadeUp>

      {/* bottom padding for nav bar */}
      <Spacer size={8} />
    </div>
  );
}
