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
import { api } from './api/client';

// ─── Auth state helpers ──────────────────────────────────────────────────────

const LS_ONBOARDING_DONE = 'onboarding_done';
const LS_AUTH_TOKEN = 'auth_token';
const LS_PIN_SET = 'pin_set';

function isOnboardingDone(): boolean {
  return localStorage.getItem(LS_ONBOARDING_DONE) === 'true';
}

function hasAuthToken(): boolean {
  return !!localStorage.getItem(LS_AUTH_TOKEN);
}

function isPinSet(): boolean {
  return localStorage.getItem(LS_PIN_SET) === 'true';
}

function isFullyAuthenticated(): boolean {
  return hasAuthToken() && isPinSet();
}

type AppState = 'loading' | 'onboarding' | 'auth' | 'ready';

function determineInitialState(): AppState {
  if (!isOnboardingDone()) return 'onboarding';
  if (!isFullyAuthenticated()) return 'auth';
  return 'ready';
}

// ═════════════════════════════════════════════════════════════════════════════

export default function App() {
  const [appState, setAppState] = useState<AppState>('loading');

  useEffect(() => {
    (async () => {
      const state = determineInitialState();

      if (state === 'ready') {
        // Returning user with token — restore token & try TG auth
        const savedToken = localStorage.getItem(LS_AUTH_TOKEN);
        if (savedToken) api.setToken(savedToken);

        try {
          const result = await api.authTelegram();
          // Update token if backend returned a fresh one
          if (result.accessToken) {
            localStorage.setItem(LS_AUTH_TOKEN, result.accessToken);
            api.setToken(result.accessToken);
          }
        } catch {
          // TG auth failed but we have a stored token — proceed anyway
        }
      }

      setAppState(state);
    })();
  }, []);

  // Called by Onboarding page when full flow completes
  function handleOnboardingComplete(token?: string) {
    if (token) {
      localStorage.setItem(LS_AUTH_TOKEN, token);
      api.setToken(token);
    }
    localStorage.setItem(LS_PIN_SET, 'true');
    setAppState('ready');
  }

  // Called when only intro slides are done (user skips to auth screen)
  function handleIntroComplete() {
    localStorage.setItem(LS_ONBOARDING_DONE, 'true');
  }

  if (appState === 'loading') {
    return <div className="page"><div className="loader">Загрузка...</div></div>;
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
                onIntroComplete={handleIntroComplete}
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
                onIntroComplete={handleIntroComplete}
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
