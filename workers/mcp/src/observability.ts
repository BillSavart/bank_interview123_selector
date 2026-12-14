import type { WorkerEnv } from './types';

export type MetricOutcome =
  | 'ok'
  | 'tool_error'
  | 'upstream_error'
  | 'rate_limited'
  | 'protocol_error';

export interface McpMetricEvent {
  method: string;
  toolName: string;
  outcome: MetricOutcome;
  primaryDimension: string; // e.g. normalized bank / category / venue area — NEVER user ID or raw score
  secondaryDimension: string; // e.g. normalized region / status / mode
  httpStatus: number;
  latencyMs: number;
}

// Privacy-preserving observability: records aggregated tool counts, normalized
// domain dimensions (bank/region/category/stage), error rates, and latency into
// Cloudflare Workers Analytics Engine. Never stores client IP, user identity,
// raw candidate score, or arbitrary free-text input.
export function recordMcpMetric(env: WorkerEnv, event: McpMetricEvent): void {
  if (!env.MCP_ANALYTICS) return;

  try {
    env.MCP_ANALYTICS.writeDataPoint({
      blobs: [
        event.method.slice(0, 64),
        event.toolName.slice(0, 64),
        event.outcome.slice(0, 32),
        event.primaryDimension.slice(0, 64),
        event.secondaryDimension.slice(0, 64),
      ],
      doubles: [1, event.httpStatus, Math.max(0, Math.round(event.latencyMs))],
      indexes: [event.toolName ? event.toolName.slice(0, 64) : event.method.slice(0, 64)],
    });
  } catch {
    // Observability must never fail a user request.
  }
}
