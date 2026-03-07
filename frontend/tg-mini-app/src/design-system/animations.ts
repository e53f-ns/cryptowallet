/**
 * CryptoWallet Design System — Animations
 *
 * Keyframe definitions and transition presets.
 * Injected as a <style> tag via injectAnimations().
 */

export const duration = {
  fast:   150,
  normal: 250,
  slow:   400,
  page:   350,
} as const;

export const easing = {
  default:  'cubic-bezier(0.16, 1, 0.3, 1)',   // smooth ease-out
  bounce:   'cubic-bezier(0.34, 1.56, 0.64, 1)', // overshoot
  spring:   'cubic-bezier(0.22, 1.0, 0.36, 1)',
  linear:   'linear',
} as const;

export const transition = {
  fast:   `all ${duration.fast}ms ${easing.default}`,
  normal: `all ${duration.normal}ms ${easing.default}`,
  slow:   `all ${duration.slow}ms ${easing.default}`,
  bounce: `all ${duration.normal}ms ${easing.bounce}`,
  spring: `transform ${duration.normal}ms ${easing.spring}`,
} as const;

// ─── CSS Keyframes ───────────────────────────────────────────────────────────

export const keyframesCSS = `
/* ── Page transitions ── */
@keyframes ds-page-enter {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes ds-page-exit {
  from { opacity: 1; transform: translateY(0); }
  to   { opacity: 0; transform: translateY(-8px); }
}

/* ── Fade + slide up (list items, cards) ── */
@keyframes ds-fade-in-up {
  from { opacity: 0; transform: translateY(16px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes ds-fade-in {
  from { opacity: 0; }
  to   { opacity: 1; }
}
@keyframes ds-fade-out {
  from { opacity: 1; }
  to   { opacity: 0; }
}

/* ── Scale pop (success icon, badge) ── */
@keyframes ds-scale-pop {
  from { transform: scale(0); opacity: 0; }
  to   { transform: scale(1); opacity: 1; }
}

/* ── Button press (subtle scale) ── */
@keyframes ds-press {
  0%   { transform: scale(1); }
  50%  { transform: scale(0.96); }
  100% { transform: scale(1); }
}

/* ── Spinner rotation ── */
@keyframes ds-spin {
  from { transform: rotate(0deg); }
  to   { transform: rotate(360deg); }
}

/* ── Pulse (pending states) ── */
@keyframes ds-pulse {
  0%, 100% { opacity: 1; }
  50%      { opacity: 0.4; }
}

/* ── Shimmer (skeleton loading) ── */
@keyframes ds-shimmer {
  0%   { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}

/* ── Ambient orb float ── */
@keyframes ds-orb-float {
  0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.12; }
  33%      { transform: translate(15px, -10px) scale(1.1); opacity: 0.18; }
  66%      { transform: translate(-10px, 5px) scale(0.95); opacity: 0.10; }
}

/* ── Glow pulse (primary CTA) ── */
@keyframes ds-glow-pulse {
  0%, 100% { box-shadow: 0 0 20px rgba(39, 24, 126, 0.3); }
  50%      { box-shadow: 0 0 40px rgba(39, 24, 126, 0.5), 0 0 60px rgba(61, 43, 168, 0.2); }
}

/* ── Bottom sheet slide ── */
@keyframes ds-sheet-up {
  from { transform: translateY(100%); }
  to   { transform: translateY(0); }
}
@keyframes ds-sheet-down {
  from { transform: translateY(0); }
  to   { transform: translateY(100%); }
}

/* ── Overlay fade ── */
@keyframes ds-overlay-in {
  from { opacity: 0; backdrop-filter: blur(0); }
  to   { opacity: 1; backdrop-filter: blur(12px); }
}

/* ── Utility classes ── */
.ds-animate-page    { animation: ds-page-enter 350ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.ds-animate-fade-up { animation: ds-fade-in-up 500ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.ds-animate-fade    { animation: ds-fade-in 250ms ease both; }
.ds-animate-pop     { animation: ds-scale-pop 400ms cubic-bezier(0.34, 1.56, 0.64, 1) both; }
.ds-animate-spin    { animation: ds-spin 800ms linear infinite; }
.ds-animate-pulse   { animation: ds-pulse 1.5s ease infinite; }
.ds-animate-shimmer {
  background-size: 200% 100%;
  animation: ds-shimmer 1.5s ease-in-out infinite;
}
.ds-animate-glow    { animation: ds-glow-pulse 3s ease-in-out infinite; }

/* Stagger helper: use with style={{ animationDelay: 'Xms' }} */
.ds-stagger { opacity: 0; animation-fill-mode: both; }
`;

let injected = false;

/** Inject animation keyframes into <head>. Safe to call multiple times. */
export function injectAnimations(): void {
  if (injected || typeof document === 'undefined') return;
  const style = document.createElement('style');
  style.setAttribute('data-ds', 'animations');
  style.textContent = keyframesCSS;
  document.head.appendChild(style);
  injected = true;
}
