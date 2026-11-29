import express, { type Express } from 'express';
import { createAiRouter, type AiModelClient } from './aiRoutes.ts';
import {
  applySecurityHeaders,
  createRateLimitMiddleware,
  SlidingWindowRateLimiter,
} from './cacheAndRateLimit.ts';
import { createHistoryRouter, type HistoryRouterDeps } from './historyRoutes.ts';
import { createTelemetryRouter } from './telemetryRoutes.ts';

export interface CreateAppOptions {
  aiRateLimitMaxRequests?: number;
  aiRateLimitWindowMs?: number;
  aiClientProvider?: () => AiModelClient;
  historyDeps?: HistoryRouterDeps;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(applySecurityHeaders);

  const aiLimiter = new SlidingWindowRateLimiter(
    options.aiRateLimitWindowMs ?? 60_000,
    options.aiRateLimitMaxRequests ?? 45
  );
  const aiRateLimitMiddleware = createRateLimitMiddleware(aiLimiter);

  app.use(createTelemetryRouter());
  app.use(createAiRouter(aiRateLimitMiddleware, options.aiClientProvider));
  app.use(createHistoryRouter(options.historyDeps));

  return app;
}
