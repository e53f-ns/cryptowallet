import { useState } from 'react';
import PinPad from '../components/PinPad';
import Button from '../components/Button';

type Screen = 'welcome' | 'how' | 'language' | 'pin' | 'wallet-type' | 'kyc';

const HOW_SLIDES = [
  {
    icon: '💳',
    title: 'Оплачивайте по QR',
    desc: 'Сканируйте QR-код СБП в любом магазине и оплачивайте покупки через Telegram без карты.',
  },
  {
    icon: '💵',
    title: 'Пополняйте в USDT',
    desc: 'Принимайте USDT по сети TRON или TON. Мгновенное зачисление, минимальные комиссии.',
  },
  {
    icon: '🔒',
    title: 'Безопасно и быстро',
    desc: 'PIN-защита каждой операции. Все данные хранятся зашифрованно. Верификация по Telegram.',
  },
];

const LANGUAGES = [
  { id: 'ru', flag: '🇷🇺', name: 'Русский', sub: 'Russian' },
  { id: 'en', flag: '🇬🇧', name: 'English', sub: 'Английский' },
];

interface OnboardingProps {
  onComplete: () => void;
}

export default function Onboarding({ onComplete }: OnboardingProps) {
  const [screen, setScreen] = useState<Screen>('welcome');
  const [slide, setSlide] = useState(0);
  const [lang, setLang] = useState('ru');

  function haptic() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  function finishOnboarding() {
    localStorage.setItem('rw_onboarding_done', '1');
    onComplete();
  }

  // ── WELCOME ────────────────────────────────────────────────────────────────
  if (screen === 'welcome') {
    return (
      <div className="ob-screen">
        <div className="ob-welcome-hero">
          <div className="ob-logo">
            <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
              <rect width="48" height="48" rx="16" fill="#3B6BF8" />
              <path d="M14 24h8l4-8 4 8h4" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M10 34h28" stroke="white" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.5" />
            </svg>
          </div>
          <h1 className="ob-welcome-title">RightWallet</h1>
          <p className="ob-welcome-sub">
            Криптокошелёк для оплаты по QR-кодам СБП прямо из Telegram
          </p>
        </div>

        <div className="ob-features">
          {[
            { icon: '⚡', text: 'Мгновенные платежи через СБП' },
            { icon: '🔐', text: 'PIN-защита операций' },
            { icon: '💰', text: 'Пополнение в USDT / TON' },
          ].map((f) => (
            <div key={f.text} className="ob-feature-row">
              <span className="ob-feature-icon">{f.icon}</span>
              <span className="ob-feature-text">{f.text}</span>
            </div>
          ))}
        </div>

        <div className="ob-cta">
          <Button onClick={() => { haptic(); setScreen('how'); }}>
            Начать
          </Button>
        </div>
      </div>
    );
  }

  // ── HOW IT WORKS ───────────────────────────────────────────────────────────
  if (screen === 'how') {
    const s = HOW_SLIDES[slide];
    return (
      <div className="ob-screen">
        <div className="ob-slides">
          <div className="ob-slide">
            <div className="ob-slide-icon">{s.icon}</div>
            <h2 className="ob-slide-title">{s.title}</h2>
            <p className="ob-slide-desc">{s.desc}</p>
          </div>

          <div className="ob-dots">
            {HOW_SLIDES.map((_, i) => (
              <div key={i} className={`ob-dot ${i === slide ? 'active' : ''}`} onClick={() => setSlide(i)} />
            ))}
          </div>
        </div>

        <div className="ob-cta ob-cta-row">
          <Button
            variant="ghost"
            style={{ flex: 1 }}
            onClick={() => {
              haptic();
              if (slide > 0) setSlide(slide - 1);
              else setScreen('welcome');
            }}
          >
            Назад
          </Button>
          <Button
            style={{ flex: 2 }}
            onClick={() => {
              haptic();
              if (slide < HOW_SLIDES.length - 1) setSlide(slide + 1);
              else setScreen('language');
            }}
          >
            {slide < HOW_SLIDES.length - 1 ? 'Далее' : 'Понятно'}
          </Button>
        </div>
      </div>
    );
  }

  // ── LANGUAGE ───────────────────────────────────────────────────────────────
  if (screen === 'language') {
    return (
      <div className="ob-screen">
        <div className="ob-header">
          <h1 className="ob-title">Язык интерфейса</h1>
          <p className="ob-desc">Выберите язык для работы с кошельком</p>
        </div>

        <div className="ob-lang-list">
          {LANGUAGES.map((l) => (
            <button
              key={l.id}
              className={`ob-lang-card ${lang === l.id ? 'active' : ''}`}
              onClick={() => { haptic(); setLang(l.id); }}
            >
              <span className="ob-lang-flag">{l.flag}</span>
              <span className="ob-lang-info">
                <span className="ob-lang-name">{l.name}</span>
                <span className="ob-lang-sub">{l.sub}</span>
              </span>
              {lang === l.id && (
                <span className="ob-lang-check">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="ob-cta ob-cta-row">
          <Button variant="ghost" style={{ flex: 1 }} onClick={() => { haptic(); setScreen('how'); }}>
            Назад
          </Button>
          <Button style={{ flex: 2 }} onClick={() => { haptic(); setScreen('pin'); }}>
            Продолжить
          </Button>
        </div>
      </div>
    );
  }

  // ── PIN ────────────────────────────────────────────────────────────────────
  if (screen === 'pin') {
    return (
      <div className="ob-screen">
        <PinPad
          mode="create"
          title="Создайте PIN-код"
          subtitle="4 цифры для защиты операций"
          onSuccess={() => { haptic(); setScreen('wallet-type'); }}
          onCancel={() => { haptic(); setScreen('language'); }}
        />
      </div>
    );
  }

  // ── WALLET TYPE ─────────────────────────────────────────────────────────────
  if (screen === 'wallet-type') {
    return (
      <div className="ob-screen" style={{ padding: '40px 16px' }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🔐</div>
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8, color: '#fff' }}>Тип кошелька</h2>
          <p style={{ fontSize: 14, color: 'var(--text-2)' }}>Выберите как хранить ваши ключи</p>
        </div>
        <div className="card" style={{ marginBottom: 12, cursor: 'pointer', padding: 20 }}
          onClick={() => { haptic(); setScreen('kyc'); }}>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>🏦 Кастодиальный</div>
          <div style={{ fontSize: 13, color: 'var(--text-2)' }}>Мы храним ключи. Простой вариант.</div>
        </div>
        <div className="card" style={{ cursor: 'pointer', padding: 20 }}
          onClick={() => {
            haptic();
            localStorage.setItem('rw_onboarding_done', '1');
            localStorage.setItem('rw_sc_pending_setup', '1');
            onComplete();
          }}>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>🔑 Свой ключ</div>
          <div style={{ fontSize: 13, color: 'var(--text-2)' }}>Seed-фраза на устройстве. Как MetaMask.</div>
        </div>
      </div>
    );
  }

  // ── KYC ────────────────────────────────────────────────────────────────────
  if (screen === 'kyc') {
    return (
      <div className="ob-screen">
        <div className="ob-kyc-hero">
          <div className="ob-kyc-icon">🪪</div>
          <h1 className="ob-title">Верификация</h1>
          <p className="ob-desc">
            Пройдите KYC для повышения лимитов платежей до 50 000 ₽/транзакция
          </p>
        </div>

        <div className="ob-kyc-limits">
          <div className="ob-kyc-row">
            <span>Без KYC</span>
            <span className="ob-kyc-val">до 1 000 ₽/транзакция</span>
          </div>
          <div className="ob-kyc-row ob-kyc-row-highlight">
            <span>После KYC</span>
            <span className="ob-kyc-val success">до 50 000 ₽/транзакция</span>
          </div>
        </div>

        <div className="ob-cta">
          <Button onClick={() => { haptic(); finishOnboarding(); }} style={{ marginBottom: 8 }}>
            Пройти верификацию →
          </Button>
          <Button variant="ghost" onClick={() => { haptic(); finishOnboarding(); }}>
            Пропустить (лимит 1 000 ₽)
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
