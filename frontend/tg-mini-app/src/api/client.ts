const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';
const DEV_TOKEN = import.meta.env.VITE_DEV_TOKEN || '';

type UnauthorizedHandler = () => void;

class ApiClient {
  private token: string | null = null;
  private onUnauthorized: UnauthorizedHandler | null = null;

  setToken(token: string) {
    this.token = token;
  }

  getToken(): string | null {
    return this.token;
  }

  clearToken() {
    this.token = null;
  }

  setOnUnauthorized(handler: UnauthorizedHandler) {
    this.onUnauthorized = handler;
  }

  async request(path: string, options: RequestInit = {}): Promise<any> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });

    const json = await response.json().catch(() => null);

    // Handle 401 — trigger logout
    if (response.status === 401) {
      this.token = null;
      this.onUnauthorized?.();
      const errMsg = json?.error?.message;
      throw new Error(
        Array.isArray(errMsg) ? errMsg[0] : errMsg || 'Unauthorized',
      );
    }

    if (!response.ok) {
      // Unified error format: { success: false, data: null, error: { message, statusCode } }
      const errMsg = json?.error?.message;
      throw new Error(
        Array.isArray(errMsg) ? errMsg[0] : errMsg || `HTTP ${response.status}`,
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

  /**
   * Authenticate via Telegram initData.
   * Returns { accessToken, refreshToken, user, isNew }.
   */
  async authTelegram(): Promise<{
    accessToken: string;
    refreshToken?: string;
    user: { id: string; telegramId: string; hasPin: boolean; kycStatus: string; referralCode: string };
    isNew: boolean;
  }> {
    const tg = (window as any).Telegram?.WebApp;
    if (!tg?.initData) {
      throw new Error('Telegram WebApp not available');
    }

    const result = await this.post('/auth/telegram', {
      initData: tg.initData,
    });

    this.token = result.accessToken;
    return result;
  }

  /**
   * Dev-mode auth: use a pre-configured test token from VITE_DEV_TOKEN.
   * Skips Telegram validation entirely — backend must accept this token.
   */
  async authDev(): Promise<{
    accessToken: string;
    user: { id: string; telegramId: string; hasPin: boolean };
    isNew: boolean;
  }> {
    if (!DEV_TOKEN) {
      throw new Error('VITE_DEV_TOKEN is not configured');
    }
    // Use the dev token directly as an access token
    this.token = DEV_TOKEN;
    // Verify it works by fetching balance (will 401 if invalid)
    try {
      await this.get('/wallet/balance');
    } catch (err: any) {
      this.token = null;
      throw new Error('Dev token is invalid: ' + err.message);
    }
    return {
      accessToken: DEV_TOKEN,
      user: { id: 'dev', telegramId: 'dev', hasPin: false },
      isNew: true,
    };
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
    this.token = result.accessToken;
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
