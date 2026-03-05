/**
 * CryptoWallet Design System — Tokens
 *
 * Premium dark theme inspired by Revolut, TG Wallet, Apple Wallet.
 * All primitive values live here: colors, typography, spacing, radii, shadows.
 */

// ─── Colors ──────────────────────────────────────────────────────────────────

export const colors = {
  background:    '#0A0A0F',
  surface:       '#13131A',
  surface2:      '#1C1C27',
  border:        '#2A2A3A',

  primary:       '#27187E',
  primaryLight:  '#3D2BA8',
  glow:          '#27187E40',

  success:       '#00C896',
  successBg:     'rgba(0, 200, 150, 0.10)',
  error:         '#FF4D6A',
  errorBg:       'rgba(255, 77, 106, 0.10)',
  warning:       '#FFB800',
  warningBg:     'rgba(255, 184, 0, 0.10)',

  text:          '#FFFFFF',
  textSecondary: '#8888AA',
  textMuted:     '#4A4A6A',

  white:         '#FFFFFF',
  black:         '#000000',
  transparent:   'transparent',
} as const;

// ─── Typography ──────────────────────────────────────────────────────────────

export const fontFamily =
  "'Inter', -apple-system, 'SF Pro Display', BlinkMacSystemFont, 'Segoe UI', sans-serif";

export const fontFamilyMono =
  "'SF Mono', 'Fira Code', 'JetBrains Mono', monospace";

export const fontSize = {
  xs:  11,
  sm:  13,
  md:  15,
  lg:  18,
  xl:  22,
  '2xl': 32,
} as const;

export const fontWeight = {
  regular:   400,
  medium:    500,
  semibold:  600,
  bold:      700,
  extrabold: 800,
} as const;

export const lineHeight = {
  tight:  1.2,
  normal: 1.5,
  relaxed: 1.7,
} as const;

// ─── Spacing ─────────────────────────────────────────────────────────────────

export const spacing = {
  0:  0,
  1:  4,
  2:  8,
  3:  12,
  4:  16,
  6:  24,
  8:  32,
  12: 48,
} as const;

// ─── Border Radius ───────────────────────────────────────────────────────────

export const radii = {
  sm:   8,
  md:   12,
  lg:   16,
  xl:   20,
  full: 9999,
} as const;

// ─── Shadows & Glassmorphism ─────────────────────────────────────────────────

export const shadows = {
  sm:   '0 2px 8px rgba(0, 0, 0, 0.25)',
  md:   '0 4px 24px rgba(0, 0, 0, 0.30)',
  lg:   '0 8px 40px rgba(0, 0, 0, 0.40)',
  glow: `0 0 24px ${colors.glow}`,
  glowLg: `0 0 48px ${colors.glow}, 0 0 96px rgba(39, 24, 126, 0.15)`,
  button: `0 4px 16px rgba(39, 24, 126, 0.40)`,
} as const;

export const glass = {
  background: 'rgba(19, 19, 26, 0.70)',
  backgroundLight: 'rgba(28, 28, 39, 0.50)',
  blur: 'blur(20px) saturate(180%)',
  border: '1px solid rgba(255, 255, 255, 0.06)',
} as const;

// ─── Gradients ───────────────────────────────────────────────────────────────

export const gradients = {
  primary: `linear-gradient(135deg, ${colors.primary}, ${colors.primaryLight})`,
  surface: `linear-gradient(145deg, ${colors.surface2} 0%, ${colors.surface} 100%)`,
  glowRadial: `radial-gradient(circle at 50% 0%, ${colors.glow}, transparent 70%)`,
  shimmer: `linear-gradient(90deg, ${colors.surface} 25%, ${colors.surface2} 50%, ${colors.surface} 75%)`,
  textPremium: `linear-gradient(135deg, #FFFFFF, #8888AA)`,
} as const;

// ─── Z-Index ─────────────────────────────────────────────────────────────────

export const zIndex = {
  base: 0,
  content: 1,
  sticky: 10,
  overlay: 100,
  modal: 200,
  toast: 300,
} as const;

// ─── Breakpoints (for PWA) ───────────────────────────────────────────────────

export const breakpoints = {
  mobile: 430,
  tablet: 768,
} as const;

// ─── TG Mini App safe area helper ────────────────────────────────────────────

export const safeArea = {
  bottom: 'max(8px, env(safe-area-inset-bottom))',
  top: 'max(0px, env(safe-area-inset-top))',
} as const;

// ─── CSS Custom Properties (inject into :root) ──────────────────────────────

export const cssVariables = `
:root {
  /* Colors */
  --ds-bg: ${colors.background};
  --ds-surface: ${colors.surface};
  --ds-surface2: ${colors.surface2};
  --ds-border: ${colors.border};
  --ds-primary: ${colors.primary};
  --ds-primary-light: ${colors.primaryLight};
  --ds-glow: ${colors.glow};
  --ds-success: ${colors.success};
  --ds-success-bg: ${colors.successBg};
  --ds-error: ${colors.error};
  --ds-error-bg: ${colors.errorBg};
  --ds-warning: ${colors.warning};
  --ds-warning-bg: ${colors.warningBg};
  --ds-text: ${colors.text};
  --ds-text2: ${colors.textSecondary};
  --ds-text3: ${colors.textMuted};

  /* Typography */
  --ds-font: ${fontFamily};
  --ds-font-mono: ${fontFamilyMono};

  /* Gradients */
  --ds-grad-primary: ${gradients.primary};
  --ds-grad-surface: ${gradients.surface};

  /* Shadows */
  --ds-shadow-sm: ${shadows.sm};
  --ds-shadow-md: ${shadows.md};
  --ds-shadow-lg: ${shadows.lg};
  --ds-shadow-glow: ${shadows.glow};

  /* Glass */
  --ds-glass-bg: ${glass.background};
  --ds-glass-blur: ${glass.blur};

  /* Radii */
  --ds-radius-sm: ${radii.sm}px;
  --ds-radius-md: ${radii.md}px;
  --ds-radius-lg: ${radii.lg}px;
  --ds-radius-xl: ${radii.xl}px;
  --ds-radius-full: ${radii.full}px;

  /* TG overrides (fallback to our tokens) */
  --tg-theme-bg-color: ${colors.background};
  --tg-theme-secondary-bg-color: ${colors.surface};
  --tg-theme-text-color: ${colors.text};
  --tg-theme-hint-color: ${colors.textSecondary};
  --tg-theme-button-color: ${colors.primary};
  --tg-theme-button-text-color: ${colors.text};
}
`;
