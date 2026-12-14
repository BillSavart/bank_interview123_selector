import { createDataSource } from './dataSource';
import { handleMcpRequest } from './mcpHandler';
import { createRateLimiter, type RateLimiter } from './rateLimit';
import type { ExecutionContextLike, WorkerEnv } from './types';

// Reuse data source and fallback rate limiter per Worker isolate so in-isolate
// caching and local-dev rate limiting persist across requests.
let isolateDataSource: ReturnType<typeof createDataSource> | null = null;
let isolateOriginKey = '';
let isolateFallbackLimiter: RateLimiter | null = null;
let isolateLimiterKey = '';

function getIsolateDataSource(env: WorkerEnv) {
  const key = `${env.ORIGIN_BASE_URL ?? ''}|${env.CACHE_TTL_CALENDAR_SECONDS ?? ''}|${env.CACHE_TTL_STATIC_SECONDS ?? ''}`;
  if (!isolateDataSource || isolateOriginKey !== key) {
    isolateDataSource = createDataSource(env);
    isolateOriginKey = key;
  }
  return isolateDataSource;
}

function getRateLimiter(env: WorkerEnv): RateLimiter {
  if (env.MCP_RATE_LIMITER) {
    return createRateLimiter(env);
  }
  const key = env.RATE_LIMIT_PER_MINUTE ?? '';
  if (!isolateFallbackLimiter || isolateLimiterKey !== key) {
    isolateFallbackLimiter = createRateLimiter(env);
    isolateLimiterKey = key;
  }
  return isolateFallbackLimiter;
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContextLike): Promise<Response> {
    return handleMcpRequest(request, env, ctx, {
      dataSource: getIsolateDataSource(env),
      rateLimiter: getRateLimiter(env),
    });
  },
};
