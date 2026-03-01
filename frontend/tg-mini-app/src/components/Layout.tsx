import { useNavigate, useLocation } from 'react-router-dom';

interface Props {
  children: React.ReactNode;
}

export default function Layout({ children }: Props) {
  const navigate = useNavigate();
  const location = useLocation();

  const tabs = [
    { path: '/', icon: '🏠', label: 'Баланс' },
    { path: '/pay', icon: '📷', label: 'Оплатить' },
    { path: '/deposit/TRON_USDT', icon: '📥', label: 'Пополнить' },
    { path: '/history', icon: '📜', label: 'История' },
    { path: '/kyc', icon: '🪪', label: 'KYC' },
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
            <span className="tab-icon">{tab.icon}</span>
            <span className="tab-label">{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
