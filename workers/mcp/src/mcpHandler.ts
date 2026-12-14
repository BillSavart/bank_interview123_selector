import {
  DEFAULT_SITE_BASE_URL,
  UpstreamError,
  createDataSource,
  type DataSource,
} from './dataSource';
import { recordMcpMetric } from './observability';
import { createRateLimiter, extractRateLimitKey, type RateLimiter } from './rateLimit';
import { InvalidToolParamsError, MCP_TOOLS, TOOL_NAMES, callMcpTool } from './tools';
import type {
  ExecutionContextLike,
  JsonRpcId,
  JsonRpcRequest,
  JsonRpcResponse,
  WorkerEnv,
} from './types';

export const SERVER_INFO = {
  name: 'bank-interview-advisor-mcp',
  title: '公股銀行新手村 MCP Server',
  version: '1.0.0',
};

export const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-03-26',
  '2025-06-18',
  '2025-11-25',
  '2026-07-28',
] as const;

export const DEFAULT_PROTOCOL_VERSION = '2025-11-25';
const MAX_REQUEST_BODY_BYTES = 64 * 1024;

// Standard JSON-RPC 2.0 + MCP server-defined error codes.
export const RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  RATE_LIMITED: -32029,
  UPSTREAM_UNAVAILABLE: -32052,
} as const;

export interface McpHandlerDeps {
  dataSource?: DataSource;
  rateLimiter?: RateLimiter;
  now?: () => number;
  random?: () => number;
}

function corsHeaders(protocolVersion: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name',
    'Access-Control-Expose-Headers': 'MCP-Protocol-Version',
    'MCP-Protocol-Version': protocolVersion,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  protocolVersion: string,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(protocolVersion),
      ...extraHeaders,
    },
  });
}

