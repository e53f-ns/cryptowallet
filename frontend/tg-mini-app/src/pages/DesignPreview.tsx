/**
 * Design System Preview — interactive showcase of every component.
 * Route: /design
 */

import { useState, useEffect } from 'react';
import {
  Button,
  Card,
  GlowOrb,
  Input,
  Badge,
  BottomSheet,
  TransactionItem,
  Avatar,
  Spinner,
  Skeleton,
  Divider,
  Text,
  Spacer,
  colors,
  spacing,
  radii,
  fontSize,
  fontWeight,
  fontFamily,
  gradients,
  shadows,
  injectAnimations,
} from '../design-system';

// ─── Section wrapper ─────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: spacing[8] }}>
      <div style={{
        fontSize: fontSize.xs,
        fontWeight: fontWeight.extrabold,
        color: colors.primaryLight,
        fontFamily,
        letterSpacing: '1.5px',
        textTransform: 'uppercase',
        marginBottom: spacing[3],
      }}>
        {title}
      </div>
      {children}
    </div>
  );
}

function Row({ gap = 8, wrap = false, children }: { gap?: number; wrap?: boolean; children: React.ReactNode }) {
  return (
    <div style={{
      display: 'flex',
      gap,
      alignItems: 'center',
      flexWrap: wrap ? 'wrap' : undefined,
    }}>
      {children}
    </div>
  );
}

// ─── Color swatch ────────────────────────────────────────────────────────────

function Swatch({ name, value }: { name: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, width: 64 }}>
      <div style={{
        width: 48,
        height: 48,
        borderRadius: radii.md,
        background: value,
        border: `1px solid ${colors.border}`,
        boxShadow: shadows.sm,
      }} />
      <span style={{ fontSize: 9, color: colors.textSecondary, fontFamily, textAlign: 'center', lineHeight: 1.3 }}>
        {name}
      </span>
      <span style={{ fontSize: 8, color: colors.textMuted, fontFamily: "'SF Mono', monospace" }}>
        {value.length <= 9 ? value : ''}
      </span>
    </div>
  );
}

// ─── Main preview ────────────────────────────────────────────────────────────

