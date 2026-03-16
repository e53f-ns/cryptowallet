import { Routes, Route } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Home from './pages/Home';
import Deposit from './pages/Deposit';
import History from './pages/History';
import Pay from './pages/Pay';
import Kyc from './pages/Kyc';
import Withdraw from './pages/Withdraw';
import Referral from './pages/Referral';
import Profile from './pages/Profile';
import Notifications from './pages/Notifications';
import Layout from './components/Layout';
import { api } from './api/client';
import { UserProvider, useUser } from './contexts/UserContext';

function PinScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleKey = async (digit: string) => {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError('');

    if (next.length === 4) {
      setChecking(true);
      try {
        await api.post('/auth/verify-pin', { pin: next });
        onUnlock();
      } catch {
        setError('Неверный PIN-код');
        setPin('');
      } finally {
        setChecking(false);
      }
    }
  };

  const handleDelete = () => {
    setPin((p) => p.slice(0, -1));
    setError('');
  };

  return (
    <div className="page pin-screen">
      <div className="pin-lock-icon">🔒</div>
      <h1>Введите PIN</h1>
      <p className="pin-hint">Для доступа к кошельку</p>

      <div className="pin-dots">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`pin-dot ${i < pin.length ? 'filled' : ''}`} />
        ))}
      </div>

      {error && <p className="pin-error">{error}</p>}

      <div className="pin-pad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((key) => (
          <button
            key={key}
            className="pin-key"
            disabled={!key || checking}
            onClick={() => (key === '⌫' ? handleDelete() : handleKey(key))}
          >
            {key}
          </button>
        ))}
      </div>
    </div>
  );
}

function AppContent() {
  const { user, pinVerified, setPinVerified } = useUser();

  // Show PIN screen if user has PIN set and hasn't verified yet
  if (user?.pinSet && !pinVerified) {
    return <PinScreen onUnlock={() => setPinVerified(true)} />;
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/deposit/:network" element={<Deposit />} />
        <Route path="/history" element={<History />} />
        <Route path="/pay" element={<Pay />} />
        <Route path="/kyc" element={<Kyc />} />
        <Route path="/withdraw" element={<Withdraw />} />
        <Route path="/referral" element={<Referral />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/notifications" element={<Notifications />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const bypass = import.meta.env.DEV && import.meta.env.VITE_DEV_BYPASS_TELEGRAM_AUTH === 'true';

        if (!bypass) {
          await api.authTelegram();
        }
      } catch (e: any) {
        setAuthError(e?.message || 'Auth failed');
      } finally {
        setAuthReady(true);
      }
    })();
  }, []);

  if (!authReady) {
    return <div className="page"><div className="loader">Подключение Telegram...</div></div>;
  }

  if (authError) {
    return <div className="page"><div className="error-text">Ошибка Telegram auth: {authError}</div></div>;
  }

  return (
    <UserProvider>
      <AppContent />
    </UserProvider>
  );
}
