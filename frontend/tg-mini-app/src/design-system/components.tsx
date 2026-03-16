/* ============================================
   Shared UI Components — CryptoWallet
   14 reusable building blocks
   ============================================ */

import { type ReactNode, type CSSProperties } from 'react';
import { colors, radii, spacing, shadows, typography } from './tokens';

// ── 1. Card ─────────────────────────────────
interface CardProps {
  children: ReactNode;
  gradient?: boolean;
  style?: CSSProperties;
  className?: string;
  onClick?: () => void;
}

export function Card({ children, gradient, style, className = '', onClick }: CardProps) {
  return (
    <div
      className={`ds-card ${className}`}
      onClick={onClick}
      style={{
        background: gradient ? colors.gradientCard : colors.bgSurface,
        border: `1px solid ${colors.border}`,
        borderRadius: radii.xl,
        padding: spacing['2xl'],
        boxShadow: shadows.md,
        position: 'relative',
        overflow: 'hidden',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// ── 2. Button ───────────────────────────────
interface ButtonProps {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  fullWidth?: boolean;
  disabled?: boolean;
  style?: CSSProperties;
  onClick?: () => void;
}

const buttonStyles: Record<string, CSSProperties> = {
  primary: {
    background: colors.gradientPrimary,
    color: colors.textInverse,
    boxShadow: shadows.accentGlow,
  },
  secondary: {
    background: colors.bgElevated,
    color: colors.textPrimary,
    border: `1px solid ${colors.border}`,
  },
  ghost: {
    background: 'transparent',
    color: colors.textSecondary,
  },
  danger: {
    background: colors.errorBg,
    color: colors.error,
    border: `1px solid rgba(255,77,106,0.2)`,
  },
};

export function Button({
  children,
  variant = 'primary',
  fullWidth,
  disabled,
  style,
  onClick,
}: ButtonProps) {
  return (
    <button
      className="ds-button"
      disabled={disabled}
      onClick={onClick}
      style={{
        padding: `${spacing.lg} ${spacing['2xl']}`,
        borderRadius: radii.lg,
        fontSize: typography.size.md,
        fontWeight: typography.weight.bold,
        fontFamily: typography.fontFamily,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        border: 'none',
        width: fullWidth ? '100%' : undefined,
        transition: 'all 0.2s ease',
        ...buttonStyles[variant],
        ...style,
      }}
    >
      {children}
    </button>
  );
}

// ── 3. IconCircle ───────────────────────────
interface IconCircleProps {
  children: ReactNode;
  bg?: string;
  color?: string;
  size?: number;
}

export function IconCircle({ children, bg = colors.primaryGlow, color = colors.accent, size = 48 }: IconCircleProps) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radii.md,
        background: bg,
        color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.45,
        fontWeight: typography.weight.bold,
        flexShrink: 0,
      }}
    >
      {children}
    </div>
  );
}

// ── 4. Badge ────────────────────────────────
interface BadgeProps {
  children: ReactNode;
  variant?: 'success' | 'warning' | 'error' | 'info' | 'neutral';
}

const badgeColors: Record<string, { bg: string; text: string }> = {
  success: { bg: colors.successBg, text: colors.success },
  warning: { bg: colors.warningBg, text: colors.warning },
  error: { bg: colors.errorBg, text: colors.error },
  info: { bg: colors.infoBg, text: colors.info },
  neutral: { bg: colors.bgElevated, text: colors.textSecondary },
};

export function Badge({ children, variant = 'neutral' }: BadgeProps) {
  const c = badgeColors[variant];
  return (
    <span
      style={{
        display: 'inline-block',
        padding: `${spacing.xs} ${spacing.md}`,
        borderRadius: radii.full,
        background: c.bg,
        color: c.text,
        fontSize: typography.size.xs,
        fontWeight: typography.weight.bold,
        letterSpacing: typography.tracking.wide,
      }}
    >
      {children}
    </span>
  );
}

// ── 5. ListRow ──────────────────────────────
interface ListRowProps {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onClick?: () => void;
}

export function ListRow({ icon, title, subtitle, right, onClick }: ListRowProps) {
  return (
    <div
      className="ds-list-row"
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: spacing.md,
        padding: `${spacing.lg} ${spacing.lg}`,
        background: colors.bgSurface,
        border: `1px solid ${colors.border}`,
        borderRadius: radii.lg,
        cursor: onClick ? 'pointer' : undefined,
        transition: 'all 0.15s ease',
        marginBottom: spacing.sm,
      }}
    >
      {icon}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: typography.size.md, fontWeight: typography.weight.semibold, color: colors.textPrimary }}>{title}</div>
        {subtitle && <div style={{ fontSize: typography.size.sm, color: colors.textSecondary, marginTop: '2px' }}>{subtitle}</div>}
      </div>
      {right}
    </div>
  );
}

// ── 6. SectionHeader ────────────────────────
interface SectionHeaderProps {
  title: string;
  action?: string;
  onAction?: () => void;
}

