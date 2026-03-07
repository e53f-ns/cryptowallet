import { create } from 'zustand';
import { api } from '../api/client';

// ─── localStorage keys ───────────────────────────────────────────────────────

const LS_REFRESH_TOKEN = 'auth_refresh_token';
const LS_PIN_SET = 'pin_set';
const LS_ONBOARDING_DONE = 'onboarding_done';
const LS_USER = 'auth_user';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: string;
  telegramId: string;
  firstName?: string;
  lastName?: string;
  username?: string;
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
     * Token is auto-restored by ApiClient constructor from localStorage.
     */
    restoreSession: async () => {
      const refreshToken = localStorage.getItem(LS_REFRESH_TOKEN);
      const savedUser = localStorage.getItem(LS_USER);

      if (!api.getToken()) {
        set({ isAuthenticated: false });
        return;
      }

      // Restore user object from localStorage as initial fallback
      let user: AuthUser | null = null;
      if (savedUser) {
        try {
          user = JSON.parse(savedUser);
        } catch {
          // corrupted — ignore
        }
      }

      // Fetch fresh user profile from API (gets up-to-date firstName, etc.)
      const refreshUserProfile = async (fallback: AuthUser | null): Promise<AuthUser | null> => {
        try {
          const p = await api.get('/user/profile');
          console.log('[AUTH] refreshUserProfile raw:', JSON.stringify(p));
          const fresh: AuthUser = {
            id: p.id || fallback?.id || '',
            telegramId: p.telegramId || fallback?.telegramId || '',
            firstName: p.firstName || undefined,
            lastName: p.lastName || undefined,
            username: p.username || undefined,
            hasPin: p.hasPin ?? fallback?.hasPin ?? false,
            kycStatus: p.kycStatus || fallback?.kycStatus,
            referralCode: p.referralCode || fallback?.referralCode,
          };
          console.log('[AUTH] refreshUserProfile fresh user:', JSON.stringify(fresh));
          localStorage.setItem(LS_USER, JSON.stringify(fresh));
          return fresh;
        } catch (e) {
          console.warn('[AUTH] refreshUserProfile FAILED:', e);
          return fallback;
        }
      };

      // Try a lightweight API call to verify token is still valid
      try {
        await api.get('/wallet/balance');
        user = await refreshUserProfile(user);
        set({ isAuthenticated: true, user, isPinSet: user?.hasPin || get().isPinSet });
      } catch (err: any) {
        // Token might be expired — try refresh
        if (refreshToken) {
          try {
            const result = await api.refreshAccessToken(refreshToken);
            localStorage.setItem(LS_REFRESH_TOKEN, result.refreshToken);
            user = await refreshUserProfile(user);
            set({ isAuthenticated: true, user, isPinSet: user?.hasPin || get().isPinSet });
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
        // Fallback: if backend didn't return name, read from Telegram initDataUnsafe
        const tgUser = (window as any).Telegram?.WebApp?.initDataUnsafe?.user;
        console.log('[AUTH] authTelegram result.user:', JSON.stringify(result.user), '| tgUser:', JSON.stringify(tgUser));
        const user: AuthUser = {
          id: result.user.id,
          telegramId: result.user.telegramId,
          firstName: result.user.firstName || tgUser?.first_name || undefined,
          lastName: result.user.lastName || tgUser?.last_name || undefined,
          username: result.user.username || tgUser?.username || undefined,
          hasPin: result.user.hasPin,
          kycStatus: result.user.kycStatus,
          referralCode: result.user.referralCode,
        };
        console.log('[AUTH] loginTelegram user:', JSON.stringify(user));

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
