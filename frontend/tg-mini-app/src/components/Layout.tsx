import { useNavigate, useLocation } from 'react-router-dom';

interface Props {
  children: React.ReactNode;
}

const tabs = [
  { path: '/', label: 'Главная', icon: 'home' },
  { path: '/pay', label: 'QR', icon: 'qr', special: true },
  { path: '/history', label: 'История', icon: 'history' },
  { path: '/profile', label: 'Профиль', icon: 'profile' },
];

export default function Layout({ children }: Props) {
  const navigate = useNavigate();
  const location = useLocation();

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  function haptic() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.selectionChanged(); } catch {}
  }

  return (
    <div className="app">
      <main className="content">{children}</main>
      <nav className="bottom-nav">
        {tabs.map((tab) => (
          <button
            key={tab.path}
            className={`nav-item${tab.special ? ' nav-qr' : ''}${isActive(tab.path) ? ' active' : ''}`}
            onClick={() => { haptic(); navigate(tab.path); }}
          >
            <span className="nav-icon-wrap">
              <NavIcon name={tab.icon} active={isActive(tab.path)} special={tab.special} />
            </span>
            <span className="nav-label">{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function NavIcon({ name, active, special }: { name: string; active: boolean; special?: boolean }) {
  const color = special ? '#fff' : active ? 'var(--primary)' : 'var(--text-3)';
  const props = {
    width: 20,
    height: 20,
    fill: 'none',
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (name) {
    case 'home':
      return (
        <svg {...props} viewBox="0 0 24 24">
          <path d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z" />
          <path d="M9 21V12h6v9" />
        </svg>
      );
    case 'qr':
      return (
        <svg {...props} viewBox="0 0 24 24">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h2M14 17v4M17 14h4M21 17v4M17 17h1" />
        </svg>
      );
    case 'history':
      return (
        <svg {...props} viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 3" />
        </svg>
      );
    case 'profile':
      return (
        <svg {...props} viewBox="0 0 24 24">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
        </svg>
      );
    default:
      return null;
  }
}
