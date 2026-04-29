import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { RedisService } from '../redis.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const path = req.path || req.url || '';

    // Skip rate limiting for health, docs, and static
    if (path.includes('/health') || path.includes('/docs') || path.includes('/swagger')) {
      return true;
    }

    try {
      const userId = req.user?.id || req.ip || 'anon';
      // Group by route prefix, not full path (prevents per-parameter buckets)
      const routeKey = path.split('/').slice(0, 4).join('/');
      const key = `ratelimit:${userId}:${routeKey}`;

      const count = await this.redis.incr(key);
      if (count === 1) await this.redis.expire(key, 60);

      const limit = this.getLimit(path);
      if (count > limit) {
        throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
      }
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(`Rate limit check failed: ${(err as Error).message}`);
      // Fail-closed for financial operations when Redis is down
      if (this.isFinancialRoute(path)) {
        throw new HttpException('Service temporarily unavailable', HttpStatus.SERVICE_UNAVAILABLE);
      }
      // Fail-open for non-financial routes
    }
    return true;
  }

  private isFinancialRoute(path: string): boolean {
    return (
      path.includes('/payment/confirm') ||
      path.includes('/withdrawal/confirm') ||
      path.includes('/transfer/execute')
    );
  }

  private getLimit(path: string): number {
    if (path.includes('/auth/')) return 30;
    if (path.includes('/payment/confirm')) return 10;
    if (path.includes('/payment/')) return 60;
    if (path.includes('/withdrawal/confirm')) return 5;
    if (path.includes('/withdrawal/')) return 30;
    if (path.includes('/transfer/execute')) return 10;
    if (path.includes('/transfer/')) return 30;
    if (path.includes('/wallet/')) return 120;
    return 120;
  }
}
