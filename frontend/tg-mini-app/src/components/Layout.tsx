import { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

interface Props {
  children: React.ReactNode;
  hideTabBar?: boolean;
}

// Inject page transition keyframes once
function ensureTransitionStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('page-transition-styles')) return;
  const style = document.createElement('style');
  style.id = 'page-transition-styles';
  style.textContent = `
    @keyframes page-enter {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    .page-transition {
      animation: page-enter 250ms ease-out both;
    }
  `;
  document.head.appendChild(style);
}

export default function Layout({ children, hideTabBar }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const [transitionKey, setTransitionKey] = useState(location.pathname);

  useEffect(() => {
    ensureTransitionStyles();
  }, []);

  useEffect(() => {
    setTransitionKey(location.pathname);
  }, [location.pathname]);

  const tabs = [
    { path: '/', icon: 'home', label: 'Главная' },
    { path: '/pay', icon: 'qr', label: 'QR' },
    { path: '/history', icon: 'history', label: 'История' },
    { path: '/profile', icon: 'profile', label: 'Профиль' },
  ];

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  return (
    <div className="app">
      <main className="content">
        <div key={transitionKey} className="page-transition">
          {children}
        </div>
      </main>
      {!hideTabBar && <nav className="tab-bar">
        {tabs.map((tab) => (
          <button
            key={tab.path}
            className={`tab-item ${isActive(tab.path) ? 'active' : ''}`}
            onClick={() => navigate(tab.path)}
          >
            <span className="tab-icon">
              <TabIcon name={tab.icon} active={isActive(tab.path)} />
            </span>
            <span className="tab-label">{tab.label}</span>
          </button>
        ))}
      </nav>}
    </div>
  );
}

function TabIcon({ name, active }: { name: string; active: boolean }) {
  const color = active ? 'var(--accent)' : 'var(--text3)';
  const props = { width: 22, height: 22, fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

  switch (name) {
    case 'home':
      return <svg {...props} viewBox="0 0 24 24"><path d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z"/><path d="M9 21V12h6v9"/></svg>;
    case 'qr':
      return (
        <svg {...props} viewBox="0 0 24 24">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="3" height="3" />
          <path d="M21 14h-3v3" /><path d="M21 21h-3v-3" />
        </svg>
      );
    case 'history':
      return <svg {...props} viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>;
    case 'profile':
      return (
        <svg {...props} viewBox="0 0 24 24">
          <circle cx="12" cy="8" r="4" />
          <path d="M5 20c0-3.5 3.1-6 7-6s7 2.5 7 6" />
        </svg>
      );
    default:
      return null;
  }
}
