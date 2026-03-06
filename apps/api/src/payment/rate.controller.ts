import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { RateService } from './rate.service';

@ApiTags('Rates')
@Controller('rates')
export class RateController {
  constructor(private readonly rateService: RateService) {}

  @Get('usdt-rub')
  @ApiOperation({ summary: 'Get current USDT/RUB exchange rate (aggregated from exchanges)' })
  async getUsdtRub() {
    const result = await this.rateService.getLockedRate('TRON_USDT');
    return {
      pair: 'USDT_RUB',
      rate: result.rate,
      rawRate: result.rawRate,
      spread: result.spread,
      sources: result.sources,
    };
  }

  @Get('ton-rub')
  @ApiOperation({ summary: 'Get current TON/RUB exchange rate (aggregated from exchanges)' })
  async getTonRub() {
    const result = await this.rateService.getLockedRate('TON');
    return {
      pair: 'TON_RUB',
      rate: result.rate,
      rawRate: result.rawRate,
      spread: result.spread,
      sources: result.sources,
    };
  }
}