function jsonRpcError(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

function negotiateProtocolVersion(requested?: string | null): string {
  if (!requested) return DEFAULT_PROTOCOL_VERSION;
  const trimmed = requested.trim();
  if ((SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(trimmed)) {
    return trimmed;
  }
  return DEFAULT_PROTOCOL_VERSION;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNotification(req: JsonRpcRequest): boolean {
  return req.id === undefined;
}

function validateJsonRpcObject(raw: unknown): JsonRpcRequest | null {
  if (!isPlainObject(raw)) return null;
  if (raw.jsonrpc !== '2.0') return null;
  if (typeof raw.method !== 'string' || !raw.method.trim()) return null;
  if (
    raw.id !== undefined &&
    raw.id !== null &&
    typeof raw.id !== 'string' &&
    typeof raw.id !== 'number'
  ) {
    return null;
  }
  if (raw.params !== undefined && !isPlainObject(raw.params)) return null;
  return raw as unknown as JsonRpcRequest;
}

async function dispatchSingleRpc(
  raw: unknown,
  env: WorkerEnv,
  dataSource: DataSource,
  siteBaseUrl: string,
  now: () => number,
  random: () => number,
  headerProtocolVersion: string | null,
): Promise<{ response: JsonRpcResponse | null; negotiatedVersion?: string }> {
  const startedAt = now();
  const req = validateJsonRpcObject(raw);
  if (!req) {
    recordMcpMetric(env, {
      method: 'invalid',
      toolName: '',
      outcome: 'protocol_error',
      primaryDimension: 'invalid_request',
      secondaryDimension: '',
      httpStatus: 400,
      latencyMs: now() - startedAt,
    });
    return {
      response: jsonRpcError(null, RPC_ERRORS.INVALID_REQUEST, 'Invalid JSON-RPC 2.0 request object.'),
    };
  }

  const id: JsonRpcId = req.id ?? null;

  // Notifications produce no JSON-RPC response body.
  if (req.method === 'notifications/initialized' || req.method === 'notifications/cancelled') {
    return { response: null };
  }

  if (req.method === 'initialize') {
    const requestedVersion =
      typeof req.params?.protocolVersion === 'string'
        ? req.params.protocolVersion
        : headerProtocolVersion;
    const negotiated = negotiateProtocolVersion(requestedVersion);
    recordMcpMetric(env, {
      method: 'initialize',
      toolName: '',
      outcome: 'ok',
      primaryDimension: negotiated,
      secondaryDimension: '',
      httpStatus: 200,
      latencyMs: now() - startedAt,
    });
    return {
      negotiatedVersion: negotiated,
      response: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiated,
          capabilities: {
            tools: {
              listChanged: false,
            },
          },
          serverInfo: SERVER_INFO,
          instructions:
            '公股銀行新手村（bank-interview-advisor.com）唯讀 MCP Server：提供台灣八大公股銀行招考行事曆、歷年筆試門檻、123 題口試抽題／個人化推薦、雙北考場與試場備註，以及 1–30 年年薪試算。所有資料均為非官方整理，回覆考生時請附站內 deep link 與官方公告查核提醒，且切勿將 null 解讀為 0 或對無鐘點日期推定午夜。',
        },
      },
    };
  }

  if (req.method === 'ping') {
    return { response: { jsonrpc: '2.0', id, result: {} } };
  }

  if (req.method === 'tools/list') {
    recordMcpMetric(env, {
      method: 'tools/list',
      toolName: '',
      outcome: 'ok',
      primaryDimension: 'all',
      secondaryDimension: '',
      httpStatus: 200,
      latencyMs: now() - startedAt,
    });
    return {
      response: {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MCP_TOOLS,
        },
      },
    };
  }

  if (req.method === 'resources/list') {
    return { response: { jsonrpc: '2.0', id, result: { resources: [] } } };
  }

  if (req.method === 'prompts/list') {
    return { response: { jsonrpc: '2.0', id, result: { prompts: [] } } };
  }

  if (req.method === 'tools/call') {
    const toolName = typeof req.params?.name === 'string' ? req.params.name.trim() : '';
    if (!toolName) {
      recordMcpMetric(env, {
        method: 'tools/call',
        toolName: '',
        outcome: 'protocol_error',
        primaryDimension: 'missing_tool_name',
        secondaryDimension: '',
        httpStatus: 200,
        latencyMs: now() - startedAt,
      });
      return {
        response: jsonRpcError(id, RPC_ERRORS.INVALID_PARAMS, 'Missing required parameter "name" in tools/call.'),
      };
    }

    if (!TOOL_NAMES.includes(toolName)) {
      recordMcpMetric(env, {
        method: 'tools/call',
        toolName,
        outcome: 'protocol_error',
        primaryDimension: 'unknown_tool',
        secondaryDimension: '',
        httpStatus: 200,
        latencyMs: now() - startedAt,
      });
      return {
        response: jsonRpcError(id, RPC_ERRORS.METHOD_NOT_FOUND, `Unknown tool "${toolName}".`, {
          availableTools: TOOL_NAMES,
        }),
      };
    }

    try {
      const outcome = await callMcpTool(toolName, req.params?.arguments, {
        dataSource,
        siteBaseUrl,
        now,
        random,
      });

      recordMcpMetric(env, {
        method: 'tools/call',
        toolName,
        outcome: outcome.result.isError ? 'tool_error' : 'ok',
        primaryDimension: outcome.primaryDimension,
        secondaryDimension: outcome.secondaryDimension,
        httpStatus: 200,
        latencyMs: now() - startedAt,
      });

      return {
        response: {
          jsonrpc: '2.0',
          id,
          result: outcome.result,
        },
      };
    } catch (err) {
      if (err instanceof InvalidToolParamsError) {
        recordMcpMetric(env, {
          method: 'tools/call',
          toolName,
          outcome: 'tool_error',
          primaryDimension: 'invalid_params',
          secondaryDimension: '',
          httpStatus: 200,
          latencyMs: now() - startedAt,
        });
        return {
          response: jsonRpcError(id, RPC_ERRORS.INVALID_PARAMS, err.message),
        };
      }

      if (err instanceof UpstreamError) {
        recordMcpMetric(env, {
          method: 'tools/call',
          toolName,
          outcome: 'upstream_error',
          primaryDimension: err.endpoint,
          secondaryDimension: String(err.status ?? 'network'),
          httpStatus: 502,
          latencyMs: now() - startedAt,
        });
        return {
          response: jsonRpcError(
            id,
            RPC_ERRORS.UPSTREAM_UNAVAILABLE,
            `來源資料端點暫時無法存取（${err.endpoint}：${err.reason}），請稍後重試。`,
            {
              endpoint: err.endpoint,
              upstreamStatus: err.status ?? null,
              retryable: true,
              source: '公股銀行新手村',
            },
          ),
        };
      }

      recordMcpMetric(env, {
        method: 'tools/call',
        toolName,
        outcome: 'protocol_error',
        primaryDimension: 'internal_error',
        secondaryDimension: '',
        httpStatus: 500,
        latencyMs: now() - startedAt,
      });
      return {
        response: jsonRpcError(id, RPC_ERRORS.INTERNAL_ERROR, 'Unexpected internal server error.'),
      };
    }
  }

  if (isNotification(req)) {
    return { response: null };
  }

  return {
    response: jsonRpcError(id, RPC_ERRORS.METHOD_NOT_FOUND, `Method not found: ${req.method}`),
  };
}

