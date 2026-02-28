import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaymentService } from './payment.service';

@ApiTags('Payment')
@Controller('payment')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post('parse-qr')
  @ApiOperation({ summary: 'Парсинг QR-кода' })
  @HttpCode(HttpStatus.OK)
  async parseQr(@Body('qrData') qrData: string) {
    return this.paymentService.parseQr(qrData);
  }

  @Post('preview')
  @ApiOperation({ summary: 'Превью платежа с курсом' })
  @HttpCode(HttpStatus.OK)
  async preview(
    @Request() req: any,
    @Body() body: { qrData: string; payNetwork: string },
  ) {
    return this.paymentService.createPreview(
      req.user.id,
      body.qrData,
      body.payNetwork,
    );
  }

  @Post('confirm')
  @ApiOperation({ summary: 'Подтверждение оплаты' })
  @HttpCode(HttpStatus.OK)
  async confirm(
    @Request() req: any,
    @Body() body: { previewId: string; pin: string },
  ) {
    return this.paymentService.confirmPayment(
      req.user.id,
      body.previewId,
      body.pin,
    );
  }

  @Get('status/:id')
  @ApiOperation({ summary: 'Статус платежа' })
  async getStatus(@Request() req: any, @Param('id') id: string) {
    return this.paymentService.getPaymentStatus(req.user.id, id);
  }
}
