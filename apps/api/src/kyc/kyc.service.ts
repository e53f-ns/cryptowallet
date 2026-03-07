import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import * as crypto from 'crypto';

const SUMSUB_BASE = 'https://api.sumsub.com';

interface SumsubConfig {
  appToken: string;
  secretKey: string;
  levelName: string;    // e.g. 'basic-kyc-level'
  webhookSecret: string;
}

@Injectable()
export class KycService {
  private readonly logger = new Logger(KycService.name);
  private config: SumsubConfig;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {
    if (!process.env.SUMSUB_WEBHOOK_SECRET) {
      throw new Error('FATAL: SUMSUB_WEBHOOK_SECRET environment variable is not set. Refusing to start without webhook signature verification.');
    }
    this.config = {
      appToken: process.env.SUMSUB_APP_TOKEN || '',
      secretKey: process.env.SUMSUB_SECRET_KEY || '',
      levelName: process.env.SUMSUB_LEVEL_NAME || 'basic-kyc-level',
      webhookSecret: process.env.SUMSUB_WEBHOOK_SECRET,
    };
  }

  // ==================== INIT KYC ====================

  /**
   * Create Sumsub applicant and return access token for WebSDK
   */
  async initKyc(userId: string): Promise<{
    accessToken: string;
    applicantId: string;
    levelName: string;
  }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('User not found');
    if (user.isBlocked) throw new ForbiddenException('Account blocked');
    if (user.kycStatus === 'VERIFIED') {
      throw new BadRequestException('Уже верифицирован');
    }

    let applicantId = user.kycApplicantId;

    // Create applicant if not exists
    if (!applicantId) {
      applicantId = await this.createApplicant(userId, user.telegramId);
      await this.prisma.user.update({
        where: { id: userId },
        data: { kycApplicantId: applicantId, kycStatus: 'PENDING' },
      });
    }

    // Get access token for WebSDK
    const accessToken = await this.getAccessToken(applicantId, userId);

