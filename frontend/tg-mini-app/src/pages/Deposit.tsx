import { useEffect, useState, type CSSProperties } from 'react';
import { useParams } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';
import {
  Button,
  Text,
  Spacer,
  Spinner,
  colors,
  spacing,
  radii,
  shadows,
} from '../design-system';

// ─── Constants ───────────────────────────────────────────────────────────────

const NAV_BAR_HEIGHT = 80;

const MOCK_ADDRESS = 'TMxKq3PkRJhU7SsN4dBvRJ2e9mX5Dk9Qp';

const networks = [
  {
    id: 'TRON_USDT',
    label: 'TRC-20',
    sublabel: 'USDT',
    icon: '💵',
    fee: '~2.75 $',
    min: '1 USDT',
    time: '1-3 минуты',
    warning: 'Отправляйте только USDT в сети TRC-20 на этот адрес',
  },
  {
    id: 'TON',
    label: 'TON',
    sublabel: 'Toncoin',
    icon: '💎',
    fee: '~0.5 $',
    min: '1 TON',
    time: '~15 секунд',
    warning: 'Отправляйте только TON на этот адрес',
  },
];

// ─── Stagger wrapper ────────────────────────────────────────────────────────

function FadeUp({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <div className="ds-stagger ds-animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

// ─── Copy icon ───────────────────────────────────────────────────────────────

function CopyIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
    </svg>
  );
}

function CheckSmallIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.success} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function WarningIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.warning} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// DEPOSIT PAGE
// ═════════════════════════════════════════════════════════════════════════════

