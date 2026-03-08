import { Controller, Get, Post, Body, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ReferralService } from './referral.service';

class ApplyReferralCodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  code: string;
}

@ApiTags('Referral')
@Controller('referral')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ReferralController {
  constructor(private readonly referralService: ReferralService) {}

  @Get()
  @ApiOperation({ summary: 'Get referral info, stats, and share link' })
  async getInfo(@Request() req: any) {
    return this.referralService.getReferralInfo(req.user.id);
  }

  @Post('apply')
  @ApiOperation({ summary: 'Apply referral code' })
  async applyCode(@Request() req: any, @Body() dto: ApplyReferralCodeDto) {
    return this.referralService.applyReferralCode(req.user.id, dto.code);
  }
}
