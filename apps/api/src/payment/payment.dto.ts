import { IsString, IsNotEmpty, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ScanQrDto {
  @ApiProperty({ description: 'Raw QR code data string' })
  @IsString()
  @IsNotEmpty()
  qrData: string;
}

export class PaymentPreviewDto {
  @ApiProperty({ description: 'Raw QR code data string' })
  @IsString()
  @IsNotEmpty()
  qrData: string;

  @ApiProperty({ description: 'Crypto network to pay from (e.g. USDT, BTC)', example: 'USDT' })
  @IsString()
  @IsNotEmpty()
  payNetwork: string;
}

export class PaymentConfirmDto {
  @ApiProperty({ description: 'Payment ID from preview step' })
  @IsString()
  @IsNotEmpty()
  paymentId: string;

  @ApiProperty({ description: 'User PIN code' })
  @IsString()
  @IsNotEmpty()
  pin: string;
}
