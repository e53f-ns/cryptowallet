import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards, Request, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { NotificationService } from './notification.service';
import { MarkNotificationsReadDto } from './notification.dto';

@ApiTags('Notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'Get user notifications' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiQuery({ name: 'unread', required: false, type: Boolean })
  async getNotifications(
    @Request() req: any,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
    @Query('unread') unread?: string,
  ) {
    return this.notificationService.getNotifications(req.user.id, {
      limit: Number(limit) || 20,
      offset: Number(offset) || 0,
      unread: unread === 'true',
    });
  }

  @Patch('read')
  @ApiOperation({ summary: 'Mark notifications as read (batch)' })
  @HttpCode(HttpStatus.OK)
  async markAsRead(
    @Request() req: any,
    @Body() dto: MarkNotificationsReadDto,
  ) {
    if (dto.all) {
      return this.notificationService.markAllAsRead(req.user.id);
    }
    return this.notificationService.markAsRead(req.user.id, dto.notificationIds || []);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  @HttpCode(HttpStatus.OK)
  async readAll(@Request() req: any) {
    return this.notificationService.markAllAsRead(req.user.id);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark single notification as read' })
  @HttpCode(HttpStatus.OK)
  async markOneAsRead(
    @Request() req: any,
    @Param('id') id: string,
  ) {
    return this.notificationService.markOneAsRead(req.user.id, id);
  }
}
