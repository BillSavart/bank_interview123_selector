import type { QuestionTag } from '../../../src/data/types';

// --- Cloudflare Worker bindings (structural types so tests run in Node too) ---

export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface AnalyticsDataPoint {
  blobs?: string[];
  doubles?: number[];
  indexes?: string[];
}

export interface AnalyticsEngineBinding {
  writeDataPoint(data?: AnalyticsDataPoint): void;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface WorkerEnv {
  ORIGIN_BASE_URL?: string;
  SITE_BASE_URL?: string;
  CACHE_TTL_CALENDAR_SECONDS?: string;
  CACHE_TTL_STATIC_SECONDS?: string;
  RATE_LIMIT_PER_MINUTE?: string;
  MCP_RATE_LIMITER?: RateLimitBinding;
  MCP_ANALYTICS?: AnalyticsEngineBinding;
}

// --- Upstream public dataset schemas (matching public/openapi.json) ---

export type ScheduleKind =
  | 'signup'
  | 'upload'
  | 'written'
  | 'answerKey'
  | 'writtenResult'
  | 'stageResult'
  | 'onlineTest'
  | 'interview'
  | 'interviewResult'
  | 'interview2'
  | 'final';

export interface ScheduleDetail {
  kind: ScheduleKind;
  label: string;
  start: string;
  end: string;
  period: '' | '上午' | '中午' | '下午' | '晚上' | '全日';
}

export interface CalendarEvent {
  id: string;
  org: string;
  signupStart: string;
  signupEnd: string;
  writtenExam: string;
  answerKey: string;
  writtenResult: string;
  interview: string;
  interview2: string;
  finalResult: string;
  link: string;
  note: string;
  scheduleDetails: ScheduleDetail[];
  createdAt: string;
  updatedAt: string;
}

export interface CalendarResponse {
  updatedAt: string | null;
  timeZone: string;
  events: CalendarEvent[];
}

export interface BankRegionScores {
  region: string;
  vals: Array<number | null>;
  isCore: boolean;
  parent: string | null;
  nonGeo: boolean;
}

export interface BankScores {
  name: string;
  rounds: string[];
  regions: BankRegionScores[];
  districts: string[][][];
}

export interface ScoresDataset {
  version: number;
  provider: string;
  description: string;
  meta: {
    generated: string;
    source: string;
    sheetUrl: string;
  };
  regionToCounty: Record<string, string[]>;
  banks: BankScores[];
}

export interface InterviewQuestionItem {
  id: number;
  question: string;
  category: string;
  tags: QuestionTag[];
  difficulty: '核心必練' | '基礎' | '情境題' | '進階';
  keyPoints: string[];
}

export interface InterviewDataset {
  version: number;
  provider: string;
  updatedAt: string;
  title: string;
  description: string;
  questions: InterviewQuestionItem[];
  reports: unknown[];
  sessions: unknown[];
  core: unknown[];
}

export interface ExamVenue {
  name: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
  mrt: {
    station: string;
    meters: number;
    lines: string[];
  };
  googleMapsUrl: string;
}

export interface VenueReportRoom {
  room: string;
  grade?: string;
  absent?: number;
  note?: string;
  questionCount: number;
}

export interface VenueReportSummary {
  reportId: string;
  bank: string;
  stage: 'written' | 'interview';
  date: string;
  note?: string;
  roomCount: number;
  reportedAbsentRoomCount: number;
  reportedAbsentTotal: number | null;
  rooms: VenueReportRoom[];
}

export interface VenuesDataset {
  version: number;
  provider: string;
  description: string;
  areaOrder: string[];
  mrtLines: Record<string, { color: string; name: string }>;
  examVenues: ExamVenue[];
  reports: VenueReportSummary[];
}

// --- MCP JSON-RPC 2.0 types ---

export type JsonRpcId = string | number | null;

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcErrorObject {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: JsonRpcErrorObject;
}

export interface McpToolAnnotations {
  title?: string;
  readOnlyHint: true;
  destructiveHint: false;
  idempotentHint: boolean;
  openWorldHint: false;
}

export interface McpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: McpToolAnnotations;
}

export interface McpToolCallResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent: Record<string, unknown>;
  isError?: boolean;
}
