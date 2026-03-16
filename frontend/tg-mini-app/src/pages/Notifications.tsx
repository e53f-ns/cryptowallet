import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';

interface Notification {
  id: string;
  type: 'deposit' | 'payment' | 'kyc' | 'system' | 'promo';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

const typeIcons: Record<string, string> = {
  deposit: '↓',
  payment: '◎',
  kyc: '🛡️',
  system: '⚙️',
  promo: '🎁',
};

const typeColors: Record<string, string> = {
  deposit: '#00C896',
  payment: '#6C63FF',
  kyc: '#FBBF24',
  system: '#8E8E9A',
  promo: '#FF4D6A',
};

export default function Notifications() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadNotifications();
  }, []);

  const loadNotifications = async () => {
    try {
      setLoading(true);
      const data = await api.get('/notifications');
      setNotifications(data.notifications || []);
    } catch {
      // If endpoint doesn't exist yet, show empty state
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (id: string) => {
    try {
      await api.post(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
      );
    } catch {
      // silently fail
    }
  };

  return (
    <div className="page notifications">
      <div className="notifications-header">
        <button className="back-btn" onClick={() => navigate(-1)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h1>Уведомления</h1>
      </div>

      {loading && (
        <div className="skeleton-wrap" style={{ padding: '0 0 20px' }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton" style={{ height: 72, borderRadius: 16, marginBottom: 8 }} />
          ))}
        </div>
      )}

      {!loading && notifications.length === 0 && (
        <div className="empty-notifications">
          <div className="empty-icon-wrap"><span>🔔</span></div>
          <p>Нет уведомлений</p>
          <p className="empty-hint">Здесь будут появляться уведомления о ваших операциях</p>
        </div>
      )}

      <div className="notification-list">
        {notifications.map((n, i) => (
          <div
            key={n.id}
            className={`notification-item fade-in-up ${n.read ? 'read' : 'unread'}`}
            style={{ animationDelay: `${i * 60}ms` }}
            onClick={() => markAsRead(n.id)}
          >
            <div
              className="notification-icon"
              style={{
                background: `${typeColors[n.type]}15`,
                color: typeColors[n.type],
              }}
            >
              {typeIcons[n.type] || '📌'}
            </div>
            <div className="notification-content">
              <div className="notification-title">{n.title}</div>
              <div className="notification-message">{n.message}</div>
              <div className="notification-time">
                {new Date(n.createdAt).toLocaleString('ru-RU', {
                  hour: '2-digit',
                  minute: '2-digit',
                  day: 'numeric',
                  month: 'short',
                })}
              </div>
            </div>
            {!n.read && <div className="notification-dot" />}
          </div>
        ))}
      </div>
    </div>
  );
}
