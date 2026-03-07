import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getNotifications(
    userId: string,
    opts: { limit: number; offset: number; unread?: boolean },
  ) {
    const where: any = { userId };
    if (opts.unread) {
      where.read = false;
    }

    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: opts.limit,
        skip: opts.offset,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return {
      notifications,
      total,
      hasMore: opts.offset + notifications.length < total,
    };
  }

  async markAsRead(userId: string, notificationIds: string[]) {
    const result = await this.prisma.notification.updateMany({
      where: { id: { in: notificationIds }, userId },
      data: { read: true },
    });
    return { updated: result.count };
  }

  async markAllAsRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
    return { updated: result.count };
  }

  async markOneAsRead(userId: string, notificationId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { read: true },
    });
    return { updated: result.count };
  }

  async create(data: {
    userId: string;
    type: 'DEPOSIT' | 'WITHDRAWAL' | 'PAYMENT' | 'KYC' | 'SECURITY' | 'SYSTEM' | 'REFERRAL';
    title: string;
    body: string;
    entityId?: string;
  }) {
    return this.prisma.notification.create({ data });
  }
}
