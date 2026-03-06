import { Controller, Get, Patch, Body, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { NotificationService } from './notification.service';

@ApiTags('Notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'Get user notifications' })
  async getNotifications(
    @Request() req: any,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
  ) {
    return this.notificationService.getNotifications(req.user.id, {
      limit: limit || 20,
      offset: offset || 0,
    });
  }

  @Patch('read')
  @ApiOperation({ summary: 'Mark notifications as read' })
  async markAsRead(
    @Request() req: any,
    @Body() body: { notificationIds?: string[]; all?: boolean },
  ) {
    if (body.all) {
      return this.notificationService.markAllAsRead(req.user.id);
    }
    return this.notificationService.markAsRead(req.user.id, body.notificationIds || []);
  }
}
