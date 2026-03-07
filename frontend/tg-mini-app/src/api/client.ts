// VITE_API_URL = host only (e.g. "https://backend.example.com"), /api is always appended
const API_BASE = `${import.meta.env.VITE_API_URL || ''}/api`;
const DEV_TOKEN = import.meta.env.VITE_DEV_TOKEN || '';
const LS_ACCESS_TOKEN = 'auth_token';

type UnauthorizedHandler = () => void;

class ApiClient {
  private token: string | null = null;
  private onUnauthorized: UnauthorizedHandler | null = null;

  constructor() {
    // Auto-restore token from localStorage on init
    const saved = localStorage.getItem(LS_ACCESS_TOKEN);
    if (saved) {
      this.token = saved;
    }
  }

  setToken(token: string) {
    this.token = token;
    localStorage.setItem(LS_ACCESS_TOKEN, token);
  }

  getToken(): string | null {
    return this.token;
  }

  clearToken() {
    this.token = null;
    localStorage.removeItem(LS_ACCESS_TOKEN);
  }

  setOnUnauthorized(handler: UnauthorizedHandler) {
    this.onUnauthorized = handler;
  }

  async request(path: string, options: RequestInit = {}): Promise<any> {
    const url = `${API_BASE}${path}`;
    const method = options.method || 'GET';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    const json = await response.json().catch(() => null);

    // Debug: log failed requests so 404s are visible in browser console
    if (!response.ok) {
      console.warn(`[API] ${method} ${url} → ${response.status}`, json);
    }

    // Handle 401 — clear token, trigger logout, redirect to login
    if (response.status === 401) {
      this.token = null;
      localStorage.removeItem(LS_ACCESS_TOKEN);
      localStorage.removeItem('auth_refresh_token');
      localStorage.removeItem('auth_user');
      this.onUnauthorized?.();
      const errMsg = json?.error?.message;
      throw new Error(
        Array.isArray(errMsg) ? errMsg[0] : errMsg || 'Unauthorized',
      );
    }

    if (!response.ok) {
      const errMsg = json?.error?.message;
      throw new Error(
        Array.isArray(errMsg) ? errMsg[0] : errMsg || `${method} ${path} failed: HTTP ${response.status}`,
      );
    }

    // Unified success format: { success: true, data: ..., error: null }
    if (json && typeof json === 'object' && 'success' in json) {
      if (!json.success) {
        const errMsg = json.error?.message;
        throw new Error(
          Array.isArray(errMsg) ? errMsg[0] : errMsg || 'Unknown error',
        );
      }
      return json.data;
    }

    // Fallback for non-wrapped responses
    return json;
  }

  async get(path: string) {
    return this.request(path);
  }

  async post(path: string, body?: any, options: RequestInit = {}) {
    return this.request(path, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async patch(path: string, body?: any) {
    return this.request(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  /**
   * Authenticate via Telegram initData.
   * Returns { accessToken, refreshToken, user, isNew }.
   */
  async authTelegram(): Promise<{
    accessToken: string;
    refreshToken?: string;
    user: {
      id: string;
      telegramId: string;
      firstName?: string;
      lastName?: string;
      username?: string;
      hasPin: boolean;
      kycStatus: string;
      referralCode: string;
    };
    isNew: boolean;
  }> {
    const tg = (window as any).Telegram?.WebApp;
    if (!tg?.initData) {
      throw new Error('Telegram WebApp not available');
    }

    const result = await this.post('/auth/telegram', {
      initData: tg.initData,
    });

    this.setToken(result.accessToken);
    return result;
  }

  /**
   * Dev-mode auth: use a pre-configured test token from VITE_DEV_TOKEN.
   * Skips Telegram validation entirely — backend must accept this token.
   */
  async authDev(): Promise<{
    accessToken: string;
    user: { id: string; telegramId: string; firstName?: string; lastName?: string; username?: string; hasPin: boolean };
    isNew: boolean;
  }> {
    if (!DEV_TOKEN) {
      throw new Error('VITE_DEV_TOKEN is not configured');
    }
    // Use the dev token directly as an access token
    this.setToken(DEV_TOKEN);
    // Verify it works by fetching balance (will 401 if invalid)
    try {
      await this.get('/wallet/balance');
    } catch (err: any) {
      this.clearToken();
      throw new Error('Dev token is invalid: ' + err.message);
    }
    // Fetch real user profile to get name, kycStatus, etc.
    try {
      const profile = await this.get('/user/profile');
      return {
        accessToken: DEV_TOKEN,
        user: {
          id: profile.id,
          telegramId: profile.telegramId,
          firstName: profile.firstName || undefined,
          lastName: profile.lastName || undefined,
          username: profile.username || undefined,
          hasPin: profile.hasPin ?? false,
        },
        isNew: false,
      };
    } catch {
      // Profile fetch failed — use minimal fallback
      return {
        accessToken: DEV_TOKEN,
        user: { id: 'dev', telegramId: 'dev', hasPin: false },
        isNew: true,
      };
    }
  }

  /**
   * Setup PIN code (requires valid JWT).
   */
  async setupPin(pin: string): Promise<void> {
    await this.post('/auth/pin/setup', { pin });
  }

  /**
   * Verify PIN code.
   */
  async verifyPin(pin: string): Promise<{ valid: boolean; attemptsLeft: number; locked: boolean }> {
    return this.post('/auth/pin/verify', { pin });
  }

  /**
   * Refresh access token.
   */
  async refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    const result = await this.post('/auth/refresh', { refreshToken });
    this.setToken(result.accessToken);
    return result;
  }

  /**
   * Check if running inside Telegram Mini App.
   */
  static isTelegramEnv(): boolean {
    return !!(window as any).Telegram?.WebApp?.initData;
  }
}

export const api = new ApiClient();
export { API_BASE };
