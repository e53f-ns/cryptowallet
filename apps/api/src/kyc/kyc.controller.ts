import {
  Controller,
  Post,
  Get,
  Body,
  Headers,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { KycService } from './kyc.service';

@ApiTags('KYC')
@Controller('kyc')
export class KycController {
  constructor(private readonly kycService: KycService) {}

  @Post('init')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Initialize KYC verification — returns Sumsub access token' })
  @HttpCode(HttpStatus.OK)
  async initKyc(@Request() req: any) {
    return this.kycService.initKyc(req.user.id);
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get KYC verification status and limits' })
  async getStatus(@Request() req: any) {
    return this.kycService.getKycStatus(req.user.id);
  }

  @Get('token')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get Sumsub access token for WebSDK (re-issue without creating a new applicant)' })
  async getToken(@Request() req: any) {
    return this.kycService.getToken(req.user.id);
  }

  @Post('webhook')
  @ApiOperation({ summary: 'Sumsub webhook handler (server-to-server)' })
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Body() body: any,
    @Headers('x-payload-digest') signature: string,
  ) {
    await this.kycService.processWebhook(body, signature || '');
    return { ok: true };
  }
}
