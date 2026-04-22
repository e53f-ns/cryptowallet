import { Routes, Route } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { AuthProvider } from './contexts/AuthContext';
import Dashboard from './pages/Dashboard';
import Deposit from './pages/Deposit';
import History from './pages/History';
import Pay from './pages/Pay';
import Withdraw from './pages/Withdraw';
import Profile from './pages/Profile';
import Kyc from './pages/Kyc';
import Referral from './pages/Referral';
import Transfer from './pages/Transfer';
import Onboarding from './pages/Onboarding';
import Layout from './components/Layout';
import ToastContainer from './components/ToastContainer';

function AppRoutes() {
  const [showOnboarding, setShowOnboarding] = useState(
    !localStorage.getItem('rw_onboarding_done')
  );

  useEffect(() => {
    if (!showOnboarding) return;
  }, []);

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
          <Route path="/transfer" element={<Transfer />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/kyc" element={<Kyc />} />
          <Route path="/referral" element={<Referral />} />
        </Routes>
      </Layout>
      <ToastContainer />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
