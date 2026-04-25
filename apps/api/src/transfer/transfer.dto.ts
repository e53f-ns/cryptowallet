import { IsString, IsNumber, Min, Max, IsIn } from 'class-validator';

export class TransferPreviewDto {
  @IsString()
  recipientTelegramId: string;

  @IsNumber()
  @Min(0.01)
  @Max(1_000_000)
  amount: number;

  @IsIn(['TRON_USDT', 'TON'])
  network: string;
}

export class TransferExecuteDto {
  @IsString()
  recipientId: string;

  @IsNumber()
  @Min(0.01)
  @Max(1_000_000)
  amount: number;

  @IsIn(['TRON_USDT', 'TON'])
  network: string;

  @IsString()
  pin: string;
}
