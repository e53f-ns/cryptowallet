import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';

// Limits by KYC level (in USDT equivalent)
const LIMITS_BY_KYC: Record<number, { daily: number; monthly: number }> = {
  0: { daily: 50, monthly: 150 },
  1: { daily: 1500, monthly: 10000 },
  2: { daily: 10000, monthly: 100000 },
};

@Injectable()
export class UserService {
  constructor(private readonly prisma: PrismaService) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        limits: true,
        referrals: { select: { id: true } },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const meta = (user.metadata as any) || {};
    const kycLevel = user.kycLevel;
    const kycLimits = LIMITS_BY_KYC[kycLevel] || LIMITS_BY_KYC[0];

    return {
      id: user.id,
      telegramId: user.telegramId,
      firstName: meta.firstName || null,
      lastName: meta.lastName || null,
      username: meta.username || null,
      kycStatus: user.kycStatus,
      kycLevel,
      hasPin: !!user.pinHash,
      referralCode: user.referralCode,
      referralsCount: user.referrals.length,
      createdAt: user.createdAt,
      limits: {
        dailyUsed: user.limits ? Number(user.limits.dailyUsed) : 0,
        dailyLimit: kycLimits.daily,
        monthlyUsed: user.limits ? Number(user.limits.monthlyUsed) : 0,
        monthlyLimit: kycLimits.monthly,
      },
    };
  }

  async updateProfile(userId: string, data: { firstName?: string; lastName?: string; username?: string }) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const meta = (user.metadata as any) || {};
    const updated = { ...meta };
    if (data.firstName !== undefined) updated.firstName = data.firstName;
    if (data.lastName !== undefined) updated.lastName = data.lastName;
    if (data.username !== undefined) updated.username = data.username;

    await this.prisma.user.update({
      where: { id: userId },
      data: { metadata: updated },
    });

    return this.getProfile(userId);
  }
}
