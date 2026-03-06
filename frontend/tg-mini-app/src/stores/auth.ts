import { create } from 'zustand';
import { api } from '../api/client';

// ─── localStorage keys ───────────────────────────────────────────────────────

const LS_ACCESS_TOKEN = 'auth_token';
const LS_REFRESH_TOKEN = 'auth_refresh_token';
const LS_PIN_SET = 'pin_set';
const LS_ONBOARDING_DONE = 'onboarding_done';
const LS_USER = 'auth_user';

// ─── Types ───────────────────────────────────────────────────────────────────

interface AuthUser {
  id: string;
  telegramId: string;
  hasPin: boolean;
  kycStatus?: string;
  referralCode?: string;
}

interface AuthStore {
  // State
  user: AuthUser | null;
  isAuthenticated: boolean;
  isOnboardingDone: boolean;
  isPinSet: boolean;
  loading: boolean;
  error: string | null;

  // Actions
  restoreSession: () => Promise<void>;
  loginTelegram: () => Promise<{ isNew: boolean }>;
  loginDev: () => Promise<void>;
  setupPin: (pin: string) => Promise<void>;
  verifyPin: (pin: string) => Promise<{ valid: boolean; attemptsLeft: number; locked: boolean }>;
  markOnboardingDone: () => void;
  markPinSet: () => void;
  logout: () => void;
}

// ─── Store ───────────────────────────────────────────────────────────────────

export const useAuthStore = create<AuthStore>((set, get) => {
  // Wire up 401 handler — when any API call returns 401, auto-logout
  api.setOnUnauthorized(() => {
    get().logout();
  });

  return {
    user: null,
    isAuthenticated: false,
    isOnboardingDone: localStorage.getItem(LS_ONBOARDING_DONE) === 'true',
    isPinSet: localStorage.getItem(LS_PIN_SET) === 'true',
    loading: false,
    error: null,

    /**
     * Restore saved session on app startup.
     * If token exists, set it on the API client.
     * If refresh token exists and access token is expired, try refreshing.
     */
    restoreSession: async () => {
      const accessToken = localStorage.getItem(LS_ACCESS_TOKEN);
      const refreshToken = localStorage.getItem(LS_REFRESH_TOKEN);
      const savedUser = localStorage.getItem(LS_USER);

      if (!accessToken) {
        set({ isAuthenticated: false });
        return;
      }

      api.setToken(accessToken);

      // Restore user object from localStorage
      let user: AuthUser | null = null;
      if (savedUser) {
        try {
          user = JSON.parse(savedUser);
        } catch {
          // corrupted — ignore
        }
      }

      // Try a lightweight API call to verify token is still valid
      try {
        await api.get('/wallet/balance');
        set({ isAuthenticated: true, user });
      } catch (err: any) {
        // Token might be expired — try refresh
        if (refreshToken) {
          try {
            const result = await api.refreshAccessToken(refreshToken);
            localStorage.setItem(LS_ACCESS_TOKEN, result.accessToken);
            localStorage.setItem(LS_REFRESH_TOKEN, result.refreshToken);
            set({ isAuthenticated: true, user });
          } catch {
            // Refresh also failed — force logout
            get().logout();
          }
        } else {
          get().logout();
        }
      }
    },

    /**
     * Login via Telegram initData.
     */
    loginTelegram: async () => {
      set({ loading: true, error: null });
      try {
        const result = await api.authTelegram();
        const user: AuthUser = {
          id: result.user.id,
          telegramId: result.user.telegramId,
          hasPin: result.user.hasPin,
          kycStatus: result.user.kycStatus,
          referralCode: result.user.referralCode,
        };

        localStorage.setItem(LS_ACCESS_TOKEN, result.accessToken);
        if (result.refreshToken) {
          localStorage.setItem(LS_REFRESH_TOKEN, result.refreshToken);
        }
        localStorage.setItem(LS_USER, JSON.stringify(user));

        set({
          user,
          isAuthenticated: true,
          isPinSet: user.hasPin,
          loading: false,
        });

        if (user.hasPin) {
          localStorage.setItem(LS_PIN_SET, 'true');
        }

        return { isNew: result.isNew };
      } catch (err: any) {
        set({ error: err.message, loading: false });
        throw err;
      }
    },

    /**
     * Dev-mode login using VITE_DEV_TOKEN.
     */
    loginDev: async () => {
      set({ loading: true, error: null });
      try {
        const result = await api.authDev();

        localStorage.setItem(LS_ACCESS_TOKEN, result.accessToken);
        localStorage.setItem(LS_USER, JSON.stringify(result.user));

        set({
          user: result.user,
          isAuthenticated: true,
          loading: false,
        });
      } catch (err: any) {
        set({ error: err.message, loading: false });
        throw err;
      }
    },

    /**
     * Setup PIN on the backend, then mark locally.
     */
    setupPin: async (pin: string) => {
      await api.setupPin(pin);
      localStorage.setItem(LS_PIN_SET, 'true');
      set((s) => ({
        isPinSet: true,
        user: s.user ? { ...s.user, hasPin: true } : null,
      }));
    },

    /**
     * Verify PIN on the backend.
     */
    verifyPin: async (pin: string) => {
      return api.verifyPin(pin);
    },

    markOnboardingDone: () => {
      localStorage.setItem(LS_ONBOARDING_DONE, 'true');
      set({ isOnboardingDone: true });
    },

    markPinSet: () => {
      localStorage.setItem(LS_PIN_SET, 'true');
      set({ isPinSet: true });
    },

    logout: () => {
      localStorage.removeItem(LS_ACCESS_TOKEN);
      localStorage.removeItem(LS_REFRESH_TOKEN);
      localStorage.removeItem(LS_USER);
      localStorage.removeItem(LS_PIN_SET);
      api.clearToken();
      set({
        user: null,
        isAuthenticated: false,
        isPinSet: false,
        error: null,
      });
    },
  };
});
