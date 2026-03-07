import { Routes, Route, Navigate } from 'react-router-dom';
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
import Notifications from './pages/Notifications';
import DesignPreview from './pages/DesignPreview';
import Layout from './components/Layout';
import { useAuthStore } from './stores/auth';
import { Spinner, colors, spacing } from './design-system';

// ═════════════════════════════════════════════════════════════════════════════

type AppState = 'loading' | 'onboarding' | 'auth' | 'ready';

export default function App() {
  const {
    isAuthenticated, isOnboardingDone, isPinSet,
    restoreSession, markPinSet, logout,
  } = useAuthStore();
  const [appState, setAppState] = useState<AppState>('loading');

  // Listen for auth store changes to handle 401 logout
  useEffect(() => {
    // Subscribe to auth changes — if user gets logged out (401), go back to auth
    const unsub = useAuthStore.subscribe((state) => {
      if (!state.isAuthenticated && appState === 'ready') {
        setAppState('auth');
      }
    });
    return unsub;
  }, [appState]);

  // Initialize on mount
  useEffect(() => {
    (async () => {
      await restoreSession();

      const state = useAuthStore.getState();
      if (!state.isOnboardingDone) {
        setAppState('onboarding');
      } else if (!state.isAuthenticated || !state.isPinSet) {
        setAppState('auth');
      } else {
        setAppState('ready');
      }
    })();
  }, []);

  // Called by Onboarding page when full flow completes
  function handleOnboardingComplete() {
    markPinSet();
    setAppState('ready');
  }

  if (appState === 'loading') {
    return (
      <div style={{
        minHeight: '100vh',
        background: colors.background,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: spacing[3],
      }}>
        <Spinner size={32} />
      </div>
    );
  }

  // Onboarding: show intro slides → telegram login → PIN → biometric → done
  if (appState === 'onboarding') {
    return (
      <Layout hideTabBar>
        <Routes>
          <Route
            path="*"
            element={
              <Onboarding
                startStep="intro"
                onComplete={handleOnboardingComplete}
              />
            }
          />
        </Routes>
      </Layout>
    );
  }

  // Auth: user saw onboarding but doesn't have token/pin yet
  if (appState === 'auth') {
    return (
      <Layout hideTabBar>
        <Routes>
          <Route
            path="*"
            element={
              <Onboarding
                startStep="welcome"
                onComplete={handleOnboardingComplete}
              />
            }
          />
        </Routes>
      </Layout>
    );
  }

  // Fully authenticated — main app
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
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/onboarding" element={<Navigate to="/" replace />} />
        <Route path="/design" element={<DesignPreview />} />
      </Routes>
    </Layout>
  );
}
