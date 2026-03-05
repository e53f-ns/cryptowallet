import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWalletStore } from '../stores/wallet';
import {
  TransactionItem,
  BottomSheet,
  Text,
  Spacer,
  Skeleton,
  Badge,
  Divider,
  Button,
  colors,
  fontSize,
  fontWeight,
  fontFamily,
  spacing,
  radii,
} from '../design-system';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Transaction {
  id: string;
  type: string;
  status: string;
  network: string;
  amount: string;
  fiatAmount?: string;
  fiatCurrency?: string;
  exchangeRate?: string;
  fee?: string;
  recipient?: string;
  txHash?: string;
  createdAt: string;
}

// ─── Mock data ───────────────────────────────────────────────────────────────

const today = new Date();
const yesterday = new Date(today);
yesterday.setDate(yesterday.getDate() - 1);
const dayBefore = new Date(today);
dayBefore.setDate(dayBefore.getDate() - 2);

function mockDate(d: Date, h: number, m: number): string {
  const r = new Date(d);
  r.setHours(h, m, 0, 0);
  return r.toISOString();
}

const MOCK_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx-1',
    type: 'PAYMENT_QR',
    status: 'COMPLETED',
    network: 'TRON_USDT',
    amount: '4.80',
    fiatAmount: '444',
    fiatCurrency: 'RUB',
    exchangeRate: '92.5',
    fee: '0.02',
    recipient: 'Coffee House',
    createdAt: mockDate(today, 14, 32),
  },
  {
    id: 'tx-2',
    type: 'DEPOSIT',
    status: 'COMPLETED',
    network: 'TRON_USDT',
    amount: '500.00',
    fiatAmount: '46250',
    fiatCurrency: 'RUB',
    exchangeRate: '92.5',
    createdAt: mockDate(today, 10, 15),
  },
  {
    id: 'tx-3',
    type: 'PAYMENT_QR',
    status: 'COMPLETED',
    network: 'TRON_USDT',
    amount: '12.40',
    fiatAmount: '1147',
    fiatCurrency: 'RUB',
    exchangeRate: '92.5',
    fee: '0.06',
    recipient: 'Яндекс.Еда',
    createdAt: mockDate(yesterday, 19, 45),
  },
  {
    id: 'tx-4',
    type: 'WITHDRAWAL',
    status: 'PENDING',
    network: 'TRON_USDT',
    amount: '200.00',
    fiatAmount: '18500',
    fiatCurrency: 'RUB',
    exchangeRate: '92.5',
    fee: '1.00',
    recipient: 'Карта •• 4567',
    createdAt: mockDate(yesterday, 11, 20),
  },
  {
    id: 'tx-5',
    type: 'PAYMENT_QR',
    status: 'COMPLETED',
    network: 'TRON_USDT',
    amount: '8.65',
    fiatAmount: '800',
    fiatCurrency: 'RUB',
    exchangeRate: '92.5',
    fee: '0.04',
    recipient: 'Пятёрочка',
    createdAt: mockDate(dayBefore, 16, 30),
  },
  {
    id: 'tx-6',
    type: 'DEPOSIT',
    status: 'COMPLETED',
    network: 'TRON_USDT',
    amount: '1000.00',
    fiatAmount: '92500',
    fiatCurrency: 'RUB',
    exchangeRate: '92.5',
    createdAt: mockDate(dayBefore, 9, 0),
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

function txTitle(tx: Transaction): string {
  if (tx.type === 'DEPOSIT') return 'Пополнение USDT';
  if (tx.type === 'PAYMENT_QR') return tx.recipient || 'Оплата QR';
  if (tx.type === 'WITHDRAWAL') return 'Вывод на карту';
  return tx.type;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDateLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const y = new Date(t);
  y.setDate(y.getDate() - 1);
  const txDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  if (txDay.getTime() === t.getTime()) return 'Сегодня';
  if (txDay.getTime() === y.getTime()) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

function groupByDate(txs: Transaction[]): { label: string; items: Transaction[] }[] {
  const map = new Map<string, Transaction[]>();
  for (const tx of txs) {
    const label = getDateLabel(tx.createdAt);
    if (!map.has(label)) map.set(label, []);
    map.get(label)!.push(tx);
  }
  return Array.from(map.entries()).map(([label, items]) => ({ label, items }));
}

// ─── Stagger wrapper ────────────────────────────────────────────────────────

function FadeUp({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <div className="ds-stagger ds-animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

// ─── Search icon ─────────────────────────────────────────────────────────────

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// HISTORY PAGE
// ═════════════════════════════════════════════════════════════════════════════

const NAV_BAR_HEIGHT = 80;

const filters = [
  { id: 'all', label: 'Все' },
  { id: 'PAYMENT_QR', label: 'Оплата' },
  { id: 'DEPOSIT', label: 'Пополнение' },
  { id: 'WITHDRAWAL', label: 'Вывод' },
];

export default function History() {
  const { transactions, loading, fetchTransactions } = useWalletStore();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    fetchTransactions(50);
  }, []);

  // Use real data or fallback to mock
  const allTx: Transaction[] = transactions.length > 0 ? transactions : MOCK_TRANSACTIONS;

  // Apply filter
  const filtered = allTx.filter((tx) => {
    if (filter !== 'all' && tx.type !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const title = txTitle(tx).toLowerCase();
      const amount = tx.amount;
      return title.includes(q) || amount.includes(q) || (tx.recipient?.toLowerCase().includes(q) ?? false);
    }
    return true;
  });

  const groups = groupByDate(filtered);

  function openDetail(tx: Transaction) {
    setSelectedTx(tx);
    setSheetOpen(true);
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  // ─── Styles ────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: spacing[4],
    paddingBottom: NAV_BAR_HEIGHT,
    minHeight: '100vh',
    background: colors.background,
    maxWidth: 430,
    margin: '0 auto',
  };

  const searchWrapStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: spacing[2],
    padding: `${spacing[2]}px ${spacing[3]}px`,
    background: colors.surface,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.md,
    marginBottom: spacing[4],
  };

  const searchInputStyle: CSSProperties = {
    flex: 1,
    background: 'none',
    border: 'none',
    outline: 'none',
    color: colors.text,
    fontSize: fontSize.sm,
    fontFamily,
    fontWeight: fontWeight.medium,
  };

  const filtersRowStyle: CSSProperties = {
    display: 'flex',
    gap: spacing[2],
    marginBottom: spacing[6],
    overflowX: 'auto',
    WebkitOverflowScrolling: 'touch',
    scrollbarWidth: 'none',
    msOverflowStyle: 'none',
  };

  const pillStyle = (active: boolean): CSSProperties => ({
    padding: `${spacing[2]}px ${spacing[3]}px`,
    borderRadius: radii.full,
    border: `1px solid ${active ? colors.primaryLight : colors.border}`,
    background: active ? colors.primary : colors.surface2,
    color: active ? colors.white : colors.textSecondary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    fontFamily,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    WebkitTapHighlightColor: 'transparent',
    transition: 'all 150ms ease',
    flexShrink: 0,
  });

  const dateLabelStyle: CSSProperties = {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    marginBottom: spacing[2],
    marginTop: spacing[4],
  };

  const detailRowStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: `${spacing[2]}px 0`,
  };

  // ─── Render ────────────────────────────────────────────────────────────

  let itemIndex = 0;

  return (
    <div style={pageStyle}>
      {/* Header */}
      <FadeUp delay={0}>
        <Text size="xl" weight="bold" style={{ display: 'block', marginBottom: spacing[4], marginTop: spacing[2] }}>
          История
        </Text>
      </FadeUp>

      {/* Search */}
      <FadeUp delay={60}>
        <div style={searchWrapStyle}>
          <SearchIcon />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по операциям..."
            style={searchInputStyle}
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              style={{
                background: 'none',
                border: 'none',
                color: colors.textMuted,
                fontSize: 16,
                cursor: 'pointer',
                padding: 0,
                lineHeight: 1,
              }}
            >
              ✕
            </button>
          )}
        </div>
      </FadeUp>

      {/* Filter pills */}
      <FadeUp delay={120}>
        <div style={filtersRowStyle}>
          {filters.map((f) => (
            <button
              key={f.id}
              style={pillStyle(filter === f.id)}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </FadeUp>

      {/* Loading skeletons */}
      {loading && allTx.length === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} height={68} radius={radii.lg} style={{ animationDelay: `${180 + i * 80}ms` }} />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && filtered.length === 0 && (
        <FadeUp delay={180}>
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: `${spacing[12]}px 0`,
            gap: spacing[4],
          }}>
            <div style={{
              width: 72,
              height: 72,
              borderRadius: '50%',
              background: colors.surface2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 32,
            }}>
              📋
            </div>
            <Text size="md" weight="semibold" color={colors.textSecondary}>
              Операций пока нет
            </Text>
            <Text size="sm" color={colors.textMuted} align="center">
              Пополните кошелёк, чтобы начать
            </Text>
            <Spacer size={2} />
            <Button size="md" onClick={() => navigate('/deposit/TRON_USDT')}>
              Пополнить кошелёк
            </Button>
          </div>
        </FadeUp>
      )}

      {/* Transaction groups */}
      {groups.map((group) => (
        <div key={group.label}>
          <FadeUp delay={180 + itemIndex * 40}>
            <div style={dateLabelStyle}>{group.label}</div>
          </FadeUp>
          <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
            {group.items.map((tx) => {
              const delay = 200 + itemIndex * 40;
              itemIndex++;
              return (
                <FadeUp key={tx.id} delay={delay}>
                  <TransactionItem
                    type={mapTxType(tx.type)}
                    title={txTitle(tx)}
                    subtitle={formatTime(tx.createdAt)}
                    amount={Number(tx.amount).toFixed(2)}
                    fiatAmount={tx.fiatAmount ? `${Number(tx.fiatAmount).toLocaleString('ru-RU')} ₽` : undefined}
                    status={mapTxStatus(tx.status)}
                    statusLabel={statusLabels[tx.status] || tx.status}
                    onClick={() => openDetail(tx)}
                  />
                </FadeUp>
              );
            })}
          </div>
        </div>
      ))}

      {/* ─── Transaction Detail BottomSheet ─── */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Детали операции"
      >
        {selectedTx && (
          <div>
            {/* Status badge */}
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: spacing[4] }}>
              <Badge
                status={
                  selectedTx.status === 'COMPLETED' ? 'success'
                    : selectedTx.status === 'FAILED' ? 'error'
                      : 'pending'
                }
                dot
                size="md"
              >
                {statusLabels[selectedTx.status] || selectedTx.status}
              </Badge>
            </div>

            {/* Amount large */}
            <div style={{ textAlign: 'center', marginBottom: spacing[6] }}>
              <span style={{
                fontSize: 32,
                fontWeight: fontWeight.extrabold,
                fontFamily,
                color: selectedTx.type === 'DEPOSIT' ? colors.success : colors.white,
              }}>
                {selectedTx.type === 'DEPOSIT' ? '+' : '−'}{Number(selectedTx.amount).toFixed(2)} USDT
              </span>
              {selectedTx.fiatAmount && (
                <div style={{ marginTop: spacing[1] }}>
                  <Text size="sm" color={colors.textSecondary}>
                    ≈ {Number(selectedTx.fiatAmount).toLocaleString('ru-RU')} ₽
                  </Text>
                </div>
              )}
            </div>

            {/* Detail rows */}
            <div style={{
              background: colors.surface2,
              borderRadius: radii.lg,
              padding: spacing[4],
            }}>
              <div style={detailRowStyle}>
                <Text size="sm" color={colors.textSecondary}>ID</Text>
                <Text size="sm" weight="medium" mono style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {selectedTx.id}
                </Text>
              </div>
              <Divider style={{ margin: `${spacing[1]}px 0` }} />

              <div style={detailRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Дата / время</Text>
                <Text size="sm" weight="medium">
                  {new Date(selectedTx.createdAt).toLocaleString('ru-RU', {
                    day: 'numeric',
                    month: 'long',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </div>
              <Divider style={{ margin: `${spacing[1]}px 0` }} />

              <div style={detailRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Сумма</Text>
                <Text size="sm" weight="medium">{Number(selectedTx.amount).toFixed(2)} USDT</Text>
              </div>
              <Divider style={{ margin: `${spacing[1]}px 0` }} />

              {selectedTx.fiatAmount && (
                <>
                  <div style={detailRowStyle}>
                    <Text size="sm" color={colors.textSecondary}>В рублях</Text>
                    <Text size="sm" weight="medium">{Number(selectedTx.fiatAmount).toLocaleString('ru-RU')} ₽</Text>
                  </div>
                  <Divider style={{ margin: `${spacing[1]}px 0` }} />
                </>
              )}

              {selectedTx.exchangeRate && (
                <>
                  <div style={detailRowStyle}>
                    <Text size="sm" color={colors.textSecondary}>Курс</Text>
                    <Text size="sm" weight="medium">1 USDT = {selectedTx.exchangeRate} ₽</Text>
                  </div>
                  <Divider style={{ margin: `${spacing[1]}px 0` }} />
                </>
              )}

              {selectedTx.fee && (
                <>
                  <div style={detailRowStyle}>
                    <Text size="sm" color={colors.textSecondary}>Комиссия</Text>
                    <Text size="sm" weight="medium">{selectedTx.fee} USDT</Text>
                  </div>
                  <Divider style={{ margin: `${spacing[1]}px 0` }} />
                </>
              )}

              {selectedTx.recipient && (
                <>
                  <div style={detailRowStyle}>
                    <Text size="sm" color={colors.textSecondary}>Получатель</Text>
                    <Text size="sm" weight="medium">{selectedTx.recipient}</Text>
                  </div>
                  <Divider style={{ margin: `${spacing[1]}px 0` }} />
                </>
              )}

              {selectedTx.txHash && (
                <div style={detailRowStyle}>
                  <Text size="sm" color={colors.textSecondary}>TX Hash</Text>
                  <Text size="sm" weight="medium" mono style={{ maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {selectedTx.txHash}
                  </Text>
                </div>
              )}

              <div style={detailRowStyle}>
                <Text size="sm" color={colors.textSecondary}>Сеть</Text>
                <Text size="sm" weight="medium">
                  {selectedTx.network === 'TRON_USDT' ? 'TRON (USDT)' : selectedTx.network}
                </Text>
              </div>
            </div>

            <Spacer size={4} />

            <Button
              fullWidth
              variant="secondary"
              onClick={() => setSheetOpen(false)}
            >
              Закрыть
            </Button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
