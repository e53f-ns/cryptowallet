/* ============================================
   Animation Tokens — CryptoWallet
   CSS keyframe names + timing presets
   ============================================ */

// ── Keyframes (applied via global.css) ──────
export const keyframes = {
  fadeInUp: 'fadeInUp',
  fadeIn: 'fadeIn',
  pageIn: 'pageIn',
  pulse: 'pulse',
  shimmer: 'shimmer',
  orbFloat: 'orbFloat',
  scanLine: 'scanLineMove',
  successPop: 'successPop',
  slideUp: 'slideUp',
  slideDown: 'slideDown',
} as const;

// ── Timing presets ──────────────────────────
export const timing = {
  fast: '150ms',
  normal: '250ms',
  slow: '400ms',
  spring: '500ms',
} as const;

// ── Easing curves ───────────────────────────
export const easing = {
  default: 'cubic-bezier(0.16, 1, 0.3, 1)',
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  easeOut: 'cubic-bezier(0.0, 0, 0.2, 1)',
  easeIn: 'cubic-bezier(0.4, 0, 1, 1)',
  linear: 'linear',
} as const;

// ── Helpers ─────────────────────────────────

/** Build a staggered animation-delay style for list items */
export function staggerDelay(index: number, baseMs = 60, offsetMs = 0): React.CSSProperties {
  return { animationDelay: `${offsetMs + index * baseMs}ms` };
}

/** Combine animation name + duration + easing into a CSS value */
export function anim(
  name: string,
  duration: string = timing.spring,
  ease: string = easing.default,
): string {
  return `${name} ${duration} ${ease} forwards`;
}
