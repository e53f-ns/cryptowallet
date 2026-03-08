import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';

const REFERRAL_BONUS_PERCENT = 0.5; // 0.5% of referee's payments
const ACTIVATION_PAYMENTS = 3;       // referee must make 3 payments
const MAX_BONUS_PER_REFERRAL = 1000; // max 1000 RUB per referral

@Injectable()
export class ReferralService {
  private readonly logger = new Logger(ReferralService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Get referral info for user
   */
  async getReferralInfo(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referralCode: true, referredBy: true },
    });
    if (!user) throw new BadRequestException('User not found');

    // Count referrals
    const referrals = await this.prisma.referral.findMany({
      where: { referrerId: userId },
      orderBy: { createdAt: 'desc' },
    });

    const active = referrals.filter(r => r.status === 'ACTIVE').length;
    const pending = referrals.filter(r => r.status === 'PENDING').length;
    const totalBonus = referrals.reduce((s, r) => s + Number(r.bonusPaid), 0);

    // Generate share link
    const botUsername = this.config.get<string>('TELEGRAM_BOT_USERNAME', 'CryptoWalletBot');
    const shareLink = `https://t.me/${botUsername}?start=ref_${user.referralCode}`;

    return {
      referralCode: user.referralCode,
      shareLink,
      shareText: `💰 Я пользуюсь CryptoWallet — оплачиваю покупки криптой! Присоединяйся: ${shareLink}`,
      stats: {
        total: referrals.length,
        active,
        pending,
        totalBonus: totalBonus.toFixed(2),
        bonusCurrency: 'RUB',
      },
      conditions: {
        bonusPercent: `${REFERRAL_BONUS_PERCENT}%`,
        activationPayments: ACTIVATION_PAYMENTS,
        maxBonusPerReferral: MAX_BONUS_PER_REFERRAL,
        description: `Получайте ${REFERRAL_BONUS_PERCENT}% от платежей приглашённых друзей. Бонус начисляется после ${ACTIVATION_PAYMENTS} платежей.`,
      },
      referrals: referrals.slice(0, 20).map(r => ({
        id: r.id,
        status: r.status,
        bonusPaid: Number(r.bonusPaid).toFixed(2),
        createdAt: r.createdAt,
      })),
      isReferred: !!user.referredBy,
    };
  }

  /**
   * Apply referral code during registration
   */
  async applyReferralCode(userId: string, code: string) {
    const referrer = await this.prisma.user.findUnique({
      where: { referralCode: code },
    });

    if (!referrer) throw new BadRequestException('Неверный реферальный код');
    if (referrer.id === userId) throw new BadRequestException('Нельзя использовать свой код');

    // Check not already referred
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (user?.referredBy) throw new BadRequestException('Реферальный код уже применён');

    // Create referral
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { referredBy: referrer.id },
      }),
      this.prisma.referral.create({
        data: {
          referrerId: referrer.id,
          refereeId: userId,
          status: 'PENDING',
        },
      }),
    ]);

    return { success: true, message: 'Реферальный код применён!' };
  }

  /**
   * Process referral bonus after a successful payment
   * Called by PaymentService after SETTLED
   */
  async processPaymentBonus(userId: string, paymentFiatAmount: number) {
    // Find if this user was referred
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referredBy: true },
    });

    if (!user?.referredBy) return;

    // Find the referral record
    const referral = await this.prisma.referral.findFirst({
      where: { refereeId: userId },
    });

    if (!referral) return;

    // Activate referral if still pending
    if (referral.status === 'PENDING') {
      // Count referee's completed payments
      const paymentCount = await this.prisma.transaction.count({
        where: {
          userId,
          type: 'PAYMENT_QR',
          status: 'COMPLETED',
        },
      });

      if (paymentCount >= ACTIVATION_PAYMENTS) {
        await this.prisma.referral.update({
          where: { id: referral.id },
          data: { status: 'ACTIVE' },
        });
      } else {
        return; // Not activated yet
      }
    }

    if (referral.status !== 'ACTIVE' && referral.status !== 'PENDING') return;

    // Check bonus cap
    const currentBonus = Number(referral.bonusPaid);
    if (currentBonus >= MAX_BONUS_PER_REFERRAL) return;

    // Calculate bonus
    const bonus = Math.min(
      paymentFiatAmount * (REFERRAL_BONUS_PERCENT / 100),
      MAX_BONUS_PER_REFERRAL - currentBonus,
    );

    if (bonus <= 0) return;

    // Credit bonus to referrer via ledger + update referral record atomically
    const referrerWallet = await this.prisma.wallet.findFirst({
      where: { userId: user.referredBy, network: 'TRON_USDT' },
    });

    if (!referrerWallet) {
      this.logger.warn(`Referrer ${user.referredBy} has no TRON_USDT wallet — skipping bonus`);
      return;
    }

    const bonusUsdt = bonus / (paymentFiatAmount > 0 ? paymentFiatAmount : 1); // approximate USDT
    const reference = `referral:${referral.id}:${Date.now()}`;

    await this.prisma.$transaction(async (tx) => {
      // Get current balance
      const lastEntry = await tx.ledgerEntry.findFirst({
        where: { userId: user.referredBy!, walletId: referrerWallet.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { balance: true },
      });
      const currentBalance = lastEntry ? Number(lastEntry.balance) : 0;

      // Create ledger credit entry
      await tx.ledgerEntry.create({
        data: {
          userId: user.referredBy!,
          walletId: referrerWallet.id,
          type: 'CREDIT',
          amount: bonusUsdt,
          balance: currentBalance + bonusUsdt,
          reference,
          metadata: { type: 'referral_bonus', refereeId: userId, fiatBonus: bonus },
        },
      });

      // Update referral bonus total
      await tx.referral.update({
        where: { id: referral.id },
        data: { bonusPaid: { increment: bonus } },
      });
    });

    this.logger.log(`Bonus ${bonus.toFixed(2)} RUB (${bonusUsdt.toFixed(4)} USDT) credited to referrer ${user.referredBy} for payment by ${userId}`);
  }
}
