/**
 * CryptoWallet Design System — Components
 *
 * Premium dark UI components for TG Mini App & PWA.
 * Referencing: Revolut, TG Wallet, Apple Wallet.
 *
 * Every component uses inline styles derived from tokens
 * so the design system is fully self-contained.
 */

import React, {
  type CSSProperties,
  type ReactNode,
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import {
  colors,
  spacing,
  radii,
  shadows,
  glass,
  gradients,
  fontFamily,
  fontFamilyMono,
  fontSize,
  fontWeight,
} from './tokens';
import { transition, easing, duration } from './animations';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

function merge(...styles: (CSSProperties | undefined)[]): CSSProperties {
  return Object.assign({}, ...styles.filter(Boolean));
}

// ═══════════════════════════════════════════════════════════════════════════════
// BUTTON
// ═══════════════════════════════════════════════════════════════════════════════

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
  onClick?: () => void;
  style?: CSSProperties;
}

const buttonSizes: Record<ButtonSize, CSSProperties> = {
  sm: { padding: '8px 16px', fontSize: fontSize.sm, borderRadius: radii.sm, minHeight: 36 },
  md: { padding: '12px 24px', fontSize: fontSize.md, borderRadius: radii.md, minHeight: 44 },
  lg: { padding: '16px 32px', fontSize: fontSize.lg, borderRadius: radii.lg, minHeight: 52 },
};

const buttonBase: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: spacing[2],
  fontFamily,
  fontWeight: fontWeight.bold,
  border: 'none',
  cursor: 'pointer',
  transition: transition.fast,
  WebkitTapHighlightColor: 'transparent',
  userSelect: 'none',
  position: 'relative',
  overflow: 'hidden',
  letterSpacing: '-0.2px',
};

