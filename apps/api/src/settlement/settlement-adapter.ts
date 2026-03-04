import * as crypto from 'crypto';

/**
 * Settlement Adapter Layer
 *
 * Abstract interface for any fiat payout provider.
 * Swap implementation in 1 day without touching core logic.
 *
 * Supported future providers:
 * - Tinkoff Business API
 * - Modulbank API
 * - YooKassa Payouts
 * - T-Bank (ex-Tinkoff) SBP API
 * - Manual bank transfer (operator-driven)
 */

// ============ INTERFACES ============

export enum PayoutMethod {
  SBP = 'SBP',
  CARD = 'CARD',
  BANK_ACCOUNT = 'BANK_ACCOUNT',
}

export enum PayoutStatus {
  CREATED = 'CREATED',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export interface CreatePayoutRequest {
  paymentId: string;         // Our internal payment ID (idempotency)
  amount: number;            // RUB
  method: PayoutMethod;
  recipient: string;         // Phone (SBP), card number, or account
  bankId?: string;           // SBP bank ID (e.g. "100000000004" = Sber)
  description?: string;
  metadata?: Record<string, any>;
}

export interface PayoutResult {
  providerTxId: string;      // Provider's transaction ID
  status: PayoutStatus;
  amount: number;
  fee?: number;              // Provider's fee if any
  completedAt?: Date;
  rawResponse?: any;         // Full provider response for audit
}

export interface WebhookPayload {
  eventId: string;
  eventTimestamp: number; // unix seconds
  providerTxId: string;
  status: PayoutStatus;
  amount: number;
  fee?: number;
  completedAt?: Date;
  errorCode?: string;
  errorMessage?: string;
  raw: any;
}

/**
 * Abstract payout provider.
 * Implement this for each bank partner.
 */
export interface IPayoutProvider {
  readonly name: string;
  readonly supportedMethods: PayoutMethod[];

  /** Create a payout. Must be idempotent by paymentId. */
  createPayout(req: CreatePayoutRequest): Promise<PayoutResult>;

  /** Poll payout status (for providers without webhooks). */
  getStatus(providerTxId: string): Promise<PayoutResult>;

  /** Parse and validate incoming webhook. Returns null if invalid. */
  parseWebhook(headers: Record<string, string>, body: any): Promise<WebhookPayload | null>;

  /** Verify webhook signature. */
  verifySignature(headers: Record<string, string>, rawBody: string): boolean;

  /** Get current pool/account balance (if provider supports it). */
  getPoolBalance?(): Promise<number>;

  /** Health check. */
  healthCheck(): Promise<boolean>;
}

// ============ STUB PROVIDER (Dev/Test) ============

export class StubPayoutProvider implements IPayoutProvider {
  readonly name = 'stub';
  readonly supportedMethods = [PayoutMethod.SBP, PayoutMethod.CARD];

  private store = new Map<string, PayoutResult>();
  private idempotencyStore = new Map<string, PayoutResult>();
  private webhookSecret = process.env.PAYOUT_WEBHOOK_SECRET || process.env.SUMSUB_WEBHOOK_SECRET || '';

