import { IsString, IsNotEmpty, IsNumber, IsOptional, ValidateNested, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class WithdrawalMethodDto {
  @ApiProperty({ description: 'Method type (e.g. card, sbp, bank_account)' })
  @IsString()
  @IsNotEmpty()
  type: string;

  @ApiProperty({ description: 'Payment details (card number, phone, account)' })
  @IsString()
  @IsNotEmpty()
  details: string;

  @ApiPropertyOptional({ description: 'Bank name' })
  @IsOptional()
  @IsString()
  bankName?: string;
}

export class WithdrawalPreviewDto {
  @ApiProperty({ description: 'Amount in crypto to withdraw', example: 100 })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({ description: 'Crypto network (e.g. USDT, BTC)', example: 'USDT' })
  @IsString()
  @IsNotEmpty()
  network: string;

  @ApiProperty({ description: 'Withdrawal method details' })
  @ValidateNested()
  @Type(() => WithdrawalMethodDto)
  method: WithdrawalMethodDto;
}

export class WithdrawalConfirmDto {
  @ApiProperty({ description: 'Withdrawal ID from preview step' })
  @IsString()
  @IsNotEmpty()
  withdrawalId: string;

  @ApiProperty({ description: 'User PIN code' })
  @IsString()
  @IsNotEmpty()
  pin: string;
}
