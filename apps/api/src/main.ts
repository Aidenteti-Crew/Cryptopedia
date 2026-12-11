// Force-load .env BEFORE Nest ConfigModule so values in .env win over any
// empty shell-level overrides (e.g. some environments pre-set ANTHROPIC_API_KEY="").
import { config as loadDotenv } from 'dotenv';
loadDotenv({ override: true });

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ZodResponseInterceptor } from './middleware/zod-response.interceptor';
import { LoggingInterceptor } from 'src/middleware/logging.interceptor';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import type { Request } from 'express';

import { clientIp } from './common/client-ip';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  const reflector = app.get(Reflector);
  const corsOrigins = (process.env.CORS_ORIGINS ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);

  if (corsOrigins.length === 0) {
    throw new Error('CORS_ORIGINS is required.');
  }

  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Admin-Impersonation',
      'X-Requested-With',
      'X-Api-Key',
      'Accept',
    ],
    exposedHeaders: ['Authorization'],
    preflightContinue: false,
  });
  app.use(cookieParser());

  // ── Rate limiting ────────────────────────────────────────────
  // 방문자마다 따로 센다. 운영 서버는 Cloudflare 터널 뒤라 직접 붙는 상대가 늘 터널이므로,
  // 터널에서 온 요청만 Cloudflare 가 넣은 실제 방문자 IP 를 믿는다 (src/common/client-ip.ts)
  const visitorKey = (req: Request) => clientIp(req);
  // Global default: 120 req/min per IP. Tight enough to stop scrapers /
  // mistakes, loose enough that a real demo doesn't trip it.
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      standardHeaders: true,
      keyGenerator: visitorKey,
      legacyHeaders: false,
      message: { code: 'RATE_LIMITED', message: 'Too many requests. Try again in a minute.' },
      // Skip CORS preflight + WS upgrade — they're not user-facing.
      skip: (req) => req.method === 'OPTIONS' || req.headers.upgrade === 'websocket',
    }),
  );

  // Stricter limits on auth + purchase paths (brute force / abuse vectors).
  // signin e-mails a sign-in link to any address it is given, so it gets the same cap.
  // /password covers password/login and the set-password route.
  app.use(
    [
      '/api/app-user/login',
      '/api/app-user/signup',
      '/api/app-user/signin',
      '/api/app-user/password',
    ],
    rateLimit({
      windowMs: 60_000,
      limit: 10,
      standardHeaders: true,
      keyGenerator: visitorKey,
      legacyHeaders: false,
      message: { code: 'RATE_LIMITED_AUTH', message: 'Too many auth attempts.' },
    }),
  );
  // Duplicate-check on submissions: without a cap, someone can sweep URLs to
  // learn what other people submitted. 20/min is plenty for typing one address.
  app.use(
    ['/api/sources/submissions/check'],
    rateLimit({
      windowMs: 60_000,
      limit: 20,
      standardHeaders: true,
      keyGenerator: visitorKey,
      legacyHeaders: false,
      message: { code: 'RATE_LIMITED_CHECK', message: 'Too many lookups. Try again in a minute.' },
    }),
  );
  // 베타 의견 — 로그인 없이 받으므로 따로 막는다. 운영 서버는 터널 뒤라 여러 사람이 한 IP 로 보일 수 있어 넉넉하게
  app.use(
    ['/api/feedback'],
    rateLimit({
      windowMs: 10 * 60_000,
      limit: 30,
      standardHeaders: true,
      keyGenerator: visitorKey,
      legacyHeaders: false,
      skip: (req) => req.method !== 'POST',
      message: { code: 'RATE_LIMITED_FEEDBACK', message: 'Too much feedback at once. Try again later.' },
    }),
  );
  app.use(
    ['/api/v1/kaas/shop/agents/skills/buy', '/api/v1/kaas/shop/buy-and-install', '/api/v1/kaas/credits/deposit'],
    rateLimit({
      windowMs: 60_000,
      limit: 30,
      standardHeaders: true,
      keyGenerator: visitorKey,
      legacyHeaders: false,
      message: { code: 'RATE_LIMITED_PURCHASE', message: 'Slow down — too many purchases.' },
    }),
  );

  app.useGlobalInterceptors(new LoggingInterceptor());
  app.useGlobalInterceptors(new ZodResponseInterceptor(reflector));
  app.setGlobalPrefix('api');

  // Swagger 설정
  const config = new DocumentBuilder()
      .setTitle('cherry')
      .setDescription('API 설명')
      .setVersion('1.0')
      .addBearerAuth(
          { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          'access-token',
      )
      .addApiKey(
          { type: 'apiKey', name: 'X-Api-Key', in: 'header' },
          'agent-api-key',
      )
      .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 4000);
  logger.log('Swagger: http://localhost:4000/api/docs');
}

bootstrap();
