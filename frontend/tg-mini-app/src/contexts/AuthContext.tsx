import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from '../api/client';

export interface AuthUser {
  id: string;
  telegramId: string;
  firstName: string;
  lastName: string;
  username: string;
  kycStatus: string;
  hasPin: boolean;
  referralCode: string | null;
  isNew: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  ready: boolean;
  retry: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  ready: false,
  retry: () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

function getTelegramUserInfo() {
  try {
    const u = (window as any).Telegram?.WebApp?.initDataUnsafe?.user;
    if (u) {
      return {
        firstName: u.first_name || '',
        lastName: u.last_name || '',
        username: u.username || '',
      };
    }
  } catch {}
  return { firstName: '', lastName: '', username: '' };
}

type AuthState = 'loading' | 'ready' | 'error';

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [state, setState] = useState<AuthState>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setError('');

    (async () => {
      try {
        // Smart auth: use Telegram if inside Telegram, dev-login otherwise
        const tg = (window as any).Telegram?.WebApp;
        const hasTelegramContext = !!(tg?.initData && tg.initData.length > 0);

        let apiUser: any = null;
        let isNew = false;

        if (hasTelegramContext) {
          // Real Telegram context — use Telegram auth
          try {
            const result = await api.authTelegram();
            apiUser = result.user;
            isNew = result.isNew;
          } catch (err: any) {
            if (api.getToken()) {
              apiUser = null;
            } else {
              throw err;
            }
          }
        } else if (import.meta.env.DEV) {
          // Dev mode outside Telegram — use dev-login
          const result = await api.post('/auth/dev-login');
          if (result.accessToken) {
            api.setToken(result.accessToken);
            if (result.refreshToken) localStorage.setItem('rw_refresh_token', result.refreshToken);
          }
          const devUser: AuthUser = {
            id: result.user?.id || 'dev-user',
            telegramId: result.user?.telegramId || '00000000',
            firstName: 'Dev',
            lastName: 'User',
            username: 'devuser',
            kycStatus: result.user?.kycStatus || 'NONE',
            hasPin: result.user?.hasPin ?? false,
            referralCode: result.user?.referralCode ?? null,
            isNew: false,
          };
          if (!cancelled) { setUser(devUser); setState('ready'); }
          return;
        } else {
          throw new Error('Откройте приложение через Telegram');
        }

        // Enrich user with Telegram display info (backend doesn't store name)
        const tgInfo = getTelegramUserInfo();
        const enriched: AuthUser = {
          id: apiUser?.id || '',
          telegramId: apiUser?.telegramId || '',
          firstName: tgInfo.firstName || 'Пользователь',
          lastName: tgInfo.lastName || '',
          username: tgInfo.username || '',
          kycStatus: apiUser?.kycStatus || 'NONE',
          hasPin: apiUser?.hasPin ?? false,
          referralCode: apiUser?.referralCode ?? null,
          isNew: isNew,
        };

        if (!cancelled) {
          setUser(enriched);
          setState('ready');
        }
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message || 'Ошибка авторизации');
          setState('error');
        }
      }
    })();

    return () => { cancelled = true; };
  }, [retryCount]);

  function retry() {
    api.clearToken();
    setRetryCount((n) => n + 1);
  }

  // Splash screen while loading
  if (state === 'loading') {
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', height: '100vh', gap: 20,
        background: '#0A0A0F', color: '#fff', fontFamily: 'Inter, sans-serif',
      }}>
        <svg width="56" height="56" viewBox="0 0 48 48" fill="none">
          <rect width="48" height="48" rx="16" fill="#3B6BF8" />
          <path d="M14 24h8l4-8 4 8h4" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M10 34h28" stroke="white" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.5" />
        </svg>
        <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.3px' }}>RightWallet</span>
        <div style={{ width: 32, height: 32 }}>
          <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ animation: 'spin 0.9s linear infinite' }}>
            <circle cx="16" cy="16" r="13" stroke="#1E2A4A" strokeWidth="3" />
            <path d="M16 3a13 13 0 0 1 13 13" stroke="#3B6BF8" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </div>
    );
  }

  // Error screen
  if (state === 'error') {
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', height: '100vh', gap: 16, padding: 32,
        background: '#0A0A0F', color: '#fff', fontFamily: 'Inter, sans-serif', textAlign: 'center',
      }}>
        <div style={{ fontSize: 48 }}>⚠️</div>
        <div style={{ fontSize: 18, fontWeight: 700 }}>Ошибка подключения</div>
        <div style={{ fontSize: 14, color: '#8B8B9E', lineHeight: 1.5 }}>{error}</div>
        <button
          onClick={retry}
          style={{
            marginTop: 8, padding: '14px 32px', borderRadius: 12,
            background: '#3B6BF8', border: 'none', color: '#fff',
            fontSize: 15, fontWeight: 600, fontFamily: 'Inter, sans-serif', cursor: 'pointer',
          }}
        >
          Повторить
        </button>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, ready: true, retry }}>
      {children}
    </AuthContext.Provider>
  );
}
