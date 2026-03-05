import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from './prisma.service';

export interface AuditParams {
  category: string;
  action: string;
  entityId?: string;
  actor?: string;
  detail?: string | null;
  metadata?: Record<string, any>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Persist an audit event to PostgreSQL. Fire-and-forget safe. */
  async record(params: AuditParams): Promise<void> {
    try {
      await this.prisma.auditEvent.create({
        data: {
          category: params.category,
          action: params.action,
          entityId: params.entityId,
          actor: params.actor,
          detail: params.detail ?? null,
          metadata: params.metadata ?? undefined,
        },
      });
    } catch (err: any) {
      // Never let audit failure break the caller
      this.logger.error(`Audit write failed: ${err.message}`);
    }
  }

  /** Query audit events for a specific entity. */
  async findByEntity(entityId: string, category?: string) {
    return this.prisma.auditEvent.findMany({
      where: {
        entityId,
        ...(category ? { category } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Query webhook audit events optionally filtered by providerTxId in metadata. */
  async findWebhooksByProviderTxId(providerTxId: string) {
    return this.prisma.auditEvent.findMany({
      where: {
        category: 'WEBHOOK',
        metadata: { path: ['providerTxId'], equals: providerTxId },
      },
      orderBy: { createdAt: 'asc' },
    });
  }
}