const buttonVariants: Record<ButtonVariant, CSSProperties> = {
  primary: {
    background: gradients.primary,
    color: colors.white,
    boxShadow: shadows.button,
  },
  secondary: {
    background: colors.surface2,
    color: colors.text,
    border: `1px solid ${colors.border}`,
    boxShadow: 'none',
  },
  ghost: {
    background: 'transparent',
    color: colors.textSecondary,
    boxShadow: 'none',
  },
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  fullWidth = false,
  icon,
  onClick,
  style,
}: ButtonProps) {
  const [pressed, setPressed] = useState(false);

  const s = merge(
    buttonBase,
    buttonSizes[size],
    buttonVariants[variant],
    fullWidth ? { width: '100%' } : undefined,
    pressed ? { transform: 'scale(0.97)' } : { transform: 'scale(1)' },
    (disabled || loading) ? { opacity: 0.45, pointerEvents: 'none' as const } : undefined,
    style,
  );

  return (
    <button
      style={s}
      disabled={disabled || loading}
      onClick={onClick}
      onTouchStart={() => setPressed(true)}
      onTouchEnd={() => setPressed(false)}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => setPressed(false)}
    >
      {loading ? <Spinner size={16} /> : icon}
      {children}
    </button>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// CARD
// ═══════════════════════════════════════════════════════════════════════════════

interface CardProps {
  children: ReactNode;
  variant?: 'default' | 'glass';
  glow?: boolean;
  padding?: keyof typeof spacing;
  style?: CSSProperties;
  onClick?: () => void;
}

export function Card({
  children,
  variant = 'default',
  glow = false,
  padding = 4,
  style,
  onClick,
}: CardProps) {
  const [pressed, setPressed] = useState(false);
  const isGlass = variant === 'glass';

  const s = merge(
    {
      background: isGlass ? glass.background : gradients.surface,
      backdropFilter: isGlass ? glass.blur : undefined,
      WebkitBackdropFilter: isGlass ? glass.blur : undefined,
      border: `1px solid ${isGlass ? 'rgba(255,255,255,0.06)' : colors.border}`,
      borderRadius: radii.xl,
      padding: spacing[padding],
      boxShadow: glow ? shadows.glow : shadows.md,
      position: 'relative' as const,
      overflow: 'hidden' as const,
      transition: transition.fast,
      transform: pressed ? 'scale(0.98)' : 'scale(1)',
    },
    onClick ? { cursor: 'pointer' } : undefined,
    style,
  );

  return (
    <div
      style={s}
      onClick={onClick}
      onTouchStart={onClick ? () => setPressed(true) : undefined}
      onTouchEnd={onClick ? () => setPressed(false) : undefined}
      onMouseDown={onClick ? () => setPressed(true) : undefined}
      onMouseUp={onClick ? () => setPressed(false) : undefined}
      onMouseLeave={onClick ? () => setPressed(false) : undefined}
    >
      {children}
    </div>
  );
}

/** Decorative glow orb for premium cards */
export function GlowOrb({ color = colors.primaryLight, size = 120, top, right, bottom, left, delay = 0 }: {
  color?: string; size?: number; top?: number; right?: number; bottom?: number; left?: number; delay?: number;
}) {
  return (
    <div style={{
      position: 'absolute',
      width: size,
      height: size,
      borderRadius: '50%',
      background: `radial-gradient(circle, ${color}30, transparent 70%)`,
      filter: 'blur(40px)',
      pointerEvents: 'none',
      top, right, bottom, left,
      animation: `ds-orb-float ${8 + delay}s ease-in-out infinite`,
      animationDelay: `${delay}s`,
    }} />
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// INPUT
// ═══════════════════════════════════════════════════════════════════════════════

interface InputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  icon?: ReactNode;
  type?: string;
  disabled?: boolean;
  style?: CSSProperties;
}

export function Input({
  value,
  onChange,
  placeholder,
  label,
  error,
  icon,
  type = 'text',
  disabled = false,
  style,
}: InputProps) {
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? colors.error
    : focused
      ? colors.primaryLight
      : colors.border;

  return (
    <div style={{ marginBottom: spacing[4], ...style }}>
      {label && (
        <label style={{
          display: 'block',
          fontSize: fontSize.xs,
          fontWeight: fontWeight.semibold,
          color: colors.textSecondary,
          marginBottom: spacing[1],
          fontFamily,
          letterSpacing: '0.3px',
          textTransform: 'uppercase' as const,
        }}>
          {label}
        </label>
      )}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: spacing[2],
        padding: `${spacing[3]}px ${spacing[4]}px`,
        background: colors.surface,
        border: `1.5px solid ${borderColor}`,
        borderRadius: radii.md,
        transition: transition.fast,
        boxShadow: focused ? `0 0 0 3px ${colors.glow}` : 'none',
      }}>
        {icon && (
          <span style={{ color: colors.textMuted, fontSize: fontSize.lg, flexShrink: 0, display: 'flex' }}>
            {icon}
          </span>
        )}
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            flex: 1,
            background: 'none',
            border: 'none',
            outline: 'none',
            color: colors.text,
            fontSize: fontSize.md,
            fontFamily,
            fontWeight: fontWeight.medium,
          }}
        />
      </div>
      {error && (
        <div style={{
          fontSize: fontSize.xs,
          color: colors.error,
          marginTop: spacing[1],
          fontFamily,
          fontWeight: fontWeight.medium,
        }}>
          {error}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// BADGE
// ═══════════════════════════════════════════════════════════════════════════════

export type BadgeStatus = 'success' | 'error' | 'warning' | 'pending' | 'info' | 'neutral';

interface BadgeProps {
  children: ReactNode;
  status?: BadgeStatus;
  dot?: boolean;
  size?: 'sm' | 'md';
  style?: CSSProperties;
}

const badgeColors: Record<BadgeStatus, { bg: string; text: string; dot: string }> = {
  success:  { bg: colors.successBg, text: colors.success, dot: colors.success },
  error:    { bg: colors.errorBg,   text: colors.error,   dot: colors.error },
  warning:  { bg: colors.warningBg, text: colors.warning,  dot: colors.warning },
  pending:  { bg: colors.warningBg, text: colors.warning,  dot: colors.warning },
  info:     { bg: `${colors.primaryLight}15`, text: colors.primaryLight, dot: colors.primaryLight },
  neutral:  { bg: `${colors.textMuted}20`, text: colors.textSecondary, dot: colors.textSecondary },
};

export function Badge({ children, status = 'neutral', dot = false, size = 'sm', style }: BadgeProps) {
  const c = badgeColors[status];
  const isSm = size === 'sm';

  return (
    <span style={merge(
      {
        display: 'inline-flex',
        alignItems: 'center',
        gap: spacing[1],
        padding: isSm ? '3px 8px' : '5px 12px',
        borderRadius: radii.full,
        fontSize: isSm ? fontSize.xs - 1 : fontSize.xs,
        fontWeight: fontWeight.bold,
        fontFamily,
        color: c.text,
        background: c.bg,
        letterSpacing: '0.3px',
        lineHeight: 1,
        whiteSpace: 'nowrap' as const,
      },
      style,
    )}>
      {dot && (
        <span style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: c.dot,
          animation: status === 'pending' ? 'ds-pulse 2s infinite' : undefined,
          flexShrink: 0,
        }} />
      )}
      {children}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// BOTTOM SHEET
// ═══════════════════════════════════════════════════════════════════════════════

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  snapPoints?: number[];   // percentage heights, e.g. [50, 90]
}

export function BottomSheet({ open, onClose, children, title }: BottomSheetProps) {
  const [visible, setVisible] = useState(false);
  const [animating, setAnimating] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const startY = useRef(0);
  const currentY = useRef(0);

  useEffect(() => {
    if (open) {
      setVisible(true);
      setAnimating(true);
      requestAnimationFrame(() => setAnimating(false));
    } else if (visible) {
      setAnimating(true);
      const timer = setTimeout(() => { setVisible(false); setAnimating(false); }, duration.page);
      return () => clearTimeout(timer);
    }
  }, [open]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    startY.current = e.touches[0].clientY;
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    currentY.current = e.touches[0].clientY;
    const dy = currentY.current - startY.current;
    if (dy > 0 && sheetRef.current) {
      sheetRef.current.style.transform = `translateY(${dy}px)`;
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    const dy = currentY.current - startY.current;
    if (sheetRef.current) {
      sheetRef.current.style.transform = '';
    }
    if (dy > 100) onClose();
  }, [onClose]);

  if (!visible) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      {/* Overlay */}
      <div
        onClick={onClose}
        style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.60)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          opacity: open && !animating ? 1 : 0,
          transition: `opacity ${duration.page}ms ease`,
        }}
      />

      {/* Sheet */}
      <div
        ref={sheetRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 430,
          maxHeight: '90vh',
          background: colors.surface,
          borderTopLeftRadius: radii.xl,
          borderTopRightRadius: radii.xl,
          boxShadow: shadows.lg,
          overflow: 'hidden',
          transform: open && !animating ? 'translateY(0)' : 'translateY(100%)',
          transition: `transform ${duration.page}ms ${easing.default}`,
          paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
        }}
      >
        {/* Handle */}
        <div style={{
          display: 'flex',
          justifyContent: 'center',
          padding: `${spacing[3]}px 0 ${spacing[2]}px`,
        }}>
          <div style={{
            width: 36,
            height: 4,
            borderRadius: radii.full,
            background: colors.border,
          }} />
        </div>

        {/* Title */}
        {title && (
          <div style={{
            padding: `0 ${spacing[6]}px ${spacing[4]}px`,
            fontSize: fontSize.lg,
            fontWeight: fontWeight.bold,
            fontFamily,
            color: colors.text,
            textAlign: 'center',
          }}>
            {title}
          </div>
        )}

        {/* Content */}
        <div style={{
          padding: `0 ${spacing[6]}px ${spacing[4]}px`,
          overflowY: 'auto',
          maxHeight: 'calc(90vh - 80px)',
          WebkitOverflowScrolling: 'touch',
        }}>
          {children}
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// TRANSACTION ITEM
// ═══════════════════════════════════════════════════════════════════════════════

