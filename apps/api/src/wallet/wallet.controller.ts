import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Request,
  Param,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { WalletService } from './wallet.service';
import { RegisterAddressDto } from './dto/register-address.dto';
import { NotifyTxDto } from './dto/notify-tx.dto';
import { BuildTxDto } from './dto/build-tx.dto';
import { RelayTxDto } from './dto/relay-tx.dto';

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

  @Post('register-address')
  @ApiOperation({ summary: 'Register self-custody wallet address' })
  async registerAddress(@Request() req: any, @Body() dto: RegisterAddressDto) {
    return this.walletService.registerSelfCustodyAddress(req.user.id, dto.network, dto.address);
  }

  @Post('notify-tx')
  @ApiOperation({ summary: 'UX hint: notify about self-custody broadcast' })
  async notifyTx(@Request() req: any, @Body() dto: NotifyTxDto) {
    return this.walletService.notifySelfCustodyTx(req.user.id, dto);
  }

  @Post('build-tx')
  @ApiOperation({ summary: 'Build unsigned tx for self-custody signing' })
  async buildTx(@Request() req: any, @Body() dto: BuildTxDto) {
    return this.walletService.buildUnsignedTx(req.user.id, dto);
  }

  @Post('relay')
  @ApiOperation({ summary: 'Relay signed tx from self-custody wallet' })
  async relayTx(@Request() req: any, @Body() dto: RelayTxDto) {
    return this.walletService.relaySignedTx(req.user.id, dto);
  }
}
