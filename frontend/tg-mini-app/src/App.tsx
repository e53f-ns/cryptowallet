import { Routes, Route, useNavigate } from 'react-router-dom';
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
import WalletSetup from './pages/WalletSetup';
import SecurityInfo from './pages/SecurityInfo';
import SeedCreate from './pages/SeedCreate';
import SeedVerify from './pages/SeedVerify';
import SeedImport from './pages/SeedImport';
import SeedBackup from './pages/SeedBackup';
import Layout from './components/Layout';
import ToastContainer from './components/ToastContainer';
import { useSelfCustodyStore } from './stores/selfCustody';
import { useAutoLock } from './hooks/useAutoLock';

function AppRoutes() {
  const [showOnboarding, setShowOnboarding] = useState(
    !localStorage.getItem('rw_onboarding_done')
  );
  const navigate = useNavigate();
  const scInit = useSelfCustodyStore((s) => s.init);

  useEffect(() => {
    scInit();
  }, []);

  useEffect(() => {
    if (!showOnboarding && localStorage.getItem('rw_sc_pending_setup')) {
      localStorage.removeItem('rw_sc_pending_setup');
      navigate('/wallet/security-info');
    }
  }, [showOnboarding]);

  useAutoLock();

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
          <Route path="/wallet/setup" element={<WalletSetup />} />
          <Route path="/wallet/security-info" element={<SecurityInfo />} />
          <Route path="/wallet/seed-create" element={<SeedCreate />} />
          <Route path="/wallet/seed-verify" element={<SeedVerify />} />
          <Route path="/wallet/seed-import" element={<SeedImport />} />
          <Route path="/wallet/seed-backup" element={<SeedBackup />} />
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
