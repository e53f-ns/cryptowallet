import { useNavigate, useLocation } from 'react-router-dom';

interface Props {
  children: React.ReactNode;
}

export default function Layout({ children }: Props) {
  const navigate = useNavigate();
  const location = useLocation();

  const tabs = [
    { path: '/', icon: 'home', label: 'Баланс' },
    { path: '/pay', icon: 'scan', label: 'Оплатить' },
    { path: '/deposit/TRON_USDT', icon: 'download', label: 'Пополнить' },
    { path: '/history', icon: 'clock', label: 'История' },
    { path: '/kyc', icon: 'shield', label: 'KYC' },
  ];

  return (
    <div className="app">
      <main className="content">{children}</main>
      <nav className="tab-bar">
        {tabs.map((tab) => (
          <button
            key={tab.path}
            className={`tab-item ${location.pathname === tab.path ? 'active' : ''}`}
            onClick={() => navigate(tab.path)}
          >
            <span className="tab-icon">
              <TabIcon name={tab.icon} active={location.pathname === tab.path} />
            </span>
            <span className="tab-label">{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function TabIcon({ name, active }: { name: string; active: boolean }) {
  const color = active ? 'var(--accent)' : 'var(--text3)';
  const props = { width: 22, height: 22, fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

  switch (name) {
    case 'home':
      return <svg {...props} viewBox="0 0 24 24"><path d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z"/><path d="M9 21V12h6v9"/></svg>;
    case 'scan':
      return <svg {...props} viewBox="0 0 24 24"><path d="M7 3H4a1 1 0 00-1 1v3M17 3h3a1 1 0 011 1v3M3 17v3a1 1 0 001 1h3M21 17v3a1 1 0 01-1 1h-3"/><circle cx="12" cy="12" r="3"/><path d="M12 7v1M12 16v1M7 12h1M16 12h1"/></svg>;
    case 'download':
      return <svg {...props} viewBox="0 0 24 24"><path d="M12 3v12M12 15l-4-4M12 15l4-4"/><path d="M4 17v2a1 1 0 001 1h14a1 1 0 001-1v-2"/></svg>;
    case 'clock':
      return <svg {...props} viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>;
    case 'shield':
      return <svg {...props} viewBox="0 0 24 24"><path d="M12 2l7 3.5v5c0 5.25-3 8.5-7 10.5-4-2-7-5.25-7-10.5v-5L12 2z"/><path d="M9 12l2 2 4-4"/></svg>;
    default:
      return null;
  }
}
