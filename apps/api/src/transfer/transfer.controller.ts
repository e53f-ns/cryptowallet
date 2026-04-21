import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  Headers,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TransferService } from './transfer.service';

@ApiTags('Transfer')
@Controller('transfer')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class TransferController {
  constructor(private readonly transferService: TransferService) {}

  @Post('preview')
  async preview(
    @Request() req: any,
    @Body() body: { recipientTelegramId: string; amount: number; network: string },
  ) {
    return this.transferService.preview(req.user.id, body);
  }

  @Post('execute')
  async execute(
    @Request() req: any,
    @Body()
    body: {
      recipientId: string;
      amount: number;
      network: string;
      pin: string;
    },
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    return this.transferService.execute(
      req.user.id,
      body,
      idempotencyKey || `${req.user.id}:${Date.now()}`,
    );
  }
}
