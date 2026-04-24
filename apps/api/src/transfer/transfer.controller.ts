import {
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  Headers,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiHeader } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { TransferService } from './transfer.service';
import { TransferPreviewDto, TransferExecuteDto } from './transfer.dto';

@ApiTags('Transfer')
@Controller('transfer')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class TransferController {
  constructor(private readonly transferService: TransferService) {}

  @Post('preview')
  async preview(
    @Request() req: any,
    @Body() body: TransferPreviewDto,
  ) {
    return this.transferService.preview(req.user.id, body);
  }

  @Post('execute')
  @ApiOperation({ summary: 'Execute transfer: verify PIN, atomic debit+credit' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID for idempotent requests' })
  async execute(
    @Request() req: any,
    @Body() body: TransferExecuteDto,
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency-Key header is required');
    }
    return this.transferService.execute(
      req.user.id,
      body,
      idempotencyKey,
    );
  }
}
