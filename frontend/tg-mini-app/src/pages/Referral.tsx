import { useState, useEffect, type CSSProperties } from 'react';
import { api } from '../api/client';
import {
  Button,
  Text,
  Spacer,
  Spinner,
  Skeleton,
  colors,
  spacing,
  radii,
  fontSize,
  fontWeight,
  fontFamily,
  gradients,
  shadows,
} from '../design-system';

interface ReferralInfo {
  referralCode: string;
  shareLink: string;
  shareText: string;
  stats: { total: number; active: number; pending: number; totalBonus: string; bonusCurrency: string };
  conditions: { bonusPercent: string; activationPayments: number; maxBonusPerReferral: number; description: string };
  referrals: { id: string; status: string; bonusPaid: string; createdAt: string }[];
  isReferred: boolean;
}

export default function Referral() {
  const [info, setInfo] = useState<ReferralInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState('');
  const [applying, setApplying] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { loadInfo(); }, []);

  async function loadInfo() {
    setLoading(true);
    setError('');
    try {
      const data = await api.get('/referral');
      setInfo(data);
    } catch (err: any) {
      setError(err?.message || 'Не удалось загрузить');
    }
    setLoading(false);
  }

  async function copyLink() {
    if (!info) return;
    try {
      await navigator.clipboard.writeText(info.shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      shareViaTG();
    }
  }

  function shareViaTG() {
    if (!info) return;
    const tg = (window as any).Telegram?.WebApp;
    const url = `https://t.me/share/url?url=${encodeURIComponent(info.shareLink)}&text=${encodeURIComponent(info.shareText)}`;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(url);
    } else {
      window.open(url, '_blank');
    }
  }

  async function applyCode() {
    if (!code.trim()) return;
    setApplying(true);
    setMsg('');
    try {
      const res = await api.post('/referral/apply', { code: code.trim() });
      setMsg(res.message);
      loadInfo();
    } catch (err: any) {
      setMsg(err?.message || 'Ошибка');
    }
    setApplying(false);
  }

  // ─── Styles ────────────────────────────────────────────────────────────────

  const pageStyle: CSSProperties = {
    padding: `${spacing[4]}px ${spacing[4]}px ${spacing[12]}px`,
    minHeight: '100vh',
    background: colors.background,
  };

  const statRowStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr 1fr',
    gap: spacing[2],
  };

  const statCardStyle = (accent = false): CSSProperties => ({
    padding: `${spacing[4]}px ${spacing[3]}px`,
    borderRadius: radii.lg,
    textAlign: 'center',
    background: accent ? gradients.primary : colors.surface2,
    border: `1px solid ${accent ? 'rgba(61,43,168,0.5)' : colors.border}`,
    boxShadow: accent ? shadows.button : 'none',
  });

  const codeBoxStyle: CSSProperties = {
    background: colors.surface,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.lg,
    padding: spacing[4],
    textAlign: 'center',
  };

  const stepStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'flex-start',
    gap: spacing[3],
    padding: `${spacing[3]}px 0`,
  };

  const stepNumStyle: CSSProperties = {
    width: 28,
    height: 28,
    borderRadius: '50%',
    background: gradients.primary,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    fontFamily,
    color: colors.white,
    flexShrink: 0,
  };

  const refItemStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: spacing[3],
    padding: `${spacing[3]}px ${spacing[4]}px`,
    background: colors.surface,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.md,
  };

  // ─── Loading state ─────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div style={pageStyle}>
        <Spacer size={4} />
        <Skeleton height={24} width="50%" />
        <Spacer size={3} />
        <div style={statRowStyle}>
          <Skeleton height={80} radius={radii.lg} />
          <Skeleton height={80} radius={radii.lg} />
          <Skeleton height={80} radius={radii.lg} />
        </div>
        <Spacer size={4} />
        <Skeleton height={120} radius={radii.lg} />
      </div>
    );
  }

  if (error && !info) {
    return (
      <div style={{ ...pageStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <Text size="md" color={colors.error}>{error}</Text>
        <Spacer size={3} />
        <Button onClick={loadInfo}>Повторить</Button>
      </div>
    );
  }

  if (!info) return null;

  return (
    <div style={pageStyle}>
      {/* Header */}
      <Text size="xl" weight="bold" style={{ display: 'block' }}>Пригласи друзей</Text>
      <Spacer size={1} />
      <Text size="sm" color={colors.textSecondary}>Получайте бонусы за каждого друга</Text>
      <Spacer size={4} />

      {/* Stats */}
      <div style={statRowStyle}>
        <div style={statCardStyle(true)}>
          <Text size="lg" weight="bold" style={{ display: 'block' }}>{info.stats.totalBonus} ₽</Text>
          <Text size="xs" color="rgba(255,255,255,0.7)" style={{ display: 'block', marginTop: 4 }}>
            Заработано
          </Text>
        </div>
        <div style={statCardStyle()}>
          <Text size="lg" weight="bold" style={{ display: 'block' }}>{info.stats.active}</Text>
          <Text size="xs" color={colors.textSecondary} style={{ display: 'block', marginTop: 4 }}>
            Активных
          </Text>
        </div>
        <div style={statCardStyle()}>
          <Text size="lg" weight="bold" style={{ display: 'block' }}>{info.stats.total}</Text>
          <Text size="xs" color={colors.textSecondary} style={{ display: 'block', marginTop: 4 }}>
            Всего
          </Text>
        </div>
      </div>
      <Spacer size={4} />

      {/* Share card */}
      <div style={codeBoxStyle}>
        <Text size="xs" color={colors.textMuted} weight="semibold" style={{ textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          Ваш код
        </Text>
        <Spacer size={2} />
        <Text size="xl" weight="extrabold" style={{ letterSpacing: '2px', display: 'block' }}>
          {info.referralCode}
        </Text>
        <Spacer size={4} />
        <div style={{ display: 'flex', gap: spacing[2] }}>
          <Button fullWidth onClick={shareViaTG} style={{ background: gradients.primary, boxShadow: shadows.button }}>
            Поделиться
          </Button>
          <Button fullWidth variant="secondary" onClick={copyLink}>
            {copied ? '✓ Скопировано' : 'Копировать'}
          </Button>
        </div>
      </div>
      <Spacer size={6} />

      {/* How it works */}
      <Text size="md" weight="bold" style={{ display: 'block' }}>Как это работает</Text>
      <Spacer size={2} />
      <div>
        <div style={stepStyle}>
          <div style={stepNumStyle}>1</div>
          <div>
            <Text size="sm" weight="semibold" style={{ display: 'block' }}>Поделитесь ссылкой</Text>
            <Text size="xs" color={colors.textSecondary}>Отправьте друзьям ваш код</Text>
          </div>
        </div>
        <div style={stepStyle}>
          <div style={stepNumStyle}>2</div>
          <div>
            <Text size="sm" weight="semibold" style={{ display: 'block' }}>Друг регистрируется</Text>
            <Text size="xs" color={colors.textSecondary}>И делает {info.conditions.activationPayments} платежа</Text>
          </div>
        </div>
        <div style={stepStyle}>
          <div style={stepNumStyle}>3</div>
          <div>
            <Text size="sm" weight="semibold" style={{ display: 'block' }}>
              Вы получаете {info.conditions.bonusPercent}
            </Text>
            <Text size="xs" color={colors.textSecondary}>
              От каждого платежа друга (до {info.conditions.maxBonusPerReferral.toLocaleString('ru-RU')} ₽)
            </Text>
          </div>
        </div>
      </div>
      <Spacer size={4} />

      {/* Apply code */}
      {!info.isReferred && (
        <>
          <Text size="md" weight="bold" style={{ display: 'block' }}>Есть код друга?</Text>
          <Spacer size={2} />
          <div style={{ display: 'flex', gap: spacing[2] }}>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Введите код"
              style={{
                flex: 1,
                background: colors.surface2,
                border: `1px solid ${colors.border}`,
                borderRadius: radii.md,
                padding: `${spacing[2]}px ${spacing[3]}px`,
                color: colors.text,
                fontSize: fontSize.sm,
                fontFamily,
                outline: 'none',
              }}
            />
            <Button variant="secondary" onClick={applyCode} disabled={applying}>
              {applying ? '...' : 'Применить'}
            </Button>
          </div>
          {msg && (
            <>
              <Spacer size={2} />
              <Text size="xs" color={msg.includes('применён') ? colors.success : colors.error}>
                {msg}
              </Text>
            </>
          )}
          <Spacer size={4} />
        </>
      )}

      {/* Referral list */}
      {info.referrals.length > 0 && (
        <>
          <Text size="md" weight="bold" style={{ display: 'block' }}>Приглашённые</Text>
          <Spacer size={2} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
            {info.referrals.map((r) => (
              <div key={r.id} style={refItemStyle}>
                <div style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: r.status === 'ACTIVE' ? colors.success : colors.warning,
                  flexShrink: 0,
                }} />
                <div style={{ flex: 1 }}>
                  <Text size="sm" weight="medium">
                    {r.status === 'ACTIVE' ? 'Активен' : 'Ожидание'}
                  </Text>
                  <Text size="xs" color={colors.textMuted} style={{ display: 'block', marginTop: 2 }}>
                    {new Date(r.createdAt).toLocaleDateString('ru-RU')}
                  </Text>
                </div>
                <Text size="sm" weight="semibold" color={colors.success}>
                  +{r.bonusPaid} ₽
                </Text>
              </div>
            ))}
          </div>
        </>
      )}

      <Spacer size={8} />
    </div>
  );
}
