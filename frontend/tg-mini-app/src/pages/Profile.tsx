import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '../contexts/UserContext';
import { useWalletStore } from '../stores/wallet';

export default function Profile() {
  const { user } = useUser();
  const { totalFiat } = useWalletStore();
  const navigate = useNavigate();
  const [showContent, setShowContent] = useState(true);

  const kycLabels: Record<string, { label: string; badge: string; color: string }> = {
    NONE: { label: 'Не пройден', badge: '🔴', color: 'var(--error)' },
    BASIC: { label: 'Базовый', badge: '🟡', color: 'var(--warning)' },
    FULL: { label: 'Полный', badge: '🟢', color: 'var(--success)' },
  };

  const kyc = kycLabels[user?.kycLevel || 'NONE'];

  const limits: Record<string, { monthly: string; daily: string }> = {
    NONE: { monthly: '15 000 ₽', daily: '5 000 ₽' },
    BASIC: { monthly: '100 000 ₽', daily: '50 000 ₽' },
    FULL: { monthly: '300 000 ₽', daily: '150 000 ₽' },
  };

  const currentLimits = limits[user?.kycLevel || 'NONE'];

  return (
    <div className={`page profile ${showContent ? 'visible' : ''}`}>
      <div className="ambient-glow" />

      {/* Avatar + name */}
      <div className="profile-header fade-in-up">
        <div className="profile-avatar">
          {user?.photoUrl ? (
            <img src={user.photoUrl} alt="" className="avatar-img" />
          ) : (
            <div className="avatar-placeholder">
              {(user?.firstName?.[0] || 'U').toUpperCase()}
            </div>
          )}
        </div>
        <h1 className="profile-name">{user?.firstName || 'User'} {user?.lastName || ''}</h1>
        {user?.username && <p className="profile-username">@{user.username}</p>}
      </div>

      {/* KYC Status Card */}
      <div className="profile-card fade-in-up" style={{ animationDelay: '80ms' }} onClick={() => navigate('/kyc')}>
        <div className="profile-card-row">
          <div className="profile-card-left">
            <span className="profile-card-icon">🛡️</span>
            <div>
              <div className="profile-card-title">Верификация (KYC)</div>
              <div className="profile-card-subtitle" style={{ color: kyc.color }}>{kyc.badge} {kyc.label}</div>
            </div>
          </div>
          <span className="profile-card-arrow">→</span>
        </div>
      </div>

      {/* Limits */}
      <div className="profile-card fade-in-up" style={{ animationDelay: '140ms' }}>
        <div className="profile-card-title" style={{ marginBottom: 12 }}>📊 Лимиты</div>
        <div className="limits-grid">
          <div className="limit-item">
            <span className="limit-label">Месячный</span>
            <span className="limit-value">{currentLimits.monthly}</span>
          </div>
          <div className="limit-item">
            <span className="limit-label">Дневной</span>
            <span className="limit-value">{currentLimits.daily}</span>
          </div>
        </div>
        {user?.kycLevel !== 'FULL' && (
          <button className="limit-upgrade-btn" onClick={() => navigate('/kyc')}>
            Увеличить лимиты →
          </button>
        )}
      </div>

      {/* Security */}
      <div className="profile-card fade-in-up" style={{ animationDelay: '200ms' }}>
        <div className="profile-card-title" style={{ marginBottom: 12 }}>🔐 Безопасность</div>
        <div className="security-row">
          <span className="security-label">PIN-код</span>
          <span className={`security-status ${user?.pinSet ? 'active' : ''}`}>
            {user?.pinSet ? '✓ Установлен' : 'Не установлен'}
          </span>
        </div>
        <div className="security-row">
          <span className="security-label">Telegram 2FA</span>
          <span className="security-status active">✓ Активна</span>
        </div>
      </div>

      {/* Referral */}
      <div className="profile-card fade-in-up" style={{ animationDelay: '260ms' }} onClick={() => navigate('/referral')}>
        <div className="profile-card-row">
          <div className="profile-card-left">
            <span className="profile-card-icon">🎁</span>
            <div>
              <div className="profile-card-title">Реферальная программа</div>
              <div className="profile-card-subtitle">Приглашайте друзей и получайте бонусы</div>
            </div>
          </div>
          <span className="profile-card-arrow">→</span>
        </div>
      </div>

      {/* App info */}
      <div className="profile-footer fade-in-up" style={{ animationDelay: '320ms' }}>
        <p>CryptoWallet v0.1.0</p>
        <p>Telegram Mini App</p>
      </div>
    </div>
  );
}