    return {
      accessToken,
      applicantId,
      levelName: this.config.levelName,
    };
  }

  // ==================== TOKEN ====================

  /**
   * Re-issue Sumsub access token for an existing applicant
   */
  async getToken(userId: string): Promise<{ accessToken: string; applicantId: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('User not found');
    if (!user.kycApplicantId) {
      throw new BadRequestException('KYC not initialized. Call POST /kyc/init first.');
    }

    const accessToken = await this.getAccessToken(user.kycApplicantId, userId);
    return { accessToken, applicantId: user.kycApplicantId };
  }

  // ==================== STATUS ====================

  async getKycStatus(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        kycStatus: true,
        kycLevel: true,
        kycApplicantId: true,
        kycVerifiedAt: true,
        kycRejectReason: true,
      },
    });
    if (!user) throw new BadRequestException('User not found');

    const limits = this.getLimitsForLevel(user.kycLevel);

    return {
      status: user.kycStatus,
      level: user.kycLevel,
      verifiedAt: user.kycVerifiedAt,
      rejectReason: user.kycRejectReason,
      limits,
    };
  }

  // ==================== WEBHOOK ====================

  /**
   * Process Sumsub webhook
   * Events: applicantReviewed, applicantPending, applicantCreated, etc.
   */
  async processWebhook(body: any, signature: string): Promise<void> {
    // Verify signature (webhookSecret is guaranteed at startup)
    const expected = crypto
      .createHmac('sha256', this.config.webhookSecret)
      .update(JSON.stringify(body))
      .digest('hex');

    if (signature !== expected) {
      throw new ForbiddenException('Invalid webhook signature');
    }

    // Idempotency: check if we've processed this webhook
    const webhookId = body.webhookId || `${body.type}_${body.applicantId}_${Date.now()}`;
    const idemKey = `kyc_webhook:${webhookId}`;
    const processed = await this.redis.setnx(idemKey, '1', 86400);
    if (!processed) {
      this.logger.log(`Duplicate webhook ${webhookId}, skipping`);
      return;
    }

    const applicantId = body.applicantId;
    const type = body.type;

    this.logger.log(`Webhook: ${type} for applicant ${applicantId}`);

    // Find user by applicantId
    const user = await this.prisma.user.findFirst({
      where: { kycApplicantId: applicantId },
    });

    if (!user) {
      this.logger.warn(`No user found for applicant ${applicantId}`);
      return;
    }

    switch (type) {
      case 'applicantReviewed': {
        const reviewResult = body.reviewResult;
        const reviewAnswer = reviewResult?.reviewAnswer; // GREEN, RED, ERROR

        if (reviewAnswer === 'GREEN') {
          // Approved!
          await this.prisma.user.update({
            where: { id: user.id },
            data: {
              kycStatus: 'VERIFIED',
              kycLevel: this.determineKycLevel(body),
              kycVerifiedAt: new Date(),
              kycRejectReason: null,
            },
          });

          // Invalidate limit cache
          await this.redis.del(`limits:${user.id}`);

          this.logger.log(`User ${user.id} verified, level: ${this.determineKycLevel(body)}`);

        } else if (reviewAnswer === 'RED') {
          // Rejected
          const rejectLabels = reviewResult?.rejectLabels?.join(', ') || 'Unknown';
          const moderationComment = reviewResult?.moderationComment || '';

          await this.prisma.user.update({
            where: { id: user.id },
            data: {
              kycStatus: 'REJECTED',
              kycRejectReason: `${rejectLabels}. ${moderationComment}`.trim(),
            },
          });

          this.logger.warn(`User ${user.id} rejected: ${rejectLabels}`);

        } else {
          // ERROR or unknown
          await this.prisma.user.update({
            where: { id: user.id },
            data: { kycStatus: 'ERROR' },
          });

          this.logger.error(`User ${user.id} review error: ${reviewAnswer}`);
        }
        break;
      }

      case 'applicantPending': {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { kycStatus: 'PENDING' },
        });
        break;
      }

      case 'applicantOnHold': {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { kycStatus: 'ON_HOLD' },
        });
        break;
      }

      default:
        this.logger.warn(`Unhandled webhook type: ${type}`);
    }
  }

  // ==================== AML SCREENING ====================

  /**
   * Screen a transaction for AML risk
   * Returns risk score 0-100 and whether to block
   */
  async screenTransaction(params: {
    userId: string;
    amount: number;
    fiatAmount: number;
    recipient: string;
    type: string;
  }): Promise<{ score: number; blocked: boolean; reasons: string[] }> {
    const { userId, amount, fiatAmount, recipient, type } = params;
    const reasons: string[] = [];
    let score = 0;

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return { score: 100, blocked: true, reasons: ['User not found'] };

    // Rule 1: Unverified user, large amount
    if (user.kycLevel === 0 && fiatAmount > 3000) {
      score += 40;
      reasons.push('Unverified user, amount > 3000 RUB');
    }

    // Rule 2: New account (< 24h)
    const ageHours = (Date.now() - user.createdAt.getTime()) / 3600000;
    if (ageHours < 24) {
      score += 15;
      reasons.push('Account age < 24h');
    }

    // Rule 3: High-value transaction
    if (fiatAmount > 100000) {
      score += 20;
      reasons.push('High-value transaction > 100K RUB');
    }

    // Rule 4: Rapid transactions (check Redis)
    const recentTxCount = await this.redis.get(`tx_count:${userId}:${this.todayKey()}`);
    if (recentTxCount && parseInt(recentTxCount) > 10) {
      score += 15;
      reasons.push(`High tx frequency: ${recentTxCount} today`);
    }

    // Rule 5: Round amounts (common money laundering pattern)
    if (fiatAmount > 10000 && fiatAmount % 10000 === 0) {
      score += 10;
      reasons.push('Suspicious round amount');
    }

    // Threshold: block if score >= 70
    const blocked = score >= 70;

    if (blocked) {
      this.logger.warn(`AML BLOCKED tx for user ${userId}: score=${score}, reasons=${reasons.join('; ')}`);

      // Flag user for manual review
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          metadata: {
            ...(user.metadata as any || {}),
            amlFlag: { score, reasons, flaggedAt: Date.now() },
          },
        },
      });
    }

    return { score, blocked, reasons };
  }

  // ==================== SUMSUB API ====================

  private async createApplicant(userId: string, telegramId: string | null): Promise<string> {
    const ts = Math.floor(Date.now() / 1000).toString();
    const path = '/resources/applicants?levelName=' + encodeURIComponent(this.config.levelName);
    const body = JSON.stringify({
      externalUserId: userId,
      metadata: [
        { key: 'telegramId', value: telegramId || '' },
      ],
    });

    const sig = this.signRequest(ts, 'POST', path, body);

    const res = await fetch(SUMSUB_BASE + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-App-Token': this.config.appToken,
        'X-App-Access-Ts': ts,
        'X-App-Access-Sig': sig,
      },
      body,
    });

    if (!res.ok) {
      const err = await res.text();
      this.logger.error(`Failed to create applicant: ${err}`);
      throw new BadRequestException('KYC initialization failed');
    }

    const data = await res.json();
    return data.id;
  }

  private async getAccessToken(applicantId: string, userId: string): Promise<string> {
    const ts = Math.floor(Date.now() / 1000).toString();
    const path = `/resources/accessTokens?userId=${userId}&levelName=${encodeURIComponent(this.config.levelName)}`;

    const sig = this.signRequest(ts, 'POST', path, '');

    const res = await fetch(SUMSUB_BASE + path, {
      method: 'POST',
      headers: {
        'X-App-Token': this.config.appToken,
        'X-App-Access-Ts': ts,
        'X-App-Access-Sig': sig,
      },
    });

    if (!res.ok) {
      const err = await res.text();
      this.logger.error(`Failed to get access token: ${err}`);
      throw new BadRequestException('KYC token generation failed');
    }

    const data = await res.json();
    return data.token;
  }

  private signRequest(ts: string, method: string, path: string, body: string): string {
    const data = ts + method.toUpperCase() + path + body;
    return crypto.createHmac('sha256', this.config.secretKey).update(data).digest('hex');
  }

  private determineKycLevel(webhookBody: any): number {
    // Based on Sumsub level name or document types provided
    const levelName = webhookBody?.levelName || '';
    if (levelName.includes('full') || levelName.includes('enhanced')) return 2;
    return 1; // Basic KYC
  }

  private getLimitsForLevel(level: number) {
    const limits: Record<number, any> = {
      0: { perTx: 1000, daily: 5000, monthly: 15000, dailyCount: 5, label: 'Без KYC' },
      1: { perTx: 50000, daily: 150000, monthly: 1000000, dailyCount: 20, label: 'Basic KYC' },
      2: { perTx: 300000, daily: 1000000, monthly: 10000000, dailyCount: 100, label: 'Full KYC' },
    };
    return limits[level] || limits[0];
  }

  private todayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