export function SectionHeader({ title, action, onAction }: SectionHeaderProps) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
      <h2 style={{ fontSize: typography.size.lg, fontWeight: typography.weight.bold, color: colors.textPrimary }}>{title}</h2>
      {action && (
        <button
          onClick={onAction}
          style={{
            background: 'none',
            border: 'none',
            color: colors.accent,
            fontSize: typography.size.sm,
            fontWeight: typography.weight.semibold,
            cursor: 'pointer',
            padding: `${spacing.xs} ${spacing.sm}`,
          }}
        >
          {action}
        </button>
      )}
    </div>
  );
}

// ── 7. Chip ─────────────────────────────────
interface ChipProps {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
}

export function Chip({ children, active, onClick }: ChipProps) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: `${spacing.sm} ${spacing.lg}`,
        background: active ? 'rgba(108,99,255,0.12)' : colors.bgSurface,
        border: `1px solid ${active ? colors.borderActive : colors.border}`,
        borderRadius: radii.full,
        color: active ? colors.accent : colors.textSecondary,
        fontSize: typography.size.sm,
        fontWeight: typography.weight.semibold,
        cursor: 'pointer',
        whiteSpace: 'nowrap' as const,
        transition: 'all 0.2s',
      }}
    >
      {children}
    </button>
  );
}

// ── 8. Divider ──────────────────────────────
export function Divider({ style }: { style?: CSSProperties }) {
  return (
    <div
      style={{
        height: 1,
        background: `linear-gradient(90deg, transparent, ${colors.border}, transparent)`,
        margin: `${spacing.lg} 0`,
        ...style,
      }}
    />
  );
}

// ── 9. BottomSheet overlay ──────────────────
interface OverlayProps {
  children: ReactNode;
  visible: boolean;
  onClose?: () => void;
}

export function Overlay({ children, visible, onClose }: OverlayProps) {
  if (!visible) return null;
  return (
    <div
      className="ds-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        background: 'rgba(0,0,0,0.6)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: spacing.xl,
        animation: 'fadeIn 0.2s ease',
      }}
    >
      <div onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

// ── 10. Skeleton ────────────────────────────
interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  borderRadius?: string;
}

export function Skeleton({ width = '100%', height = 20, borderRadius = radii.md }: SkeletonProps) {
  return (
    <div
      className="skeleton"
      style={{ width, height, borderRadius }}
    />
  );
}

// ── 11. EmptyState ──────────────────────────
interface EmptyStateProps {
  icon: string;
  title: string;
  subtitle?: string;
}

export function EmptyState({ icon, title, subtitle }: EmptyStateProps) {
  return (
    <div style={{ textAlign: 'center', padding: `${spacing['4xl']} ${spacing.lg}` }}>
      <div
        style={{
          width: 64,
          height: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: colors.bgSurface,
          border: `1px solid ${colors.border}`,
          borderRadius: radii.xl,
          fontSize: 28,
          margin: '0 auto 16px',
        }}
      >
        {icon}
      </div>
      <p style={{ color: colors.textSecondary, fontSize: typography.size.md, fontWeight: typography.weight.semibold }}>{title}</p>
      {subtitle && <p style={{ color: colors.textTertiary, fontSize: typography.size.sm, marginTop: '4px' }}>{subtitle}</p>}
    </div>
  );
}

// ── 12. PinDot row ──────────────────────────
interface PinDotsProps {
  length: number;
  filled: number;
}

export function PinDots({ length, filled }: PinDotsProps) {
  return (
    <div style={{ display: 'flex', gap: spacing.xl, justifyContent: 'center', margin: `${spacing['3xl']} 0` }}>
      {Array.from({ length }, (_, i) => (
        <div
          key={i}
          className={i < filled ? 'pin-dot filled' : 'pin-dot'}
        />
      ))}
    </div>
  );
}

// ── 13. Timer pill ──────────────────────────
interface TimerPillProps {
  seconds: number;
}

export function TimerPill({ seconds }: TimerPillProps) {
  const isWarning = seconds <= 10;
  return (
    <div className={`timer ${isWarning ? 'warning' : ''}`}>
      Курс зафиксирован: {seconds} сек
    </div>
  );
}

// ── 14. InfoRow ─────────────────────────────
interface InfoRowProps {
  label: string;
  value: string;
  bold?: boolean;
}

export function InfoRow({ label, value, bold }: InfoRowProps) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        padding: `${spacing.sm} 0`,
        fontSize: typography.size.sm,
        color: bold ? colors.textPrimary : colors.textSecondary,
        fontWeight: bold ? typography.weight.bold : typography.weight.normal,
        borderTop: bold ? `1px solid ${colors.border}` : undefined,
        paddingTop: bold ? spacing.lg : undefined,
        marginTop: bold ? spacing.sm : undefined,
      }}
    >
      <span>{label}</span>
      <span style={{ fontWeight: typography.weight.bold, color: bold ? colors.textPrimary : colors.textPrimary }}>{value}</span>
    </div>
  );
}
