import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../components/Button';

const WARNINGS = [
  { icon: '🔑', text: 'Seed-фраза — единственный способ восстановить доступ к средствам.' },
  { icon: '🚫', text: 'Мы НЕ храним ваши ключи. Потеря seed = потеря средств навсегда.' },
  { icon: '📱', text: 'Ключи хранятся в браузере (localStorage). Очистка данных Telegram удалит их.' },
  { icon: '🔒', text: 'PIN защищает seed на устройстве, но не заменяет бэкап seed-фразы.' },
];

export default function SecurityInfo() {
  const navigate = useNavigate();
  const [confirmed, setConfirmed] = useState(false);

  return (
    <div className="page" style={{ paddingTop: 24 }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
        <h1 style={{ fontSize: 20, fontWeight: 800 }}>О безопасности</h1>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        {WARNINGS.map((w, i) => (
          <div key={i} style={{
            display: 'flex', gap: 12, padding: '14px 0',
            borderBottom: i < WARNINGS.length - 1 ? '1px solid var(--border)' : 'none',
          }}>
            <span style={{ fontSize: 20, flexShrink: 0 }}>{w.icon}</span>
            <span style={{ fontSize: 13, color: 'var(--text-1)', lineHeight: 1.5 }}>{w.text}</span>
          </div>
        ))}
      </div>

      <label style={{
        display: 'flex', gap: 12, alignItems: 'center', padding: '16px 0',
        cursor: 'pointer', fontSize: 14,
      }}>
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          style={{ width: 20, height: 20, accentColor: 'var(--primary)' }}
        />
        <span style={{ color: 'var(--text-1)', lineHeight: 1.4 }}>
          Я понимаю риски и готов отвечать за сохранность seed-фразы
        </span>
      </label>

      <Button disabled={!confirmed} onClick={() => navigate('/wallet/seed-create')}>
        Продолжить
      </Button>
    </div>
  );
}
