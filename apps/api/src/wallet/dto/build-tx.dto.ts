import { IsString, IsNumber, Min, IsIn } from 'class-validator';

export class BuildTxDto {
  @IsString()
  @IsIn(['TRON_USDT'])
  network: string;

  @IsString()
  to: string;

  @IsNumber()
  @Min(0.000001)
  amount: number;
}