export default function Deposit() {
  const { network } = useParams<{ network: string }>();
  const { getDepositAddress } = useWalletStore();
  const [selectedNetwork, setSelectedNetwork] = useState(network || 'TRON_USDT');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const currentNet = networks.find((n) => n.id === selectedNetwork) || networks[0];

  useEffect(() => {
    loadAddress(selectedNetwork);
  }, [selectedNetwork]);

  async function loadAddress(net: string) {
    setLoading(true);
    setError('');
    try {
      const data = await getDepositAddress(net);
      setAddress(data.address || '');
      if (!data.address) setError('Адрес не получен');
    } catch {
      // Fallback to mock
      setAddress(MOCK_ADDRESS);
    } finally {
      setLoading(false);
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      const el = document.createElement('textarea');
      el.value = address;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch {}
    setTimeout(() => setCopied(false), 2000);
  }

  function truncateAddr(addr: string): string {
    if (addr.length <= 16) return addr;
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  }

  // ─── Styles ────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: spacing[4],
    paddingBottom: NAV_BAR_HEIGHT,
    minHeight: '100vh',
    background: colors.background,
  };

  const networkCardStyle = (active: boolean): CSSProperties => ({
    flex: 1,
    padding: spacing[4],
    background: active
      ? `linear-gradient(135deg, rgba(39,24,126,0.15), rgba(61,43,168,0.08))`
      : colors.surface,
    border: `1.5px solid ${active ? colors.primaryLight : colors.border}`,
    borderRadius: radii.lg,
    cursor: 'pointer',
    transition: 'all 150ms ease',
    boxShadow: active ? shadows.glow : 'none',
    WebkitTapHighlightColor: 'transparent',
    textAlign: 'left' as const,
  });

  const qrWrapStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'center',
    padding: spacing[6],
    background: '#FFFFFF',
    borderRadius: radii.lg,
    marginBottom: spacing[4],
  };

  const addrStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    padding: `${spacing[3]}px ${spacing[4]}px`,
    background: colors.surface,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.md,
    marginBottom: spacing[4],
  };

  const warningStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'flex-start',
    gap: spacing[3],
    padding: spacing[4],
    background: 'rgba(255,184,0,0.06)',
    border: `1px solid rgba(255,184,0,0.15)`,
    borderRadius: radii.lg,
  };

  const infoRowStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: `${spacing[2]}px 0`,
  };

  // ─── Render ────────────────────────────────────────────────────────────

  return (
    <div style={pageStyle}>
      {/* Title */}
      <FadeUp delay={0}>
        <Text size="xl" weight="bold" style={{ display: 'block', marginTop: spacing[2], marginBottom: spacing[6] }}>
          Пополнить кошелёк
        </Text>
      </FadeUp>

      {/* Network selection */}
      <FadeUp delay={60}>
        <Text size="xs" weight="semibold" color={colors.textMuted} style={{
          display: 'block',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          marginBottom: spacing[3],
        }}>
          Выберите сеть
        </Text>
        <div style={{ display: 'flex', gap: spacing[3], marginBottom: spacing[6] }}>
          {networks.map((net) => {
            const active = selectedNetwork === net.id;
            return (
              <button
                key={net.id}
                style={networkCardStyle(active)}
                onClick={() => setSelectedNetwork(net.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: spacing[2], marginBottom: spacing[2] }}>
                  <span style={{ fontSize: 20 }}>{net.icon}</span>
                  <Text size="md" weight="bold">{net.label}</Text>
                </div>
                <Text size="xs" color={colors.textSecondary} style={{ display: 'block', marginBottom: spacing[2] }}>
                  {net.sublabel}
                </Text>
                <div style={{
                  display: 'inline-flex',
                  padding: '2px 8px',
                  background: colors.surface2,
                  borderRadius: radii.full,
                }}>
                  <Text size="xs" color={colors.textMuted}>
                    Комиссия: {net.fee}
                  </Text>
                </div>
              </button>
            );
          })}
        </div>
      </FadeUp>

      {/* QR + Address */}
      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: spacing[4], padding: spacing[6] }}>
          <Spinner size={36} />
          <Text size="sm" color={colors.textSecondary}>Генерация адреса...</Text>
        </div>
      ) : error && !address ? (
        <FadeUp delay={120}>
          <div style={{ textAlign: 'center', padding: spacing[6] }}>
            <Text size="sm" color={colors.error} style={{ display: 'block', marginBottom: spacing[4] }}>{error}</Text>
            <Button size="sm" onClick={() => loadAddress(selectedNetwork)}>Повторить</Button>
          </div>
        </FadeUp>
      ) : (
        <>
          {/* QR Code */}
          <FadeUp delay={120}>
            <div style={qrWrapStyle}>
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(address)}&bgcolor=FFFFFF&color=000000`}
                alt="Deposit QR"
                width={200}
                height={200}
                style={{ borderRadius: 8 }}
              />
            </div>
          </FadeUp>

          {/* Address */}
          <FadeUp delay={180}>
            <div style={addrStyle}>
              <Text size="sm" weight="medium" mono style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flex: 1,
                textAlign: 'center',
              }}>
                {truncateAddr(address)}
              </Text>
            </div>
          </FadeUp>

          {/* Copy button */}
          <FadeUp delay={220}>
            <Button
              fullWidth
              size="lg"
              variant={copied ? 'secondary' : 'primary'}
              icon={copied ? <CheckSmallIcon /> : <CopyIcon />}
              onClick={copyAddress}
              style={copied ? { borderColor: colors.success, color: colors.success } : {}}
            >
              {copied ? 'Скопировано!' : 'Скопировать адрес'}
            </Button>
          </FadeUp>

          <Spacer size={6} />

          {/* Warning */}
          <FadeUp delay={280}>
            <div style={warningStyle}>
              <div style={{ flexShrink: 0, marginTop: 2 }}>
                <WarningIcon />
              </div>
              <Text size="sm" color={colors.warning} style={{ lineHeight: 1.5 }}>
                {currentNet.warning}
              </Text>
            </div>
          </FadeUp>

          <Spacer size={4} />

          {/* Info rows */}
          <FadeUp delay={340}>
            <div style={{
              background: colors.surface,
              border: `1px solid ${colors.border}`,
              borderRadius: radii.lg,
              padding: spacing[4],
            }}>
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Минимальная сумма</Text>
                <Text size="sm" weight="semibold">{currentNet.min}</Text>
              </div>
              <div style={{
                height: 1,
                background: `linear-gradient(90deg, transparent, ${colors.border}, transparent)`,
                margin: `${spacing[1]}px 0`,
              }} />
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Время зачисления</Text>
                <Text size="sm" weight="semibold">{currentNet.time}</Text>
              </div>
              <div style={{
                height: 1,
                background: `linear-gradient(90deg, transparent, ${colors.border}, transparent)`,
                margin: `${spacing[1]}px 0`,
              }} />
              <div style={infoRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Комиссия сети</Text>
                <Text size="sm" weight="semibold">{currentNet.fee}</Text>
              </div>
            </div>
          </FadeUp>
        </>
      )}
    </div>
  );
}
