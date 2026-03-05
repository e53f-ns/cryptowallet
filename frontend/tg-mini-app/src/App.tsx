import { Routes, Route } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Dashboard from './pages/Dashboard';
import Deposit from './pages/Deposit';
import History from './pages/History';
import Pay from './pages/Pay';
import Kyc from './pages/Kyc';
import Withdraw from './pages/Withdraw';
import Referral from './pages/Referral';
import Layout from './components/Layout';
import { api } from './api/client';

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
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/deposit/:network" element={<Deposit />} />
        <Route path="/history" element={<History />} />
        <Route path="/pay" element={<Pay />} />
        <Route path="/kyc" element={<Kyc />} />
        <Route path="/withdraw" element={<Withdraw />} />
        <Route path="/referral" element={<Referral />} />
      </Routes>
    </Layout>
  );
}
