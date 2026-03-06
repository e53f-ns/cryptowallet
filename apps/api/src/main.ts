import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { ResponseInterceptor } from './common/response.interceptor';
import { GlobalExceptionFilter } from './common/http-exception.filter';

function requireNodeEnv(): string {
  const env = process.env.NODE_ENV;
  if (!env) {
    console.error('FATAL: NODE_ENV is not set. Set it to "production", "staging", or "development" explicitly.');
    process.exit(1);
  }
  return env;
}

function runPreflightOrThrow() {
  const env = requireNodeEnv();
  if (env !== 'production') return;

  const errors: string[] = [];

  if (!process.env.VAULT_ADDR || !process.env.VAULT_TOKEN) {
    errors.push('Vault is required in production (VAULT_ADDR + VAULT_TOKEN)');
  }

  const payout = process.env.PAYOUT_PROVIDER || 'stub';
  if (payout === 'stub') {
    errors.push('PAYOUT_PROVIDER=stub is forbidden in production');
  }

  const tronMain = (process.env.TRON_NETWORK || 'testnet') === 'mainnet';
  const tonMain = (process.env.TON_NETWORK || 'testnet') === 'mainnet';
  if ((tronMain || tonMain) && process.env.MAINNET_ENABLED !== 'true') {
    errors.push('Mainnet requires MAINNET_ENABLED=true (explicit flag)');
  }

  if (!process.env.SUMSUB_WEBHOOK_SECRET) {
    errors.push('SUMSUB_WEBHOOK_SECRET is required in production');
  }

  if (!process.env.TELEGRAM_BOT_TOKEN) {
    errors.push('TELEGRAM_BOT_TOKEN is required in production');
  }

  if (errors.length) {
    throw new Error(`Preflight failed:\n- ${errors.join('\n- ')}`);
  }
}

async function bootstrap() {
  runPreflightOrThrow();
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Security headers
  app.use(helmet());

  // TraceId middleware (ingress)
  app.use((req: any, res: any, next: any) => {
    const incoming = req.headers['x-trace-id'];
    const traceId = (typeof incoming === 'string' && incoming.trim()) || randomUUID();
    req.traceId = traceId;
    res.setHeader('x-trace-id', traceId);
    next();
  });

  // Unified response format & error handling
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new GlobalExceptionFilter());

  // Global prefix
  app.setGlobalPrefix('api');

  // Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // CORS
  app.enableCors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
  });

  // Swagger
  const config = new DocumentBuilder()
    .setTitle('CryptoWallet API')
    .setDescription('P2C Crypto Payment Wallet')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  const logger = new Logger('Bootstrap');
  logger.log(`CryptoWallet API running on port ${port}`);
  logger.log(`Swagger: http://localhost:${port}/api/docs`);
}

bootstrap();
