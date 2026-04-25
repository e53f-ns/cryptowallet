import { IsString, IsOptional, IsIn } from 'class-validator';

export class NotifyTxDto {
  @IsString()
  txHash: string;

  @IsString()
  @IsIn(['TRON_USDT'])
  network: string;

  @IsString()
  amount: string;

  @IsString()
  @IsOptional()
  recipient?: string;
}
