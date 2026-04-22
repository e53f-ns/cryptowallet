import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { RedisService } from '../redis.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const userId = req.user?.id || req.ip;
    const key = `ratelimit:${userId}:${req.path}`;

    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, 60);

    const limit = this.getLimit(req.path);
    if (count > limit) {
      throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private getLimit(path: string): number {
    if (path.includes('/auth/')) return 10;
    if (path.includes('/payment/')) return 20;
    if (path.includes('/withdrawal/')) return 5;
    if (path.includes('/transfer/')) return 15;
    return 60;
  }
}
