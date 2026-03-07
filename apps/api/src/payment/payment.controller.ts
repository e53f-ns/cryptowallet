import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Headers,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  Sse,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaymentService } from './payment.service';
import { QrParserService } from './qr-parser.service';
import { ScanQrDto, PaymentPreviewDto, PaymentConfirmDto } from './payment.dto';
import { Observable, interval, map, takeWhile, switchMap, from } from 'rxjs';

@ApiTags('Payment')
@Controller('payment')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly qrParser: QrParserService,
  ) {}

  @Post('scan')
  @ApiOperation({ summary: 'Parse QR code and return structured data' })
  @HttpCode(HttpStatus.OK)
  async scan(@Body() dto: ScanQrDto) {
    const parsed = this.qrParser.parse(dto.qrData);
    if (!parsed.isValid) {
      throw new BadRequestException('Невалидный QR-код');
    }
    return parsed;
  }

  @Post('preview')
  @ApiOperation({ summary: 'Parse QR, calculate amounts, lock rate (30s)' })
  @HttpCode(HttpStatus.OK)
  async preview(
    @Request() req: any,
    @Body() dto: PaymentPreviewDto,
  ) {
    return this.paymentService.createPreview(
      req.user.id,
      dto.qrData,
      dto.payNetwork,
      req.traceId,
    );
  }

  @Post('confirm')
  @ApiOperation({ summary: 'Verify PIN, create HOLD, enqueue settlement' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID for idempotent requests' })
  @HttpCode(HttpStatus.OK)
  async confirm(
    @Request() req: any,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() dto: PaymentConfirmDto,
  ) {
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency-Key header is required');
    }
    return this.paymentService.confirmPayment(
      req.user.id,
      dto.paymentId,
      dto.pin,
      idempotencyKey,
      req.traceId,
    );
  }

  @Get(':paymentId/status')
  @ApiOperation({ summary: 'Get payment status' })
  async getStatus(
    @Request() req: any,
    @Param('paymentId') paymentId: string,
  ) {
    return this.paymentService.getPaymentStatus(req.user.id, paymentId);
  }

  @Sse(':paymentId/events')
  @ApiOperation({ summary: 'SSE stream for real-time payment status updates' })
  events(
    @Request() req: any,
    @Param('paymentId') paymentId: string,
  ): Observable<MessageEvent> {
    const userId = req.user.id;

    // Poll every 1s, emit on status change, stop when terminal state
    let lastStatus = '';

    return interval(1000).pipe(
      switchMap(() =>
        from(this.paymentService.getPaymentStatus(userId, paymentId)),
      ),
      map((status): MessageEvent => {
        const changed = status.status !== lastStatus;
        lastStatus = status.status;
        return {
          data: JSON.stringify({
            status: status.status,
            changed,
            timestamp: new Date().toISOString(),
            settledAt: status.settledAt,
            failureReason: status.failureReason,
          }),
        } as MessageEvent;
      }),
      takeWhile(
        (event) => {
          if (!lastStatus) return true;
          const terminal = ['COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED'];
          return !terminal.includes(lastStatus);
        },
        true, // include the terminal event
      ),
    );
  }
}
