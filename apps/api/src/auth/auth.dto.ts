import { IsString, IsNotEmpty, Length, Matches, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class TelegramAuthDto {
  @ApiProperty({ description: 'Telegram Mini App initData string' })
  @IsString()
  @IsNotEmpty()
  initData: string;
}

export class SetupPinDto {
  @ApiProperty({ description: 'PIN-код (4-6 цифр)' })
  @IsString()
  @Length(4, 6)
  @Matches(/^\d+$/, { message: 'PIN должен содержать только цифры' })
  pin: string;
}

export class VerifyPinDto {
  @ApiProperty({ description: 'PIN-код для проверки' })
  @IsString()
  @Length(4, 6)
  @Matches(/^\d+$/, { message: 'PIN должен содержать только цифры' })
  pin: string;
}

export class RefreshTokenDto {
  @ApiProperty({ description: 'Refresh token' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  refreshToken: string;
}
