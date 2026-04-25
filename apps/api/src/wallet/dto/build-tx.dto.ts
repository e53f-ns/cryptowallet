import { IsString, IsNumber, Min, IsIn, Matches } from 'class-validator';

export class BuildTxDto {
  @IsString()
  @IsIn(['TRON_USDT'])
  network: string;

  @IsString()
  @Matches(/^T[1-9A-HJ-NP-Za-km-z]{33}$/, { message: 'Invalid TRON address format' })
  to: string;

  @IsNumber()
  @Min(0.000001)
  amount: number;
}
