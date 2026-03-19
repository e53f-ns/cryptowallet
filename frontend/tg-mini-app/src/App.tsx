import { Routes, Route } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Dashboard from './pages/Dashboard';
import Deposit from './pages/Deposit';
import History from './pages/History';
import Pay from './pages/Pay';
import Withdraw from './pages/Withdraw';
import Profile from './pages/Profile';
import Kyc from './pages/Kyc';
import Referral from './pages/Referral';
import Onboarding from './pages/Onboarding';
import Layout from './components/Layout';
import ToastContainer from './components/ToastContainer';
import { api } from './api/client';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);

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
        const onboardingDone = localStorage.getItem('rw_onboarding_done');
        if (!onboardingDone) setShowOnboarding(true);
        setAuthReady(true);
      }
    })();
  }, []);

  if (!authReady) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#8B8B9E', fontSize: 14, fontFamily: 'Inter, sans-serif' }}>
        Подключение Telegram...
      </div>
    );
  }

  if (authError) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#EF4444', fontSize: 14, fontFamily: 'Inter, sans-serif', padding: 24, textAlign: 'center' }}>
        Ошибка Telegram auth: {authError}
      </div>
    );
  }

  if (showOnboarding) {
    return (
      <>
        <Onboarding onComplete={() => setShowOnboarding(false)} />
        <ToastContainer />
      </>
    );
  }

  return (
    <>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/deposit" element={<Deposit />} />
          <Route path="/deposit/:network" element={<Deposit />} />
          <Route path="/history" element={<History />} />
          <Route path="/pay" element={<Pay />} />
          <Route path="/withdraw" element={<Withdraw />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/kyc" element={<Kyc />} />
          <Route path="/referral" element={<Referral />} />
        </Routes>
      </Layout>
      <ToastContainer />
    </>
  );
}