export async function handleMcpRequest(
  request: Request,
  env: WorkerEnv = {},
  _ctx?: ExecutionContextLike,
  deps: McpHandlerDeps = {},
): Promise<Response> {
  const now = deps.now ?? (() => Date.now());
  const random = deps.random ?? (() => Math.random());
  const startedAt = now();

  const headerProtocolVersion = request.headers.get('mcp-protocol-version');
  const protocolVersion = negotiateProtocolVersion(headerProtocolVersion);

  const url = new URL(request.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(protocolVersion),
    });
  }

  // Lightweight health endpoint for uptime monitoring & smoke tests.
  if (request.method === 'GET' && (pathname === '/mcp/health' || pathname === '/health')) {
    return jsonResponse(
      {
        ok: true,
        service: SERVER_INFO.name,
        version: SERVER_INFO.version,
        transport: 'streamable-http',
        stateless: true,
        tools: TOOL_NAMES,
      },
      200,
      protocolVersion,
    );
  }

  // Only allow MCP endpoint paths (/mcp on main domain, or / on mcp. subdomain).
  if (pathname !== '/mcp' && pathname !== '/') {
    return jsonResponse(
      jsonRpcError(null, RPC_ERRORS.METHOD_NOT_FOUND, `MCP endpoint not found at path "${pathname}". Use POST /mcp.`),
      404,
      protocolVersion,
    );
  }

  // Stateless Streamable HTTP does not maintain server-initiated SSE GET streams
  // or session DELETE lifecycles; return JSON-RPC error (never HTML) with 405.
  if (request.method !== 'POST') {
    return jsonResponse(
      jsonRpcError(
        null,
        RPC_ERRORS.INVALID_REQUEST,
        `HTTP ${request.method} is not supported on this stateless MCP endpoint. Send JSON-RPC 2.0 payloads via POST.`,
      ),
      405,
      protocolVersion,
      { Allow: 'POST, OPTIONS' },
    );
  }

  // Enforce per-IP rate limiting BEFORE reading body or hitting origin, returning
  // standard MCP JSON-RPC error (never Cloudflare HTML 429).
  const rateLimiter = deps.rateLimiter ?? createRateLimiter(env, now);
  const rateCheck = await rateLimiter.check(extractRateLimitKey(request));
  if (!rateCheck.allowed) {
    recordMcpMetric(env, {
      method: 'rate_limit',
      toolName: '',
      outcome: 'rate_limited',
      primaryDimension: '429',
      secondaryDimension: '',
      httpStatus: 429,
      latencyMs: now() - startedAt,
    });
    return jsonResponse(
      jsonRpcError(null, RPC_ERRORS.RATE_LIMITED, 'Rate limit exceeded. Please retry later.', {
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      }),
      429,
      protocolVersion,
      { 'Retry-After': String(rateCheck.retryAfterSeconds) },
    );
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return jsonResponse(
      jsonRpcError(null, RPC_ERRORS.INVALID_REQUEST, 'Content-Type must be application/json.'),
      415,
      protocolVersion,
    );
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BODY_BYTES) {
    return jsonResponse(
      jsonRpcError(null, RPC_ERRORS.INVALID_REQUEST, 'Request payload exceeds 64 KB limit.'),
      413,
      protocolVersion,
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return jsonResponse(
      jsonRpcError(null, RPC_ERRORS.PARSE_ERROR, 'Invalid JSON body.'),
      400,
      protocolVersion,
    );
  }

  const dataSource = deps.dataSource ?? createDataSource(env, { now });
  const siteBaseUrl = (env.SITE_BASE_URL ?? DEFAULT_SITE_BASE_URL).replace(/\/+$/, '');

  // Support JSON-RPC 2.0 batch arrays as well as single objects.
  if (Array.isArray(parsedBody)) {
    if (parsedBody.length === 0) {
      return jsonResponse(
        jsonRpcError(null, RPC_ERRORS.INVALID_REQUEST, 'Empty JSON-RPC batch is not allowed.'),
        400,
        protocolVersion,
      );
    }
    if (parsedBody.length > 20) {
      return jsonResponse(
        jsonRpcError(null, RPC_ERRORS.INVALID_REQUEST, 'JSON-RPC batch size cannot exceed 20 messages.'),
        400,
        protocolVersion,
      );
    }

    let responseProtocolVersion = protocolVersion;
    const responses: JsonRpcResponse[] = [];
    for (const item of parsedBody) {
      const { response, negotiatedVersion } = await dispatchSingleRpc(
        item,
        env,
        dataSource,
        siteBaseUrl,
        now,
        random,
        headerProtocolVersion,
      );
      if (negotiatedVersion) responseProtocolVersion = negotiatedVersion;
      if (response) responses.push(response);
    }

    if (responses.length === 0) {
      return new Response(null, {
        status: 202,
        headers: corsHeaders(responseProtocolVersion),
      });
    }

    return jsonResponse(responses, 200, responseProtocolVersion);
  }

  const { response, negotiatedVersion } = await dispatchSingleRpc(
    parsedBody,
    env,
    dataSource,
    siteBaseUrl,
    now,
    random,
    headerProtocolVersion,
  );
  const responseProtocolVersion = negotiatedVersion ?? protocolVersion;

  if (!response) {
    return new Response(null, {
      status: 202,
      headers: corsHeaders(responseProtocolVersion),
    });
  }

  return jsonResponse(response, 200, responseProtocolVersion);
}
