import type { WorkerEnv } from './types';

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string): Promise<RateLimitResult>;
}

const DEFAULT_WINDOW_SECONDS = 60;
const DEFAULT_LIMIT_PER_MINUTE = 60;
const MAX_LOCAL_KEYS = 2048;

// Bounded fixed-window fallback used in local dev / tests when Cloudflare's
// native MCP_RATE_LIMITER binding is not configured.
export function createLocalFixedWindowLimiter(
  limitPerMinute: number = DEFAULT_LIMIT_PER_MINUTE,
  windowMs: number = DEFAULT_WINDOW_SECONDS * 1000,
  now: () => number = () => Date.now(),
): RateLimiter {
  let activeWindow = -1;
  const counts = new Map<string, number>();

  return {
    async check(key: string): Promise<RateLimitResult> {
      const currentMs = now();
      const windowIndex = Math.floor(currentMs / windowMs);
      if (windowIndex !== activeWindow) {
        counts.clear();
        activeWindow = windowIndex;
      }

      const currentCount = counts.get(key) ?? 0;
      const retryAfterSeconds = Math.max(1, Math.ceil(((windowIndex + 1) * windowMs - currentMs) / 1000));

      if (currentCount >= limitPerMinute || (currentCount === 0 && counts.size >= MAX_LOCAL_KEYS)) {
        return { allowed: false, retryAfterSeconds };
      }

      counts.set(key, currentCount + 1);
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

export function createRateLimiter(env: WorkerEnv, now?: () => number): RateLimiter {
  if (env.MCP_RATE_LIMITER) {
    const binding = env.MCP_RATE_LIMITER;
    return {
      async check(key: string): Promise<RateLimitResult> {
        const result = await binding.limit({ key });
        return {
          allowed: result.success,
          retryAfterSeconds: result.success ? 0 : DEFAULT_WINDOW_SECONDS,
        };
      },
    };
  }

  const parsed = Number(env.RATE_LIMIT_PER_MINUTE);
  const limit = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_LIMIT_PER_MINUTE;
  return createLocalFixedWindowLimiter(limit, DEFAULT_WINDOW_SECONDS * 1000, now);
}

export function extractRateLimitKey(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return `ip:${cfIp}`;
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return `ip:${xff}`;
  return 'ip:anonymous';
}
