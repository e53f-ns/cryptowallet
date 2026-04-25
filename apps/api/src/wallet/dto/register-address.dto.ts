import { IsString, Matches, IsIn } from 'class-validator';

export class RegisterAddressDto {
  @IsString()
  @IsIn(['TRON_USDT'])
  network: string;

  @IsString()
  @Matches(/^T[1-9A-HJ-NP-Za-km-z]{33}$/, { message: 'Invalid TRON address format' })
  address: string;
}
