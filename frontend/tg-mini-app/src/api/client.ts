const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

class ApiClient {
  private token: string | null = null;

  setToken(token: string) {
    this.token = token;
  }

  getToken(): string | null {
    return this.token;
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
   * Authenticate via Telegram initData
   */
  async authTelegram(): Promise<{ accessToken: string; token?: string; user: any; isNew: boolean }> {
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
}

export const api = new ApiClient();