interface TransactionItemProps {
  type: 'deposit' | 'payment' | 'withdrawal' | 'swap';
  title: string;
  subtitle?: string;
  amount: string;
  fiatAmount?: string;
  status: 'completed' | 'pending' | 'failed' | 'processing';
  statusLabel?: string;
  icon?: ReactNode;
  onClick?: () => void;
  style?: CSSProperties;
}

const txIcons: Record<string, { emoji: string; bg: string; color: string }> = {
  deposit:    { emoji: '\u2193', bg: colors.successBg, color: colors.success },
  payment:    { emoji: '\u25CE', bg: `${colors.primaryLight}15`, color: colors.primaryLight },
  withdrawal: { emoji: '\u2191', bg: colors.errorBg, color: colors.error },
  swap:       { emoji: '\u21C4', bg: colors.warningBg, color: colors.warning },
};

const txStatusColor: Record<string, string> = {
  completed:  colors.success,
  pending:    colors.warning,
  failed:     colors.error,
  processing: colors.warning,
};

export function TransactionItem({
  type,
  title,
  subtitle,
  amount,
  fiatAmount,
  status,
  statusLabel,
  icon,
  onClick,
  style,
}: TransactionItemProps) {
  const [pressed, setPressed] = useState(false);
  const meta = txIcons[type] || txIcons.payment;
  const isPositive = type === 'deposit';

  return (
    <div
      onClick={onClick}
      onTouchStart={() => setPressed(true)}
      onTouchEnd={() => setPressed(false)}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => setPressed(false)}
      style={merge(
        {
          display: 'flex',
          alignItems: 'center',
          gap: spacing[3],
          padding: `${spacing[3]}px ${spacing[4]}px`,
          background: colors.surface,
          border: `1px solid ${colors.border}`,
          borderRadius: radii.lg,
          transition: transition.fast,
          transform: pressed ? 'scale(0.98)' : 'scale(1)',
          cursor: onClick ? 'pointer' : 'default',
        },
        style,
      )}
    >
      {/* Icon */}
      <div style={{
        width: 44,
        height: 44,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radii.md,
        background: meta.bg,
        color: meta.color,
        fontSize: 20,
        fontWeight: fontWeight.bold,
        flexShrink: 0,
      }}>
        {icon || meta.emoji}
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontSize: fontSize.sm + 1,
          fontWeight: fontWeight.semibold,
          color: colors.text,
          fontFamily,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {title}
        </div>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: spacing[1] + 2,
          marginTop: 3,
          fontSize: fontSize.xs,
          color: colors.textSecondary,
          fontFamily,
        }}>
          {subtitle && <span>{subtitle}</span>}
          <span style={{
            width: 5,
            height: 5,
            borderRadius: '50%',
            background: txStatusColor[status],
            flexShrink: 0,
            animation: status === 'pending' || status === 'processing' ? 'ds-pulse 2s infinite' : undefined,
          }} />
          <span>{statusLabel || status}</span>
        </div>
      </div>

      {/* Amount */}
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{
          fontSize: fontSize.md,
          fontWeight: fontWeight.bold,
          fontVariantNumeric: 'tabular-nums',
          color: isPositive ? colors.success : colors.text,
          fontFamily,
        }}>
          {isPositive ? '+' : '\u2212'}{amount}
        </div>
        {fiatAmount && (
          <div style={{
            fontSize: fontSize.xs,
            color: colors.textSecondary,
            marginTop: 2,
            fontVariantNumeric: 'tabular-nums',
          }}>
            {fiatAmount}
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// AVATAR
// ═══════════════════════════════════════════════════════════════════════════════

interface AvatarProps {
  src?: string;
  name?: string;
  size?: number;
  badge?: ReactNode;
  style?: CSSProperties;
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function hashColor(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 50%, 35%)`;
}

export function Avatar({ src, name = '?', size = 40, badge, style }: AvatarProps) {
  return (
    <div style={merge(
      {
        position: 'relative' as const,
        width: size,
        height: size,
        borderRadius: '50%',
        flexShrink: 0,
        overflow: 'hidden' as const,
      },
      style,
    )}>
      {src ? (
        <img
          src={src}
          alt={name}
          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
        />
      ) : (
        <div style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: `linear-gradient(135deg, ${hashColor(name)}, ${hashColor(name + '2')})`,
          color: colors.white,
          fontSize: size * 0.38,
          fontWeight: fontWeight.bold,
          fontFamily,
          letterSpacing: '0.5px',
        }}>
          {getInitials(name)}
        </div>
      )}
      {badge && (
        <div style={{
          position: 'absolute',
          bottom: -1,
          right: -1,
          background: colors.surface,
          borderRadius: '50%',
          padding: 2,
          lineHeight: 1,
        }}>
          {badge}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SPINNER / LOADER
// ═══════════════════════════════════════════════════════════════════════════════

interface SpinnerProps {
  size?: number;
  color?: string;
  style?: CSSProperties;
}

const spinKeyframesInjected = { current: false };
function ensureSpinKeyframes() {
  if (spinKeyframesInjected.current) return;
  if (typeof document === 'undefined') return;
  const id = 'ds-spin-keyframes';
  if (document.getElementById(id)) { spinKeyframesInjected.current = true; return; }
  const tag = document.createElement('style');
  tag.id = id;
  tag.textContent = '@keyframes ds-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}';
  document.head.appendChild(tag);
  spinKeyframesInjected.current = true;
}

export function Spinner({ size = 24, color = colors.primaryLight, style }: SpinnerProps) {
  ensureSpinKeyframes();
  const strokeWidth = Math.max(2, size / 10);
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={merge({ animation: 'ds-spin 800ms linear infinite' }, style)}
    >
      {/* Track */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={`${color}20`}
        strokeWidth={strokeWidth}
      />
      {/* Arc */}
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * 0.7}
        style={{ transformOrigin: 'center' }}
      />
    </svg>
  );
}

/** Full-screen loading overlay */
export function LoadingOverlay({ text }: { text?: string }) {
  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 250,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing[4],
      background: 'rgba(10, 10, 15, 0.85)',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
    }}>
      <Spinner size={48} />
      {text && (
        <div style={{
          fontSize: fontSize.sm,
          color: colors.textSecondary,
          fontFamily,
          fontWeight: fontWeight.medium,
        }}>
          {text}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SKELETON
// ═══════════════════════════════════════════════════════════════════════════════

interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  radius?: number;
  style?: CSSProperties;
}

export function Skeleton({ width = '100%', height = 20, radius = radii.md, style }: SkeletonProps) {
  return (
    <div
      className="ds-animate-shimmer"
      style={merge(
        {
          width,
          height,
          borderRadius: radius,
          background: `linear-gradient(90deg, ${colors.surface} 25%, ${colors.surface2} 50%, ${colors.surface} 75%)`,
          backgroundSize: '200% 100%',
        },
        style,
      )}
    />
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// DIVIDER
// ═══════════════════════════════════════════════════════════════════════════════

export function Divider({ style }: { style?: CSSProperties }) {
  return (
    <div style={merge({
      height: 1,
      background: `linear-gradient(90deg, transparent, ${colors.border}, transparent)`,
      margin: `${spacing[4]}px 0`,
    }, style)} />
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// TEXT helpers
// ═══════════════════════════════════════════════════════════════════════════════

interface TextProps {
  children: ReactNode;
  size?: keyof typeof fontSize;
  weight?: keyof typeof fontWeight;
  color?: string;
  mono?: boolean;
  align?: CSSProperties['textAlign'];
  style?: CSSProperties;
}

export function Text({
  children,
  size = 'md',
  weight = 'regular',
  color: c = colors.text,
  mono = false,
  align,
  style,
}: TextProps) {
  return (
    <span style={merge(
      {
        fontSize: fontSize[size],
        fontWeight: fontWeight[weight],
        color: c,
        fontFamily: mono ? fontFamilyMono : fontFamily,
        textAlign: align,
        display: align ? 'block' : undefined,
      },
      style,
    )}>
      {children}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SPACER
// ═══════════════════════════════════════════════════════════════════════════════

export function Spacer({ size: s = 4 }: { size?: keyof typeof spacing }) {
  return <div style={{ height: spacing[s] }} />;
}
