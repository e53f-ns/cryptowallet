import {
  Controller,
  Get,
  UseGuards,
  Request,
  Param,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { WalletService } from './wallet.service';

@ApiTags('Wallet')
@Controller('wallet')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Get('balance')
  @ApiOperation({ summary: 'Баланс всех кошельков' })
  async getBalance(@Request() req: any) {
    return this.walletService.getBalance(req.user.id);
  }

  @Get('deposit/:network')
  @ApiOperation({ summary: 'Адрес для пополнения' })
  async getDepositAddress(
    @Request() req: any,
    @Param('network') network: string,
  ) {
    return this.walletService.getDepositAddress(req.user.id, network);
  }

  @Get('transactions')
  @ApiOperation({ summary: 'История транзакций' })
  async getTransactions(
    @Request() req: any,
    @Query('limit') limit?: number,
    @Query('offset') offset?: number,
    @Query('type') type?: string,
  ) {
    return this.walletService.getTransactions(req.user.id, {
      limit: limit || 20,
      offset: offset || 0,
      type,
    });
  }

  @Get('transactions/:id')
  @ApiOperation({ summary: 'Детали транзакции' })
  async getTransaction(@Request() req: any, @Param('id') id: string) {
    return this.walletService.getTransaction(req.user.id, id);
  }
}
