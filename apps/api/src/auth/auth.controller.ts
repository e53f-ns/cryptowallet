import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { PinService } from './pin.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TelegramAuthDto, SetupPinDto, VerifyPinDto, RefreshTokenDto } from './auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly pinService: PinService,
  ) {}

  @Post('telegram')
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: 'Авторизация через Telegram' })
  @HttpCode(HttpStatus.OK)
  async telegramAuth(@Request() req: any, @Body() dto: TelegramAuthDto) {
    return this.authService.authenticateTelegram(dto.initData, req.traceId);
  }

  @Post('pin/setup')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Установка PIN-кода' })
  @HttpCode(HttpStatus.OK)
  async setupPin(@Request() req: any, @Body() dto: SetupPinDto) {
    return this.pinService.setupPin(req.user.id, dto.pin);
  }

  @Post('pin/verify')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Проверка PIN-кода' })
  @HttpCode(HttpStatus.OK)
  async verifyPin(@Request() req: any, @Body() dto: VerifyPinDto) {
    return this.pinService.verifyPin(req.user.id, dto.pin);
  }

  @Post('refresh')
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @ApiOperation({ summary: 'Обновление токена' })
  @HttpCode(HttpStatus.OK)
  async refreshToken(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto.refreshToken);
  }
}
