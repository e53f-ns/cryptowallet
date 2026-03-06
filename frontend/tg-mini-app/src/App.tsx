import { Routes, Route } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Home from './pages/Home';
import Dashboard from './pages/Dashboard';
import Deposit from './pages/Deposit';
import History from './pages/History';
import Pay from './pages/Pay';
import Kyc from './pages/Kyc';
import Withdraw from './pages/Withdraw';
import Referral from './pages/Referral';
import Profile from './pages/Profile';
import Onboarding from './pages/Onboarding';
import DesignPreview from './pages/DesignPreview';
import Layout from './components/Layout';
import { api } from './api/client';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        await api.authTelegram();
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
        <Route path="/" element={<Home />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/deposit" element={<Deposit />} />
        <Route path="/deposit/:network" element={<Deposit />} />
        <Route path="/history" element={<History />} />
        <Route path="/pay" element={<Pay />} />
        <Route path="/kyc" element={<Kyc />} />
        <Route path="/withdraw" element={<Withdraw />} />
        <Route path="/referral" element={<Referral />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/design" element={<DesignPreview />} />
      </Routes>
    </Layout>
  );
}