export default function DesignPreview() {
  const [inputVal, setInputVal] = useState('');
  const [errorInput, setErrorInput] = useState('wrong address');
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => { injectAnimations(); }, []);

  return (
    <div className="ds-animate-page" style={{
      padding: spacing[4],
      paddingBottom: 120,
      maxWidth: 430,
      margin: '0 auto',
      fontFamily,
      color: colors.text,
      background: colors.background,
      minHeight: '100vh',
    }}>
      {/* Header */}
      <div style={{ textAlign: 'center', padding: `${spacing[6]}px 0 ${spacing[8]}px`, position: 'relative' }}>
        <GlowOrb color={colors.primaryLight} size={200} top={-80} right={-40} />
        <Text size="xs" weight="bold" color={colors.primaryLight} style={{ letterSpacing: 2, textTransform: 'uppercase' }}>
          Design System
        </Text>
        <Spacer size={2} />
        <Text size="2xl" weight="extrabold" style={{
          background: gradients.textPremium,
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          backgroundClip: 'text',
        } as any}>
          CryptoWallet UI
        </Text>
        <Spacer size={2} />
        <Text size="sm" color={colors.textSecondary}>
          Revolut / TG Wallet / Apple Wallet inspired
        </Text>
      </div>

      {/* ── TOKENS: Colors ── */}
      <Section title="Colors">
        <Row gap={8} wrap>
          <Swatch name="Background" value={colors.background} />
          <Swatch name="Surface" value={colors.surface} />
          <Swatch name="Surface 2" value={colors.surface2} />
          <Swatch name="Border" value={colors.border} />
          <Swatch name="Primary" value={colors.primary} />
          <Swatch name="Primary Lt" value={colors.primaryLight} />
          <Swatch name="Success" value={colors.success} />
          <Swatch name="Error" value={colors.error} />
          <Swatch name="Warning" value={colors.warning} />
          <Swatch name="Text" value={colors.text} />
          <Swatch name="Text 2" value={colors.textSecondary} />
          <Swatch name="Text 3" value={colors.textMuted} />
        </Row>
      </Section>

      {/* ── TOKENS: Typography ── */}
      <Section title="Typography">
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
          {(['2xl', 'xl', 'lg', 'md', 'sm', 'xs'] as const).map((size) => (
            <div key={size} style={{ display: 'flex', alignItems: 'baseline', gap: spacing[3] }}>
              <span style={{ width: 32, fontSize: 10, color: colors.textMuted, fontFamily }}>{size}</span>
              <span style={{ fontSize: fontSize[size], fontWeight: fontWeight.bold, fontFamily }}>
                Aa 0123 {fontSize[size]}px
              </span>
            </div>
          ))}
        </div>
      </Section>

      {/* ── TOKENS: Spacing ── */}
      <Section title="Spacing">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {([1, 2, 3, 4, 6, 8, 12] as const).map((k) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: spacing[3] }}>
              <span style={{ width: 28, fontSize: 10, color: colors.textMuted, textAlign: 'right' }}>{spacing[k]}px</span>
              <div style={{
                width: spacing[k],
                height: 12,
                background: colors.primaryLight,
                borderRadius: 2,
                opacity: 0.7,
              }} />
            </div>
          ))}
        </div>
      </Section>

      {/* ── TOKENS: Radii ── */}
      <Section title="Border Radius">
        <Row gap={12} wrap>
          {(Object.entries(radii) as [string, number][]).map(([name, val]) => (
            <div key={name} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{
                width: 48,
                height: 48,
                borderRadius: val,
                border: `2px solid ${colors.primaryLight}`,
                background: `${colors.primaryLight}10`,
              }} />
              <span style={{ fontSize: 9, color: colors.textSecondary }}>{name} / {val}px</span>
            </div>
          ))}
        </Row>
      </Section>

      <Divider />

      {/* ── COMPONENT: Button ── */}
      <Section title="Button">
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[3] }}>
          <Text size="xs" color={colors.textMuted}>Variants</Text>
          <Row gap={8} wrap>
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
          </Row>

          <Spacer size={2} />
          <Text size="xs" color={colors.textMuted}>Sizes</Text>
          <Row gap={8} wrap>
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
          </Row>

          <Spacer size={2} />
          <Text size="xs" color={colors.textMuted}>States</Text>
          <Row gap={8} wrap>
            <Button disabled>Disabled</Button>
            <Button loading>Loading</Button>
          </Row>

          <Spacer size={2} />
          <Text size="xs" color={colors.textMuted}>Full Width</Text>
          <Button fullWidth variant="primary" size="lg">
            Confirm Payment
          </Button>
          <Button fullWidth variant="secondary">Cancel</Button>
        </div>
      </Section>

      <Divider />

      {/* ── COMPONENT: Card ── */}
      <Section title="Card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[3] }}>
          <Text size="xs" color={colors.textMuted}>Default Card</Text>
          <Card>
            <Text size="sm" weight="bold">Total Balance</Text>
            <Spacer size={2} />
            <Text size="2xl" weight="extrabold">12,450.00 USDT</Text>
            <Spacer size={1} />
            <Text size="sm" color={colors.textSecondary}>~ 1,183,750 RUB</Text>
          </Card>

          <Text size="xs" color={colors.textMuted}>Glass Card with Glow Orbs</Text>
          <Card variant="glass" glow>
            <GlowOrb color={colors.primaryLight} size={100} top={-30} right={-20} />
            <GlowOrb color={colors.success} size={80} bottom={-20} left={10} delay={3} />
            <div style={{ position: 'relative', zIndex: 1 }}>
              <Text size="xs" weight="bold" color={colors.textSecondary} style={{ letterSpacing: 1, textTransform: 'uppercase' }}>
                Premium Wallet
              </Text>
              <Spacer size={2} />
              <Text size="2xl" weight="extrabold" style={{
                background: gradients.textPremium,
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              } as any}>
                8,200.00
              </Text>
              <Spacer size={1} />
              <Badge status="success" dot>Active</Badge>
            </div>
          </Card>
        </div>
      </Section>

      <Divider />

      {/* ── COMPONENT: Input ── */}
      <Section title="Input">
        <Input
          label="Wallet Address"
          placeholder="TRC-20 address..."
          value={inputVal}
          onChange={setInputVal}
          icon={<span>&#128279;</span>}
        />
        <Input
          label="Amount"
          placeholder="0.00"
          value="150.50"
          onChange={() => {}}
          type="number"
          icon={<span>&#128176;</span>}
        />
        <Input
          label="Invalid address"
          placeholder="Enter address"
          value={errorInput}
          onChange={setErrorInput}
          error="Invalid TRC-20 address format"
          icon={<span>&#9888;</span>}
        />
      </Section>

      <Divider />

      {/* ── COMPONENT: Badge ── */}
      <Section title="Badge">
        <Row gap={8} wrap>
          <Badge status="success" dot>Completed</Badge>
          <Badge status="pending" dot>Pending</Badge>
          <Badge status="error">Failed</Badge>
          <Badge status="warning">Review</Badge>
          <Badge status="info">Info</Badge>
          <Badge status="neutral">Draft</Badge>
        </Row>
        <Spacer size={2} />
        <Text size="xs" color={colors.textMuted}>Size: md</Text>
        <Spacer size={1} />
        <Row gap={8}>
          <Badge status="success" dot size="md">Confirmed</Badge>
          <Badge status="error" size="md">Rejected</Badge>
        </Row>
      </Section>

      <Divider />

      {/* ── COMPONENT: TransactionItem ── */}
      <Section title="Transaction Item">
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2] }}>
          <TransactionItem
            type="deposit"
            title="Deposit USDT"
            subtitle="12:34, 5 Mar"
            amount="500.00"
            fiatAmount="47,500 RUB"
            status="completed"
            statusLabel="Done"
          />
          <TransactionItem
            type="payment"
            title="Coffee Shop"
            subtitle="11:20, 5 Mar"
            amount="3.50"
            fiatAmount="332 RUB"
            status="completed"
            statusLabel="Done"
          />
          <TransactionItem
            type="payment"
            title="Transfer to Alex"
            subtitle="09:15, 5 Mar"
            amount="120.00"
            fiatAmount="11,400 RUB"
            status="pending"
            statusLabel="Processing"
          />
          <TransactionItem
            type="withdrawal"
            title="Bank Withdrawal"
            subtitle="Yesterday"
            amount="1,000.00"
            fiatAmount="95,000 RUB"
            status="failed"
            statusLabel="Failed"
          />
          <TransactionItem
            type="swap"
            title="USDT to TON"
            subtitle="3 Mar"
            amount="50.00"
            status="completed"
            statusLabel="Done"
          />
        </div>
      </Section>

      <Divider />

      {/* ── COMPONENT: Avatar ── */}
      <Section title="Avatar">
        <Row gap={12}>
          <Avatar name="Alice Smith" size={48} />
          <Avatar name="Bob Jones" size={48} />
          <Avatar name="CW" size={48} />
          <Avatar name="X" size={48} badge={
            <span style={{ fontSize: 12, lineHeight: 1 }}>&#9989;</span>
          } />
          <Avatar size={36} name="Small" />
          <Avatar size={56} name="Large" />
        </Row>
      </Section>

      <Divider />

      {/* ── COMPONENT: Spinner ── */}
      <Section title="Spinner / Loader">
        <Row gap={16}>
          <Spinner size={20} />
          <Spinner size={32} />
          <Spinner size={48} color={colors.success} />
          <Spinner size={48} color={colors.error} />
        </Row>
        <Spacer size={3} />
        <Text size="xs" color={colors.textMuted}>Skeleton Loading</Text>
        <Spacer size={2} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton height={48} radius={radii.md} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Skeleton width={48} height={48} radius={radii.md} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Skeleton height={14} width="60%" />
              <Skeleton height={10} width="40%" />
            </div>
            <Skeleton width={60} height={14} />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Skeleton width={48} height={48} radius={radii.md} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Skeleton height={14} width="70%" />
              <Skeleton height={10} width="30%" />
            </div>
            <Skeleton width={50} height={14} />
          </div>
        </div>
      </Section>

      <Divider />

      {/* ── COMPONENT: BottomSheet ── */}
      <Section title="Bottom Sheet">
        <Button variant="secondary" onClick={() => setSheetOpen(true)}>
          Open Bottom Sheet
        </Button>
        <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Transaction Details">
          <Card variant="glass">
            <Text size="xs" weight="bold" color={colors.textSecondary} style={{ textTransform: 'uppercase', letterSpacing: 1 }}>
              Amount
            </Text>
            <Spacer size={1} />
            <Text size="2xl" weight="extrabold">150.00 USDT</Text>
            <Spacer size={1} />
            <Text size="sm" color={colors.textSecondary}>~ 14,250 RUB</Text>
          </Card>
          <Spacer size={4} />
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0' }}>
            <Text size="sm" color={colors.textSecondary}>Status</Text>
            <Badge status="success" dot>Completed</Badge>
          </div>
          <Divider />
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0' }}>
            <Text size="sm" color={colors.textSecondary}>Network</Text>
            <Text size="sm" weight="semibold">TRON (TRC-20)</Text>
          </div>
          <Divider />
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0' }}>
            <Text size="sm" color={colors.textSecondary}>Fee</Text>
            <Text size="sm" weight="semibold">1.00 USDT</Text>
          </div>
          <Spacer size={6} />
          <Button fullWidth variant="primary" onClick={() => setSheetOpen(false)}>
            Close
          </Button>
        </BottomSheet>
      </Section>

      <Divider />

      {/* ── ANIMATIONS ── */}
      <Section title="Animations">
        <Text size="xs" color={colors.textMuted}>Page enter, fade-up stagger, scale pop, glow pulse</Text>
        <Spacer size={3} />
        <Row gap={8} wrap>
          <div className="ds-animate-fade-up ds-stagger" style={{ animationDelay: '0ms' }}>
            <Badge status="info">fade-up 0ms</Badge>
          </div>
          <div className="ds-animate-fade-up ds-stagger" style={{ animationDelay: '100ms' }}>
            <Badge status="info">fade-up 100ms</Badge>
          </div>
          <div className="ds-animate-fade-up ds-stagger" style={{ animationDelay: '200ms' }}>
            <Badge status="info">fade-up 200ms</Badge>
          </div>
          <div className="ds-animate-fade-up ds-stagger" style={{ animationDelay: '300ms' }}>
            <Badge status="info">fade-up 300ms</Badge>
          </div>
        </Row>
        <Spacer size={3} />
        <div className="ds-animate-glow" style={{
          display: 'inline-flex',
          padding: '12px 24px',
          borderRadius: radii.lg,
          background: gradients.primary,
        }}>
          <Text size="sm" weight="bold">Glow Pulse CTA</Text>
        </div>
      </Section>

      <Spacer size={12} />
      <div style={{ textAlign: 'center', paddingBottom: spacing[8] }}>
        <Text size="xs" color={colors.textMuted}>
          CryptoWallet Design System v1.0
        </Text>
      </div>
    </div>
  );
}
