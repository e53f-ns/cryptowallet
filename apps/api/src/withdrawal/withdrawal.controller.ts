import { Controller, Post, Get, Body, Param, Headers, UseGuards, Request, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { WithdrawalService } from './withdrawal.service';

@ApiTags('Withdrawal')
@Controller('withdrawal')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class WithdrawalController {
  constructor(private readonly withdrawalService: WithdrawalService) {}

  @Get('methods')
  @ApiOperation({ summary: 'Get available withdrawal methods and limits' })
  async getMethods(@Request() req: any) {
    return this.withdrawalService.getMethods(req.user.id);
  }

  @Post('preview')
  @ApiOperation({ summary: 'Preview withdrawal: calculate amounts, lock rate' })
  @HttpCode(HttpStatus.OK)
  async preview(
    @Request() req: any,
    @Body() body: { amount: number; network: string; method: { type: string; details: string; bankName?: string } },
  ) {
    return this.withdrawalService.preview(req.user.id, {
      amount: body.amount,
      network: body.network,
      method: body.method as any,
    });
  }

  @Post('confirm')
  @ApiOperation({ summary: 'Confirm withdrawal: PIN + HOLD + enqueue' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @HttpCode(HttpStatus.OK)
  async confirm(
    @Request() req: any,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() body: { withdrawalId: string; pin: string },
  ) {
    return this.withdrawalService.confirm(req.user.id, body.withdrawalId, body.pin, idempotencyKey, req.traceId);
  }

  @Get(':withdrawalId/status')
  @ApiOperation({ summary: 'Get withdrawal status' })
  async getStatus(@Request() req: any, @Param('withdrawalId') withdrawalId: string) {
    return this.withdrawalService.getStatus(req.user.id, withdrawalId);
  }
}
