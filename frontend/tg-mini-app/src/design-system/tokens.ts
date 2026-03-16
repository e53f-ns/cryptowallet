/* ============================================
   Design Tokens — CryptoWallet
   Single source of truth for colors, typography,
   spacing, radii, shadows.
   ============================================ */

// ── Colors ──────────────────────────────────
export const colors = {
  // Backgrounds
  bg: '#0A0A0F',
  bgSurface: '#13131A',
  bgElevated: '#1C1C28',
  bgOverlay: 'rgba(10, 10, 15, 0.85)',

  // Brand
  primary: '#27187E',
  primaryLight: '#3D2CA0',
  primaryGlow: 'rgba(39, 24, 126, 0.25)',

  // Accent (used for interactive elements)
  accent: '#6C63FF',
  accentLight: '#8B83FF',

  // Text
  textPrimary: '#F1F5F9',
  textSecondary: '#8E8E9A',
  textTertiary: '#55556A',
  textInverse: '#FFFFFF',

  // Semantic
  success: '#00C896',
  successBg: 'rgba(0, 200, 150, 0.10)',
  error: '#FF4D6A',
  errorBg: 'rgba(255, 77, 106, 0.10)',
  warning: '#FBBF24',
  warningBg: 'rgba(251, 191, 36, 0.10)',
  info: '#38BDF8',
  infoBg: 'rgba(56, 189, 248, 0.10)',

  // Borders / dividers
  border: 'rgba(255, 255, 255, 0.06)',
  borderActive: 'rgba(108, 99, 255, 0.4)',

  // Network-specific
  tron: '#26A17B',
  ton: '#0098EA',

  // Gradients (as CSS strings)
  gradientPrimary: 'linear-gradient(135deg, #27187E, #6C63FF)',
  gradientCard: 'linear-gradient(145deg, #1C1C28 0%, #13131A 100%)',
  gradientGlow: 'radial-gradient(circle at 50% 0%, rgba(39,24,126,0.20), transparent 70%)',
  gradientTron: 'linear-gradient(135deg, #26A17B, #1A7A5C)',
  gradientTon: 'linear-gradient(135deg, #0098EA, #0077BB)',
} as const;

// ── Typography ──────────────────────────────
export const typography = {
  fontFamily: "-apple-system, 'SF Pro Display', BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif",
  fontMono: "'SF Mono', 'Fira Code', 'Consolas', monospace",

  // Size scale
  size: {
    xs: '10px',
    sm: '12px',
    md: '14px',
    lg: '16px',
    xl: '18px',
    '2xl': '24px',
    '3xl': '32px',
    '4xl': '40px',
    hero: '48px',
  },

  // Weight
  weight: {
    normal: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
    black: 800,
  },

  // Line heights
  leading: {
    tight: 1.1,
    normal: 1.4,
    relaxed: 1.7,
  },

  // Letter spacing
  tracking: {
    tight: '-1px',
    normal: '0',
    wide: '0.5px',
    wider: '1px',
  },
} as const;

// ── Spacing ─────────────────────────────────
export const spacing = {
  xs: '4px',
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '20px',
  '2xl': '24px',
  '3xl': '32px',
  '4xl': '40px',
  '5xl': '48px',
  pagePadding: '20px',
  tabBarHeight: '72px',
  safeBottom: 'max(6px, env(safe-area-inset-bottom))',
} as const;

// ── Radii ───────────────────────────────────
export const radii = {
  xs: '6px',
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '20px',
  full: '9999px',
} as const;

// ── Shadows ─────────────────────────────────
export const shadows = {
  sm: '0 2px 8px rgba(0,0,0,0.2)',
  md: '0 4px 24px rgba(0,0,0,0.3)',
  lg: '0 8px 40px rgba(0,0,0,0.4)',
  glow: '0 0 20px rgba(39,24,126,0.3)',
  accentGlow: '0 4px 20px rgba(108,99,255,0.35)',
} as const;

// ── Z-index ─────────────────────────────────
export const zIndex = {
  base: 0,
  sticky: 10,
  overlay: 100,
  modal: 200,
  toast: 300,
} as const;