  async createPayout(req: CreatePayoutRequest): Promise<PayoutResult> {
    // Idempotency: same paymentId → same result
    const existing = this.idempotencyStore.get(req.paymentId);
    if (existing) return existing;

    await this.delay(200 + Math.random() * 500);

    const roll = Math.random();
    const providerTxId = `STUB_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let result: PayoutResult;

    if (roll > 0.05) {
      result = {
        providerTxId,
        status: PayoutStatus.COMPLETED,
        amount: req.amount,
        fee: Math.round(req.amount * 0.001 * 100) / 100, // 0.1% fee
        completedAt: new Date(),
      };
    } else {
      result = {
        providerTxId,
        status: PayoutStatus.FAILED,
        amount: req.amount,
        rawResponse: { error: 'Simulated failure' },
      };
    }

    this.store.set(providerTxId, result);
    this.idempotencyStore.set(req.paymentId, result);
    return result;
  }

  async getStatus(providerTxId: string): Promise<PayoutResult> {
    const result = this.store.get(providerTxId);
    if (!result) {
      return { providerTxId, status: PayoutStatus.FAILED, amount: 0, rawResponse: { error: 'Not found' } };
    }
    return result;
  }

  async parseWebhook(headers: Record<string, string>, body: any): Promise<WebhookPayload | null> {
    if (!body?.providerTxId) return null;
    const eventId = String(body.eventId || `${body.providerTxId}:${body.status || PayoutStatus.COMPLETED}:${body.amount || 0}`);
    const eventTimestamp = Number(body.timestamp || headers['x-webhook-timestamp'] || Math.floor(Date.now() / 1000));
    return {
      eventId,
      eventTimestamp,
      providerTxId: body.providerTxId,
      status: body.status || PayoutStatus.COMPLETED,
      amount: body.amount || 0,
      completedAt: new Date(),
      raw: body,
    };
  }

  verifySignature(headers: Record<string, string>, rawBody: string): boolean {
    if (!this.webhookSecret) return false;
    const signature = headers['x-webhook-signature'] || headers['x-signature'];
    if (!signature) return false;

    const expected = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest('hex');

    try {
      return crypto.timingSafeEqual(Buffer.from(String(signature)), Buffer.from(expected));
    } catch {
      return false;
    }
  }

  async getPoolBalance(): Promise<number> {
    return 500000; // 500K RUB stub
  }

  async healthCheck(): Promise<boolean> {
    return true;
  }

  private delay(ms: number) { return new Promise(r => setTimeout(r, ms)); }
}

// ============ TINKOFF SKELETON ============

export class TinkoffPayoutProvider implements IPayoutProvider {
  readonly name = 'tinkoff';
  readonly supportedMethods = [PayoutMethod.SBP, PayoutMethod.CARD, PayoutMethod.BANK_ACCOUNT];

  private apiUrl: string;
  private apiKey: string;
  private secretKey: string;

  constructor() {
    this.apiUrl = process.env.TINKOFF_API_URL || 'https://business.tinkoff.ru/openapi';
    this.apiKey = process.env.TINKOFF_API_KEY || '';
    this.secretKey = process.env.TINKOFF_SECRET_KEY || '';
  }

  async createPayout(req: CreatePayoutRequest): Promise<PayoutResult> {
    // TODO: Real Tinkoff Business API call
    // POST /api/v1/payment
    // Headers: Authorization: Bearer {apiKey}
    // Body: { amount, purpose, recipientAccount/phone, bankId }
    throw new Error('Tinkoff provider not yet configured. Set TINKOFF_API_KEY.');
  }

  async getStatus(providerTxId: string): Promise<PayoutResult> {
    // TODO: GET /api/v1/payment/{id}
    throw new Error('Tinkoff provider not yet configured.');
  }

  async parseWebhook(headers: Record<string, string>, body: any): Promise<WebhookPayload | null> {
    if (!this.verifySignature(headers, JSON.stringify(body))) return null;
    // TODO: Map real Tinkoff webhook fields to WebhookPayload
    if (!body?.providerTxId) return null;
    return {
      eventId: String(body.eventId || body.providerTxId),
      eventTimestamp: Number(body.timestamp || Math.floor(Date.now() / 1000)),
      providerTxId: body.providerTxId,
      status: body.status || PayoutStatus.PROCESSING,
      amount: Number(body.amount || 0),
      raw: body,
    };
  }

  verifySignature(headers: Record<string, string>, rawBody: string): boolean {
    // TODO: HMAC-SHA256 verification with secretKey
    // const expected = crypto.createHmac('sha256', this.secretKey).update(rawBody).digest('hex');
    // return headers['x-tinkoff-signature'] === expected;
    return false;
  }

  async getPoolBalance(): Promise<number> {
    // TODO: GET /api/v1/bank-accounts
    return 0;
  }

  async healthCheck(): Promise<boolean> {
    return !!this.apiKey;
  }
}

// ============ PROVIDER FACTORY ============

export type ProviderName = 'stub' | 'tinkoff';

const providers: Record<ProviderName, () => IPayoutProvider> = {
  stub: () => new StubPayoutProvider(),
  tinkoff: () => new TinkoffPayoutProvider(),
};

let activeProvider: IPayoutProvider | null = null;

export function getPayoutProvider(): IPayoutProvider {
  if (activeProvider) return activeProvider;
  const name = (process.env.PAYOUT_PROVIDER || 'stub') as ProviderName;

  if ((process.env.NODE_ENV || 'development') === 'production' && name === 'stub') {
    throw new Error('PAYOUT_PROVIDER=stub is forbidden in production');
  }

  activeProvider = providers[name]();
  console.log(`[Settlement] Using payout provider: ${activeProvider.name}`);
  return activeProvider;
}

export function setPayoutProvider(provider: IPayoutProvider) {
  activeProvider = provider;
  console.log(`[Settlement] Switched to payout provider: ${provider.name}`);
}
