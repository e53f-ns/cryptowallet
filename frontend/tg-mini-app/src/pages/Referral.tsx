import { useState, useEffect } from 'react';
import { api } from '../api/client';

interface ReferralInfo {
  referralCode: string;
  shareLink: string;
  shareText: string;
  stats: { total: number; active: number; pending: number; totalBonus: string; bonusCurrency: string };
  conditions: { bonusPercent: string; activationPayments: number; maxBonusPerReferral: number; description: string };
  referrals: { id: string; status: string; bonusPaid: string; createdAt: string }[];
  isReferred: boolean;
}

export default function Referral() {
  const [info, setInfo] = useState<ReferralInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState('');
  const [applying, setApplying] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => { loadInfo(); }, []);

  async function loadInfo() {
    try {
      const data = await api.get('/referral');
      setInfo(data);
    } catch {}
  }

  async function copyLink() {
    if (!info) return;
    try {
      await navigator.clipboard.writeText(info.shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for TG Mini App
      // @ts-ignore
      if (window.Telegram?.WebApp?.openTelegramLink) {
        // @ts-ignore
        window.Telegram.WebApp.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(info.shareLink)}&text=${encodeURIComponent(info.shareText)}`);
      }
    }
  }

  async function shareViaTG() {
    if (!info) return;
    // @ts-ignore
    if (window.Telegram?.WebApp) {
      // @ts-ignore
      window.Telegram.WebApp.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(info.shareLink)}&text=${encodeURIComponent(info.shareText)}`);
    } else {
      window.open(`https://t.me/share/url?url=${encodeURIComponent(info.shareLink)}`, '_blank');
    }
  }

  async function applyCode() {
    if (!code.trim()) return;
    setApplying(true);
    try {
      const res = await api.post('/referral/apply', { code: code.trim() });
      setMsg(res.message);
      loadInfo();
    } catch (err: any) {
      setMsg(err.message);
    }
    setApplying(false);
  }

  const fmt = (n: number) => n.toLocaleString('ru-RU');

  return (
    <div className="page referral fade-in-up">
      <h1>Пригласи друзей</h1>
      <p className="subtitle">Получайте бонусы за каждого друга</p>

      {/* Stats */}
      {info && (
        <div className="ref-stats">
          <div className="ref-stat-card accent">
            <div className="ref-stat-value">{info.stats.totalBonus} ₽</div>
            <div className="ref-stat-label">Заработано</div>
          </div>
          <div className="ref-stat-card">
            <div className="ref-stat-value">{info.stats.active}</div>
            <div className="ref-stat-label">Активных</div>
          </div>
          <div className="ref-stat-card">
            <div className="ref-stat-value">{info.stats.total}</div>
            <div className="ref-stat-label">Всего</div>
          </div>
        </div>
      )}

      {/* Share */}
      {info && (
        <div className="ref-share-card">
          <div className="ref-code-label">Ваш код</div>
          <div className="ref-code">{info.referralCode}</div>
          <div className="ref-share-btns">
            <button className="ref-share-btn primary" onClick={shareViaTG}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/></svg>
              Поделиться
            </button>
            <button className={`ref-share-btn ${copied ? 'copied' : ''}`} onClick={copyLink}>
              {copied ? '✓ Скопировано' : 'Копировать'}
            </button>
          </div>
        </div>
      )}

      {/* How it works */}
      {info && (
        <div className="ref-how">
          <h3>Как это работает</h3>
          <div className="ref-steps">
            <div className="ref-step">
              <div className="ref-step-num">1</div>
              <div>
                <div className="ref-step-title">Поделитесь ссылкой</div>
                <div className="ref-step-desc">Отправьте друзьям ваш код</div>
              </div>
            </div>
            <div className="ref-step">
              <div className="ref-step-num">2</div>
              <div>
                <div className="ref-step-title">Друг регистрируется</div>
                <div className="ref-step-desc">И делает {info.conditions.activationPayments} платежа</div>
              </div>
            </div>
            <div className="ref-step">
              <div className="ref-step-num">3</div>
              <div>
                <div className="ref-step-title">Вы получаете {info.conditions.bonusPercent}</div>
                <div className="ref-step-desc">От каждого платежа друга (до {fmt(info.conditions.maxBonusPerReferral)} ₽)</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Apply code */}
      {info && !info.isReferred && (
        <div className="ref-apply">
          <h3>Есть код друга?</h3>
          <div className="ref-apply-row">
            <input value={code} onChange={e => setCode(e.target.value)} placeholder="Введите код" className="field-input" />
            <button className="pay-btn" style={{ width: 'auto', padding: '14px 20px' }} onClick={applyCode} disabled={applying}>
              {applying ? '...' : 'Применить'}
            </button>
          </div>
          {msg && <p style={{ fontSize: 12, marginTop: 8, color: msg.includes('ошиб') ? 'var(--error)' : 'var(--success)' }}>{msg}</p>}
        </div>
      )}

      {/* Referral list */}
      {info && info.referrals.length > 0 && (
        <div className="ref-list">
          <h3>Приглашённые</h3>
          {info.referrals.map(r => (
            <div key={r.id} className="ref-item">
              <div className={`ref-item-dot ${r.status.toLowerCase()}`} />
              <div className="ref-item-info">
                <span>{r.status === 'ACTIVE' ? 'Активен' : 'Ожидание'}</span>
                <span className="ref-item-date">{new Date(r.createdAt).toLocaleDateString('ru-RU')}</span>
              </div>
              <div className="ref-item-bonus">+{r.bonusPaid} ₽</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
