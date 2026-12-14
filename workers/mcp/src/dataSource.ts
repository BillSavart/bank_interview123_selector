import type {
  CalendarResponse,
  InterviewDataset,
  ScoresDataset,
  VenuesDataset,
  WorkerEnv,
} from './types';

export const DEFAULT_ORIGIN_BASE_URL = 'https://bank-interview-advisor.com';
export const DEFAULT_SITE_BASE_URL = 'https://bank-interview-advisor.com';
export const DEFAULT_CALENDAR_TTL_SECONDS = 300; // 5 minutes
export const DEFAULT_STATIC_TTL_SECONDS = 3600; // 1 hour
const UPSTREAM_TIMEOUT_MS = 8_000;

export class UpstreamError extends Error {
  readonly status?: number;
  readonly endpoint: string;
  readonly reason: string;

  constructor(endpoint: string, reason: string, status?: number) {
    super(`Upstream error for ${endpoint}: ${reason}`);
    this.name = 'UpstreamError';
    this.endpoint = endpoint;
    this.reason = reason;
    this.status = status;
  }
}

interface MemoryCacheEntry {
  value: unknown;
  expiresAt: number;
}

export interface DataSourceOptions {
  originBaseUrl?: string;
  calendarTtlSeconds?: number;
  staticTtlSeconds?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
  useEdgeCache?: boolean;
}

export interface DataSource {
  getCalendar(): Promise<CalendarResponse>;
  getScores(): Promise<ScoresDataset>;
  getInterviews(): Promise<InterviewDataset>;
  getVenues(): Promise<VenuesDataset>;
}

function parseTtl(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function getEdgeCache(): Cache | null {
  const g = globalThis as { caches?: { default?: Cache } };
  return g.caches?.default ?? null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateCalendar(data: unknown, endpoint: string): CalendarResponse {
  if (!isObject(data) || !Array.isArray(data.events)) {
    throw new UpstreamError(endpoint, 'Invalid calendar JSON schema');
  }
  return data as unknown as CalendarResponse;
}

function validateScores(data: unknown, endpoint: string): ScoresDataset {
  if (!isObject(data) || !Array.isArray(data.banks) || !isObject(data.meta)) {
    throw new UpstreamError(endpoint, 'Invalid scores.v1.json schema');
  }
  return data as unknown as ScoresDataset;
}

function validateInterviews(data: unknown, endpoint: string): InterviewDataset {
  if (!isObject(data) || !Array.isArray(data.questions)) {
    throw new UpstreamError(endpoint, 'Invalid interviews.v1.json schema');
  }
  return data as unknown as InterviewDataset;
}

function validateVenues(data: unknown, endpoint: string): VenuesDataset {
  if (!isObject(data) || !Array.isArray(data.examVenues) || !Array.isArray(data.reports)) {
    throw new UpstreamError(endpoint, 'Invalid venues.v1.json schema');
  }
  return data as unknown as VenuesDataset;
}

export function createDataSource(env: WorkerEnv = {}, options: DataSourceOptions = {}): DataSource {
  const originBase = (options.originBaseUrl ?? env.ORIGIN_BASE_URL ?? DEFAULT_ORIGIN_BASE_URL).replace(/\/+$/, '');
  const calendarTtl = options.calendarTtlSeconds ?? parseTtl(env.CACHE_TTL_CALENDAR_SECONDS, DEFAULT_CALENDAR_TTL_SECONDS);
  const staticTtl = options.staticTtlSeconds ?? parseTtl(env.CACHE_TTL_STATIC_SECONDS, DEFAULT_STATIC_TTL_SECONDS);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? (() => Date.now());
  const useEdgeCache = options.useEdgeCache ?? true;

  // Bounded per-isolate memory cache keyed by endpoint path.
  const memoryCache = new Map<string, MemoryCacheEntry>();

  async function fetchJson<T>(
    path: string,
    ttlSeconds: number,
    validate: (data: unknown, endpoint: string) => T,
  ): Promise<T> {
    const currentMs = now();
    const cachedMem = memoryCache.get(path);
    if (cachedMem && cachedMem.expiresAt > currentMs) {
      return cachedMem.value as T;
    }

    const url = `${originBase}${path}`;
    // Use a versioned internal cache key so Worker caching does not collide with
    // browser/origin Cache-Control headers.
    const edgeCache = useEdgeCache ? getEdgeCache() : null;
    const cacheKey = new Request(`https://mcp-cache.internal/v1${path}`, { method: 'GET' });

    if (edgeCache && ttlSeconds > 0) {
      try {
        const edgeHit = await edgeCache.match(cacheKey);
        if (edgeHit) {
          const parsed = validate(await edgeHit.json(), path);
          memoryCache.set(path, { value: parsed, expiresAt: currentMs + ttlSeconds * 1000 });
          return parsed;
        }
      } catch {
        // Ignore corrupted edge cache entry and fall through to origin fetch.
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'bank-interview-advisor-mcp/1.0',
        },
        signal: controller.signal,
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      throw new UpstreamError(path, isTimeout ? 'Upstream request timed out' : 'Network fetch failed');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw new UpstreamError(path, `Upstream HTTP ${response.status}`, response.status);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const rawText = await response.text();
    if (contentType.includes('text/html') || rawText.trimStart().startsWith('<')) {
      throw new UpstreamError(path, 'Upstream returned HTML instead of JSON', response.status);
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      throw new UpstreamError(path, 'Upstream returned malformed JSON', response.status);
    }

    const validated = validate(rawJson, path);
    if (ttlSeconds > 0) {
      memoryCache.set(path, { value: validated, expiresAt: now() + ttlSeconds * 1000 });
      if (edgeCache) {
        const cacheResponse = new Response(rawText, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${ttlSeconds}`,
          },
        });
        try {
          await edgeCache.put(cacheKey, cacheResponse);
        } catch {
          // Non-fatal: in-isolate cache still works if edge Cache API rejects.
        }
      }
    }

    return validated;
  }

  return {
    getCalendar: () => fetchJson('/api/calendar', calendarTtl, validateCalendar),
    getScores: () => fetchJson('/data/scores.v1.json', staticTtl, validateScores),
    getInterviews: () => fetchJson('/data/interviews.v1.json', staticTtl, validateInterviews),
    getVenues: () => fetchJson('/data/venues.v1.json', staticTtl, validateVenues),
  };
}
