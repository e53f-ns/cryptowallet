import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { PinService } from './pin.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TelegramAuthDto, SetupPinDto, VerifyPinDto } from './auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly pinService: PinService,
  ) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Текущий пользователь' })
  async getMe(@Request() req: any) {
    return req.user;
  }

  @Post('telegram')
  @ApiOperation({ summary: 'Авторизация через Telegram' })
  @HttpCode(HttpStatus.OK)
  async telegramAuth(@Request() req: any, @Body() dto: TelegramAuthDto) {
    return this.authService.authenticateTelegram(dto.initData, req.traceId);
  }

  @Post('pin/setup')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Установка PIN-кода' })
  @HttpCode(HttpStatus.OK)
  async setupPin(@Request() req: any, @Body() dto: SetupPinDto) {
    return this.pinService.setupPin(req.user.id, dto.pin);
  }

  @Post('pin/verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Проверка PIN-кода' })
  @HttpCode(HttpStatus.OK)
  async verifyPin(@Request() req: any, @Body() dto: VerifyPinDto) {
    return this.pinService.verifyPin(req.user.id, dto.pin);
  }

  @Post('dev-login')
  @ApiOperation({ summary: '[DEV ONLY] Создать/получить тестовый аккаунт без Telegram' })
  @HttpCode(HttpStatus.OK)
  async devLogin() {
    if ((process.env.NODE_ENV || 'development') !== 'development') {
      throw new ForbiddenException('Not available outside development');
    }
    return this.authService.devLogin();
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Обновление токена' })
  @HttpCode(HttpStatus.OK)
  async refreshToken(@Body('refreshToken') refreshToken: string) {
    return this.authService.refreshToken(refreshToken);
  }
}
