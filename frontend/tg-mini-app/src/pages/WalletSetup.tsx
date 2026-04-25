import { useNavigate } from 'react-router-dom';
import Button from '../components/Button';

export default function WalletSetup() {
  const navigate = useNavigate();

  function haptic() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  return (
    <div className="page" style={{ paddingTop: 40 }}>
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>🔐</div>
        <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>Тип кошелька</h1>
        <p style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.5 }}>
          Выберите как хранить ваши ключи
        </p>
      </div>

      <div
        className="card"
        style={{ marginBottom: 12, cursor: 'pointer', padding: 20 }}
        onClick={() => { haptic(); navigate('/'); }}
      >
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12, display: 'flex',
            alignItems: 'center', justifyContent: 'center', fontSize: 22,
            background: 'var(--primary-bg)', flexShrink: 0,
          }}>🏦</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Кастодиальный</div>
            <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>
              Мы храним ключи на защищённом сервере. Простой и безопасный вариант. Подходит большинству.
            </div>
          </div>
          <div style={{ color: 'var(--text-2)', fontSize: 20, alignSelf: 'center' }}>›</div>
        </div>
      </div>

      <div
        className="card"
        style={{ marginBottom: 12, cursor: 'pointer', padding: 20 }}
        onClick={() => { haptic(); navigate('/wallet/security-info'); }}
      >
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12, display: 'flex',
            alignItems: 'center', justifyContent: 'center', fontSize: 22,
            background: 'linear-gradient(135deg, #2D1B69, #1A1A2E)', flexShrink: 0,
          }}>🔑</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Свой ключ</div>
            <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>
              Вы контролируете seed-фразу. Ключи хранятся только на вашем устройстве. Как MetaMask.
            </div>
          </div>
          <div style={{ color: 'var(--text-2)', fontSize: 20, alignSelf: 'center' }}>›</div>
        </div>
      </div>

      <div style={{ fontSize: 12, color: 'var(--text-2)', textAlign: 'center', marginTop: 16, lineHeight: 1.5 }}>
        Тип кошелька нельзя изменить позже.
        <br />Оба типа поддерживают все функции приложения.
      </div>
    </div>
  );
}
