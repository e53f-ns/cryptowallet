import { IsString, IsObject } from 'class-validator';

export class RelayTxDto {
  @IsObject()
  signedTx: any;

  @IsString()
  paymentId: string;
}
