import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get notifications for a user
   * TODO: Implement full notification persistence (currently uses in-memory stubs)
   */
  async getNotifications(userId: string, opts: { limit: number; offset: number }) {
    // TODO: Replace with Prisma query when Notification model is added to schema
    this.logger.log(`Fetching notifications for user ${userId}`);
    return {
      notifications: [],
      total: 0,
      hasMore: false,
    };
  }

  /**
   * Mark notifications as read
   * TODO: Implement when Notification model is added to schema
   */
  async markAsRead(userId: string, notificationIds: string[]) {
    this.logger.log(`Marking ${notificationIds.length} notifications as read for user ${userId}`);
    return { updated: notificationIds.length };
  }

  /**
   * Mark all notifications as read
   * TODO: Implement when Notification model is added to schema
   */
  async markAllAsRead(userId: string) {
    this.logger.log(`Marking all notifications as read for user ${userId}`);
    return { updated: 0 };
  }
}
