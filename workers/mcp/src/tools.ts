import type { CandidateProfile, QuestionTag } from '../../../src/data/types';
import {
  ANNUAL_RAISE,
  ANNUAL_SAVINGS_INTEREST,
  BONUS_MONTHS,
  FIRST_YEAR_BONUS_FACTOR,
  GRADE_BASE,
  GRADE_SCHEDULE,
  MAX_YEARS,
  MIN_YEARS,
  OVERTIME_HOURS_PER_MONTH,
  summarize,
} from '../../../src/lib/salary';
import { defaultProfile, scoreQuestion } from '../../../src/lib/scoringCore';
import type { DataSource } from './dataSource';
import {
  SUPPORTED_SCORES_BANKS,
  foldTaiwanText,
  matchesBankFilter,
  normalizeBankQuery,
  normalizeOrgLabel,
  resolveBankRegions,
  resolveScoresBank,
} from './normalize';
import type {
  BankScores,
  CalendarEvent,
  McpToolCallResult,
  McpToolDefinition,
  ScheduleDetail,
  ScheduleKind,
} from './types';

export const SOURCE_NAME = '公股銀行新手村';
export const STANDARD_DISCLAIMER =
  '本資料為非官方整理，僅供備考參考；招考日期、報名資格、考科、試場地點與薪資條件請一律以主辦單位最新簡章公告、准考證及任職銀行規定為準。';

const VALID_SCHEDULE_KINDS: ReadonlySet<string> = new Set<ScheduleKind>([
  'signup',
  'upload',
  'written',
  'answerKey',
  'writtenResult',
  'stageResult',
  'onlineTest',
  'interview',
  'interviewResult',
  'interview2',
  'final',
]);

const VALID_QUESTION_TAGS: ReadonlySet<string> = new Set<QuestionTag>([
  'top10',
  'motivation',
  'freshGraduate',
  'experienced',
  'noBankExperience',
  'bankExperience',
  'sales',
  'customerService',
  'compliance',
  'fintech',
  'marketNews',
  'scenario',
  'manager',
  'teamwork',
  'pressure',
]);

const VALID_DIFFICULTIES: ReadonlySet<string> = new Set(['核心必練', '基礎', '情境題', '進階']);
const VALID_AGE_RANGES: ReadonlySet<string> = new Set(['under24', '25to29', '30plus']);
const VALID_WORK_YEARS: ReadonlySet<string> = new Set(['none', 'under2', '2to5', '5plus']);
const VALID_BANK_YEARS: ReadonlySet<string> = new Set(['under1', '1to3', '3plus']);
const VALID_TARGET_FOCUS: ReadonlySet<string> = new Set([
  'balanced',
  'motivation',
  'sales',
  'service',
  'compliance',
  'news',
]);

export class InvalidToolParamsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidToolParamsError';
  }
}

export interface ToolExecutionContext {
  dataSource: DataSource;
  siteBaseUrl: string;
  now: () => number;
  random: () => number;
}

export interface ToolExecutionOutcome {
  result: McpToolCallResult;
  primaryDimension: string;
  secondaryDimension: string;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'list_recruitments',
    title: '查詢台灣公股銀行招考行事曆',
    description:
      '查詢台灣公股銀行最新招考時程、報名截止、筆試、試題解答、面試與放榜日期（Asia/Taipei 時區），保留完整多場次與多類組 scheduleDetails，並附簡章連結與站內行事曆連結。適合考生查詢「最近有哪些公股銀行在報名／考試」。Query Taiwan public-bank recruitment schedules, signup deadlines, written/interview exam dates, and official brochure links in Asia/Taipei time.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        bank: {
          type: 'string',
          description: '選填。招考機構或銀行關鍵字，支援簡稱與臺／台寫法（例如：臺灣銀行、台銀、合庫、一銀、兆豐、台企銀、中華郵政）。',
        },
        status: {
          type: 'string',
          enum: ['signup_open', 'upcoming', 'closed'],
          description:
            '選填。依 Asia/Taipei 當下時間與 signup 明細篩選報名狀態：signup_open（報名中）、upcoming（尚未開始報名）、closed（報名已截止）。',
        },
        stage: {
          type: 'string',
          enum: [
            'signup',
            'upload',
            'written',
            'answerKey',
            'writtenResult',
            'stageResult',
            'onlineTest',
            'interview',
            'interviewResult',
            'interview2',
            'final',
          ],
          description: '選填。篩選 scheduleDetails 中包含指定招考階段的項目（例如 written 筆試、interview 一面、interview2 二面）。',
        },
      },
    },
    annotations: {
      title: '台灣公股銀行招考時程查詢',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'compare_score',
    title: '比對八大公股銀行歷年筆試門檻',
    description:
      '將考生的模擬筆試分數與台灣八大公股銀行歷年各梯次、各考區筆試門檻做比對，保留銀行／梯次／考區三元組與合併考區資訊；無可用分數的欄位嚴格標示 null（絕不當作 0 或內插），並提醒不同職組未必可直接比較。適合考生評估考區落點。Compare a candidate mock score against historical written-exam cutoff scores across Taiwan’s 8 public banks and exam regions, preserving null entries without interpolation.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['bank', 'score'],
      properties: {
        bank: {
          type: 'string',
          description:
            '必填。八大公股銀行名稱或簡稱：臺灣銀行（台銀）、土地銀行（土銀）、合作金庫（合庫）、第一銀行（一銀）、華南銀行（華銀）、彰化銀行（彰銀）、兆豐銀行（兆豐）、台灣企銀（台企銀）。',
        },
        score: {
          type: 'number',
          minimum: 0,
          maximum: 100,
          description: '必填。考生的筆試分數或模擬成績（0 至 100）。',
        },
        region: {
          type: 'string',
          description: '選填。考區或類組名稱（支援別名，例如：大台北、台北、雙北、桃園、台中、高雄、旗山美濃、不分區）。不填則回傳該行全部考區。',
        },
        round: {
          type: 'string',
          description: '選填。指定招考梯次標籤或關鍵字（例如 latest、114一招、114兆6、經驗）。預設回傳最近 5 梯。',
        },
        limit_rounds: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
          description: '選填。未指定單一梯次時回傳最近幾梯，預設 5，最多 20。',
        },
      },
    },
    annotations: {
      title: '八大公股銀行筆試門檻落點比對',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'draw_interview_questions',
    title: '抽取或個人化推薦公股銀行口試題庫',
    description:
      '從公股銀行新手村 123 題正式口試題庫（ID 1–123）抽題或依考生背景計算適配度推薦題目，附答題重點（keyPoints）與直達單題答案與留言板的連結。提供背景參數（如是否應屆、有無銀行／銷售經驗、準備重點）時會套用與網站相同的規則推薦算法並附推薦理由；未提供背景則依分類／標籤／難度抽題。Draw or personalize Taiwan public-bank oral interview questions from the 123-question bank with key points, fit scores, and deep links.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        category: {
          type: 'string',
          description: '選填。依題型分類篩選（例如：重要十大問題、動機與職涯、銷售與業績、客戶服務、法遵與內控）。',
        },
        tags: {
          type: 'array',
          items: {
            type: 'string',
            enum: [
              'top10',
              'motivation',
              'freshGraduate',
              'experienced',
              'noBankExperience',
              'bankExperience',
              'sales',
              'customerService',
              'compliance',
              'fintech',
              'marketNews',
              'scenario',
              'manager',
              'teamwork',
              'pressure',
            ],
          },
          description: '選填。題目標籤陣列，篩選同時符合指定標籤的題目。',
        },
        difficulty: {
          type: 'string',
          enum: ['核心必練', '基礎', '情境題', '進階'],
          description: '選填。依難度篩選。',
        },
        keyword: {
          type: 'string',
          description: '選填。依題目文字、分類或標籤關鍵字篩選。',
        },
        count: {
          type: 'integer',
          minimum: 1,
          maximum: 10,
          default: 3,
          description: '選填。回傳題數，預設 3，上限 10。',
        },
        include_key_points: {
          type: 'boolean',
          default: true,
          description: '選填。是否包含每題答題重點 keyPoints，預設 true。',
        },
        age_range: {
          type: 'string',
          enum: ['under24', '25to29', '30plus'],
          description: '選填（個人化推薦）。考生年齡區間。提供任一背景欄位即改採網站規則推薦排序。',
        },
        work_years: {
          type: 'string',
          enum: ['none', 'under2', '2to5', '5plus'],
          description: '選填（個人化推薦）。總工作年資區間。',
        },
        is_fresh_graduate: {
          type: 'boolean',
          description: '選填（個人化推薦）。是否為應屆畢業生。',
        },
        has_bank_experience: {
          type: 'boolean',
          description: '選填（個人化推薦）。是否有銀行工作經驗。',
        },
        bank_years: {
          type: 'string',
          enum: ['under1', '1to3', '3plus'],
          description: '選填（個人化推薦）。有銀行經驗時的銀行年資。',
        },
        has_sales_experience: {
          type: 'boolean',
          description: '選填（個人化推薦）。是否有銷售／推銷經驗。',
        },
        target_focus: {
          type: 'string',
          enum: ['balanced', 'motivation', 'sales', 'service', 'compliance', 'news'],
          description:
            '選填（個人化推薦）。準備重點：balanced（均衡準備）、motivation（報考動機）、sales（業務推廣）、service（客戶應對）、compliance（法遵洗防）、news（時事財經）。',
        },
      },
    },
    annotations: {
      title: '公股銀行 123 題口試抽題與推薦',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
  },
  {
    name: 'get_venue_info',
    title: '查詢公股銀行考場交通與試場備註',
    description:
      '查詢台灣公股銀行招考常用考場（雙北）的地址、最近捷運站與直線距離、Google 地圖導航，以及各場次考生回報的筆試缺考統計與試場備註。reportedAbsentTotal 為 null 表示無缺考回報（不可當作 0）；正式試場一律以准考證為準。Query Taiwan public-bank exam venue addresses, nearest MRT stations, and candidate-reported room notes/absence statistics.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: {
          type: 'string',
          description: '選填。考場名稱、行政區、地址或捷運站關鍵字（例如：台科大、台師大、國家考場、板橋、古亭）。',
        },
        bank: {
          type: 'string',
          description: '選填。依銀行篩選試場回報紀錄（支援簡稱，例如：臺灣銀行、台銀、合庫、第一銀行）。',
        },
        report_id: {
          type: 'string',
          description: '選填。精準查詢特定場次的 reportId。',
        },
        stage: {
          type: 'string',
          enum: ['written', 'interview'],
          description: '選填。篩選試場回報階段：written（筆試）或 interview（面試）。',
        },
      },
    },
    annotations: {
      title: '公股銀行試場與交通查詢',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'estimate_salary',
    title: '公股銀行年薪與升等試算',
    description:
      '依公股銀行新手村年薪計算機的固定公式（五等 40,900 元起、每年調薪 2%、五→六／六→七各 2 年、七→八 3 年、八→九 6 年、獎金 4 個月且第 1 年打八折、每月 12 小時加班費無條件捨去、年行儲利息 62,400 元）確定性試算 1–30 年年資的累計總薪資、當年年薪與平均月領。Deterministic Taiwan public-bank salary and promotion estimator for 1–30 years of tenure using the same formula as /salary.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['years'],
      properties: {
        years: {
          type: 'integer',
          minimum: MIN_YEARS,
          maximum: MAX_YEARS,
          description: '必填。試算年資（1 至 30 年整數）。',
        },
        include_yearly_breakdown: {
          type: 'boolean',
          default: false,
          description: '選填。是否附上第 1 年至第 N 年的逐年明細，預設 false（僅回傳總結、第 N 年明細與升等節點）。',
        },
      },
    },
    annotations: {
      title: '公股銀行 1–30 年年薪試算',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

function buildDeepLink(
  siteBaseUrl: string,
  pathname: string,
  toolName: string,
  queryParams: Record<string, string | undefined> = {},
  hash?: string,
): string {
  const base = siteBaseUrl.replace(/\/+$/, '');
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(queryParams)) {
    if (v !== undefined && v !== '') params.set(k, v);
  }
  params.set('utm_source', 'mcp');
  params.set('utm_medium', 'tool');
  params.set('utm_campaign', toolName);
  const qs = params.toString();
  const fragment = hash ? `#${encodeURIComponent(hash)}` : '';
  return `${base}${pathname}${qs ? `?${qs}` : ''}${fragment}`;
}

function makeToolResult(payload: Record<string, unknown>, isError = false): McpToolCallResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
    ...(isError ? { isError: true } : {}),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// --- Asia/Taipei date evaluation (never mutates raw date strings or injects midnight) ---

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

function formatTaipeiNowIso(nowMs: number): string {
  const shifted = new Date(nowMs + TAIPEI_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+08:00`;
}

interface ParsedTaipeiBound {
  epochMs: number;
  hasExplicitTime: boolean;
}

function parseTaipeiBound(raw: string, bound: 'start' | 'end'): ParsedTaipeiBound | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Date with explicit clock time, e.g. 2026-12-14T17:00:00+08:00 or 2026-12-14 17:00
  const dateTimeMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?$/,
  );
  if (dateTimeMatch) {
    const [, y, mo, d, hh, mm, ss = '00', ms = '000', tz] = dateTimeMatch;
    const normalizedTz = tz ? (tz === 'Z' ? 'Z' : tz.includes(':') ? tz : `${tz.slice(0, 3)}:${tz.slice(3)}`) : '+08:00';
    const iso = `${y}-${mo}-${d}T${hh}:${mm}:${ss}.${ms.padEnd(3, '0')}${normalizedTz}`;
    const parsed = Date.parse(iso);
    if (!Number.isNaN(parsed)) {
      return { epochMs: parsed, hasExplicitTime: true };
    }
  }

  // Date-only (YYYY-MM-DD): do NOT invent midnight in returned output; only use
  // Taipei calendar-day boundaries internally for status classification.
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, mo, d] = dateOnlyMatch;
    const boundaryIso =
      bound === 'start'
        ? `${y}-${mo}-${d}T00:00:00.000+08:00`
        : `${y}-${mo}-${d}T23:59:59.999+08:00`;
    const parsed = Date.parse(boundaryIso);
    if (!Number.isNaN(parsed)) {
      return { epochMs: parsed, hasExplicitTime: false };
    }
  }

  return null;
}

type SignupStatus = 'signup_open' | 'upcoming' | 'closed' | 'unknown';

interface EvaluatedSignup {
  status: SignupStatus;
  deadlineTimeUnspecified: boolean;
  detailStatuses: Array<{
    label: string;
    start: string;
    end: string;
    period: string;
    status: SignupStatus;
    deadlineTimeUnspecified: boolean;
  }>;
}

function evaluateSignupStatus(event: CalendarEvent, nowMs: number): EvaluatedSignup {
  const details = Array.isArray(event.scheduleDetails) ? event.scheduleDetails : [];
  const signupItems: ScheduleDetail[] = details.filter((d) => d.kind === 'signup');

  const sourceItems: ScheduleDetail[] =
    signupItems.length > 0
      ? signupItems
      : event.signupStart || event.signupEnd
        ? [{ kind: 'signup', label: '', start: event.signupStart || '', end: event.signupEnd || '', period: '' }]
        : [];

  if (sourceItems.length === 0) {
    return { status: 'unknown', deadlineTimeUnspecified: false, detailStatuses: [] };
  }

  const detailStatuses = sourceItems.map((item) => {
    const startBound = parseTaipeiBound(item.start, 'start');
    const endBound = parseTaipeiBound(item.end || item.start, 'end');
    const deadlineTimeUnspecified = endBound ? !endBound.hasExplicitTime : false;

    let status: SignupStatus = 'unknown';
    if (endBound && nowMs > endBound.epochMs) {
      status = 'closed';
    } else if (startBound && nowMs < startBound.epochMs) {
      status = 'upcoming';
    } else if (startBound || endBound) {
      status = 'signup_open';
    }

    return {
      label: item.label,
      start: item.start,
      end: item.end,
      period: item.period,
      status,
      deadlineTimeUnspecified,
    };
  });

  let aggregateStatus: SignupStatus = 'unknown';
  if (detailStatuses.some((d) => d.status === 'signup_open')) {
    aggregateStatus = 'signup_open';
  } else if (detailStatuses.some((d) => d.status === 'upcoming')) {
    aggregateStatus = 'upcoming';
  } else if (detailStatuses.some((d) => d.status === 'closed')) {
    aggregateStatus = 'closed';
  }

  const deadlineTimeUnspecified = detailStatuses.some((d) => d.deadlineTimeUnspecified);
  return { status: aggregateStatus, deadlineTimeUnspecified, detailStatuses };
}

function expectOptionalString(args: Record<string, unknown>, key: string): string | undefined {
  const val = args[key];
  if (val === undefined || val === null) return undefined;
  if (typeof val !== 'string') throw new InvalidToolParamsError(`Parameter "${key}" must be a string.`);
  const trimmed = val.trim();
  return trimmed.length ? trimmed : undefined;
}

function expectOptionalBoolean(args: Record<string, unknown>, key: string): boolean | undefined {
  const val = args[key];
  if (val === undefined || val === null) return undefined;
  if (typeof val !== 'boolean') throw new InvalidToolParamsError(`Parameter "${key}" must be a boolean.`);
  return val;
}

// --- Tool 1: list_recruitments ---

async function executeListRecruitments(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<ToolExecutionOutcome> {
  const bank = expectOptionalString(args, 'bank');
  const status = expectOptionalString(args, 'status');
  const stage = expectOptionalString(args, 'stage');

  if (status !== undefined && status !== 'signup_open' && status !== 'upcoming' && status !== 'closed') {
    throw new InvalidToolParamsError('Parameter "status" must be one of: signup_open, upcoming, closed.');
  }
  if (stage !== undefined && !VALID_SCHEDULE_KINDS.has(stage)) {
    throw new InvalidToolParamsError(`Parameter "stage" must be a valid schedule kind.`);
  }

  const calendar = await ctx.dataSource.getCalendar();
  const nowMs = ctx.now();
  const evaluatedAt = formatTaipeiNowIso(nowMs);

  const normalizedBankQuery = bank ? normalizeBankQuery(bank).displayName : '';

  const matched = calendar.events
    .map((event) => {
      const signupEval = evaluateSignupStatus(event, nowMs);
      return { event, signupEval };
    })
    .filter(({ event }) => !bank || matchesBankFilter(event.org, bank))
    .filter(({ signupEval }) => !status || signupEval.status === status)
    .filter(({ event }) => {
      if (!stage) return true;
      const details = Array.isArray(event.scheduleDetails) ? event.scheduleDetails : [];
      return details.some((d) => d.kind === stage);
    })
    .map(({ event, signupEval }) => ({
      id: event.id,
      org: event.org,
      normalizedBank: normalizeOrgLabel(event.org),
      signupStatus: signupEval.status,
      deadlineTimeUnspecified: signupEval.deadlineTimeUnspecified,
      signupDetailStatuses: signupEval.detailStatuses,
      link: event.link,
      scheduleDetails: event.scheduleDetails,
      note: event.note,
      updatedAt: event.updatedAt,
      url: buildDeepLink(ctx.siteBaseUrl, '/calendar', 'list_recruitments', { event: event.id }),
    }));

  const topUrl = buildDeepLink(ctx.siteBaseUrl, '/calendar', 'list_recruitments', {
    ...(normalizedBankQuery ? { bank: normalizedBankQuery } : {}),
  });

  const payload = {
    source: SOURCE_NAME,
    url: topUrl,
    disclaimer: STANDARD_DISCLAIMER,
    dataUpdatedAt: calendar.updatedAt,
    timeZone: calendar.timeZone || 'Asia/Taipei',
    evaluatedAt,
    dateSemanticsNote:
      '日期與時間皆依原始資料回傳；未附鐘點之日期不推定為午夜 00:00，空字串代表未提供。純日期截止日於當日台北時間內寬鬆視為 signup_open 並標註 deadlineTimeUnspecified: true，實際截止鐘點請以簡章公告為準。',
    filters: {
      bank: bank ?? null,
      status: status ?? null,
      stage: stage ?? null,
    },
    totalMatched: matched.length,
    recruitments: matched,
  };

  return {
    result: makeToolResult(payload),
    primaryDimension: normalizedBankQuery || 'all',
    secondaryDimension: status || stage || 'all',
  };
}

// --- Tool 2: compare_score ---

function findSharedDistrict(bank: BankScores, roundIndex: number, regionName: string): string[] {
  const groups = bank.districts[roundIndex] ?? [];
  const found = groups.find((group) => group.includes(regionName));
  return found ? [...found] : [];
}

async function executeCompareScore(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<ToolExecutionOutcome> {
  const bankRaw = expectOptionalString(args, 'bank');
  if (!bankRaw) {
    throw new InvalidToolParamsError('Parameter "bank" is required.');
  }

  const scoreVal = args.score;
  if (typeof scoreVal !== 'number' || !Number.isFinite(scoreVal) || scoreVal < 0 || scoreVal > 100) {
    throw new InvalidToolParamsError('Parameter "score" is required and must be a finite number between 0 and 100.');
  }

  const regionRaw = expectOptionalString(args, 'region');
  const roundRaw = expectOptionalString(args, 'round');
  const limitRaw = args.limit_rounds;
  let limitRounds = 5;
  if (limitRaw !== undefined && limitRaw !== null) {
    if (typeof limitRaw !== 'number' || !Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 20) {
      throw new InvalidToolParamsError('Parameter "limit_rounds" must be an integer between 1 and 20.');
    }
    limitRounds = limitRaw;
  }

  const scores = await ctx.dataSource.getScores();
  const bank = resolveScoresBank(scores.banks, bankRaw);
  if (!bank) {
    return {
      result: makeToolResult(
        {
          source: SOURCE_NAME,
          url: buildDeepLink(ctx.siteBaseUrl, '/scores-map', 'compare_score'),
          disclaimer: STANDARD_DISCLAIMER,
          dataUpdatedAt: scores.meta.generated,
          error: 'unknown_bank',
          message: `找不到對應的銀行「${bankRaw}」。目前僅收錄八大公股銀行歷年筆試門檻。`,
          supportedBanks: scores.banks.map((b) => b.name),
        },
        true,
      ),
      primaryDimension: 'unknown_bank',
      secondaryDimension: 'none',
    };
  }

  const matchedRegions = regionRaw ? resolveBankRegions(bank, regionRaw) : bank.regions;
  if (matchedRegions.length === 0) {
    return {
      result: makeToolResult(
        {
          source: SOURCE_NAME,
          url: buildDeepLink(ctx.siteBaseUrl, '/scores-map', 'compare_score', {
            bank: bank.name,
            round: 'latest',
          }),
          disclaimer: STANDARD_DISCLAIMER,
          dataUpdatedAt: scores.meta.generated,
          error: 'unknown_region',
          message: `在「${bank.name}」找不到符合「${regionRaw}」的考區或類組。`,
          bank: bank.name,
          availableRegions: bank.regions.map((r) => r.region),
        },
        true,
      ),
      primaryDimension: bank.name,
      secondaryDimension: 'unknown_region',
    };
  }

  // Select round indices (ordered newest -> oldest).
  let selectedRoundIndices: number[] = [];
  let exactSingleRoundLabel: string | null = null;

  if (roundRaw && roundRaw.toLowerCase() !== 'latest') {
    const exactIdx = bank.rounds.indexOf(roundRaw);
    if (exactIdx >= 0) {
      selectedRoundIndices = [exactIdx];
      exactSingleRoundLabel = bank.rounds[exactIdx];
    } else {
      const foldedRound = foldTaiwanText(roundRaw);
      const partial = bank.rounds
        .map((label, idx) => ({ label, idx }))
        .filter(({ label }) => foldTaiwanText(label).includes(foldedRound))
        .map(({ idx }) => idx)
        .reverse();
      if (partial.length === 0) {
        return {
          result: makeToolResult(
            {
              source: SOURCE_NAME,
              url: buildDeepLink(ctx.siteBaseUrl, '/scores-map', 'compare_score', {
                bank: bank.name,
                round: 'latest',
              }),
              disclaimer: STANDARD_DISCLAIMER,
              dataUpdatedAt: scores.meta.generated,
              error: 'unknown_round',
              message: `在「${bank.name}」找不到符合「${roundRaw}」的招考梯次。`,
              bank: bank.name,
              availableRounds: bank.rounds,
            },
            true,
          ),
          primaryDimension: bank.name,
          secondaryDimension: 'unknown_round',
        };
      }
      selectedRoundIndices = partial.slice(0, limitRounds);
      if (selectedRoundIndices.length === 1) {
        exactSingleRoundLabel = bank.rounds[selectedRoundIndices[0]];
      }
    }
  } else {
    const start = Math.max(0, bank.rounds.length - limitRounds);
    for (let i = bank.rounds.length - 1; i >= start; i -= 1) {
      selectedRoundIndices.push(i);
    }
  }

  const deepLinkRound = exactSingleRoundLabel ?? 'latest';
  const primaryRegionForLink = regionRaw ? matchedRegions[0].region : undefined;
  const topUrl = buildDeepLink(ctx.siteBaseUrl, '/scores-map', 'compare_score', {
    bank: bank.name,
    round: deepLinkRound,
    ...(primaryRegionForLink ? { region: primaryRegionForLink } : {}),
  });

  const regionsOutput = matchedRegions.map((reg) => {
    let latestAvailable: {
      bank: string;
      round: string;
      region: string;
      cutoff: number;
      diff: number;
      status: 'above_or_equal' | 'below';
      sharedDistrictWith: string[];
    } | null = null;

    for (let i = bank.rounds.length - 1; i >= 0; i -= 1) {
      const v = reg.vals[i];
      if (v !== null && v !== undefined) {
        latestAvailable = {
          bank: bank.name,
          round: bank.rounds[i],
          region: reg.region,
          cutoff: v,
          diff: round2(scoreVal - v),
          status: scoreVal >= v ? 'above_or_equal' : 'below',
          sharedDistrictWith: findSharedDistrict(bank, i, reg.region),
        };
        break;
      }
    }

    const rounds = selectedRoundIndices.map((idx) => {
      const cutoff = reg.vals[idx] ?? null;
      return {
        bank: bank.name,
        round: bank.rounds[idx],
        region: reg.region,
        cutoff,
        diff: cutoff === null ? null : round2(scoreVal - cutoff),
        status: cutoff === null ? 'no_data' : scoreVal >= cutoff ? 'above_or_equal' : 'below',
        sharedDistrictWith: findSharedDistrict(bank, idx, reg.region),
      };
    });

    const hasNoDataInSelectedRounds = rounds.some((r) => r.cutoff === null);

    return {
      bank: bank.name,
      region: reg.region,
      isCore: reg.isCore,
      parent: reg.parent,
      nonGeo: reg.nonGeo,
      latestAvailable,
      hasNoDataInSelectedRounds,
      rounds,
      url: buildDeepLink(ctx.siteBaseUrl, '/scores-map', 'compare_score', {
        bank: bank.name,
        round: deepLinkRound,
        region: reg.region,
      }),
    };
  });

  const payload = {
    source: SOURCE_NAME,
    url: topUrl,
    disclaimer: STANDARD_DISCLAIMER,
    dataUpdatedAt: scores.meta.generated,
    bank: bank.name,
    candidateScore: scoreVal,
    selectedRounds: selectedRoundIndices.map((idx) => bank.rounds[idx]),
    comparisonWarning:
      '不同銀行、職等、職組（例如一般／經驗、兆6／兆8、一銀 A/B/C 組）的考科、題型與加權方式各異，分數未必可直接比較。cutoff 為 null 表示該梯次該考區無可用分數（未開缺或未收錄），不可當作 0 分，也不可內插或以他區估算。',
    matchedRegionCount: regionsOutput.length,
    regions: regionsOutput,
  };

  return {
    result: makeToolResult(payload),
    primaryDimension: bank.name,
    secondaryDimension: primaryRegionForLink || 'all_regions',
  };
}

// --- Tool 3: draw_interview_questions (filtered draw + personalized rule-based recommendation) ---

function shuffleCopy<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildSelectorProfileLink(
  siteBaseUrl: string,
  profile: CandidateProfile,
): string {
  const query: Record<string, string | undefined> = {};
  if (profile.ageRange !== 'unset') query.age = profile.ageRange;
  if (profile.workYears !== 'unset') query.work = profile.workYears;
  if (profile.isFreshGraduate !== 'unset') query.fresh = profile.isFreshGraduate;
  if (profile.hasBankExperience !== 'unset') query.bank = profile.hasBankExperience;
  if (profile.hasBankExperience === 'yes' && profile.bankYears !== defaultProfile.bankYears) {
    query.bankYears = profile.bankYears;
  }
  if (profile.hasSalesExperience !== 'unset') query.sales = profile.hasSalesExperience;
  if (profile.targetFocus !== defaultProfile.targetFocus) query.focus = profile.targetFocus;
  return buildDeepLink(siteBaseUrl, '/selector', 'draw_interview_questions', query);
}

async function executeDrawInterviewQuestions(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<ToolExecutionOutcome> {
  const category = expectOptionalString(args, 'category');
  const difficulty = expectOptionalString(args, 'difficulty');
  const keyword = expectOptionalString(args, 'keyword');
  const includeKeyPoints = expectOptionalBoolean(args, 'include_key_points') ?? true;

  let count = 3;
  if (args.count !== undefined && args.count !== null) {
    if (typeof args.count !== 'number' || !Number.isInteger(args.count) || args.count < 1 || args.count > 10) {
      throw new InvalidToolParamsError('Parameter "count" must be an integer between 1 and 10.');
    }
    count = args.count;
  }

  let tags: QuestionTag[] = [];
  if (args.tags !== undefined && args.tags !== null) {
    if (!Array.isArray(args.tags) || !args.tags.every((t) => typeof t === 'string' && VALID_QUESTION_TAGS.has(t))) {
      throw new InvalidToolParamsError('Parameter "tags" must be an array of valid question tag identifiers.');
    }
    tags = args.tags as QuestionTag[];
  }

  if (difficulty !== undefined && !VALID_DIFFICULTIES.has(difficulty)) {
    throw new InvalidToolParamsError('Parameter "difficulty" must be one of: 核心必練, 基礎, 情境題, 進階.');
  }

  // Optional personalized recommendation parameters (shared with src/lib/scoringCore.ts).
  const ageRange = expectOptionalString(args, 'age_range');
  const workYears = expectOptionalString(args, 'work_years');
  const isFreshGraduate = expectOptionalBoolean(args, 'is_fresh_graduate');
  const hasBankExperience = expectOptionalBoolean(args, 'has_bank_experience');
  const bankYears = expectOptionalString(args, 'bank_years');
  const hasSalesExperience = expectOptionalBoolean(args, 'has_sales_experience');
  const targetFocus = expectOptionalString(args, 'target_focus');

  if (ageRange !== undefined && !VALID_AGE_RANGES.has(ageRange)) {
    throw new InvalidToolParamsError('Parameter "age_range" must be one of: under24, 25to29, 30plus.');
  }
  if (workYears !== undefined && !VALID_WORK_YEARS.has(workYears)) {
    throw new InvalidToolParamsError('Parameter "work_years" must be one of: none, under2, 2to5, 5plus.');
  }
  if (bankYears !== undefined && !VALID_BANK_YEARS.has(bankYears)) {
    throw new InvalidToolParamsError('Parameter "bank_years" must be one of: under1, 1to3, 3plus.');
  }
  if (targetFocus !== undefined && !VALID_TARGET_FOCUS.has(targetFocus)) {
    throw new InvalidToolParamsError(
      'Parameter "target_focus" must be one of: balanced, motivation, sales, service, compliance, news.',
    );
  }

  const hasProfileInput =
    ageRange !== undefined ||
    workYears !== undefined ||
    isFreshGraduate !== undefined ||
    hasBankExperience !== undefined ||
    bankYears !== undefined ||
    hasSalesExperience !== undefined ||
    targetFocus !== undefined;

  const interviews = await ctx.dataSource.getInterviews();
  // Strictly restrict to official 123-question bank (IDs 1-123); never mix reports[] or sessions[].
  const officialBank = interviews.questions.filter(
    (q) => Number.isInteger(q.id) && q.id >= 1 && q.id <= 123,
  );

  const foldedCategory = category ? foldTaiwanText(category) : '';
  const foldedKeyword = keyword ? foldTaiwanText(keyword) : '';

  const filtered = officialBank.filter((q) => {
    if (foldedCategory && !foldTaiwanText(q.category).includes(foldedCategory)) return false;
    if (difficulty && q.difficulty !== difficulty) return false;
    if (tags.length > 0 && !tags.every((t) => q.tags.includes(t))) return false;
    if (foldedKeyword) {
      const hay = foldTaiwanText(`${q.question} ${q.category} ${q.tags.join(' ')}`);
      if (!hay.includes(foldedKeyword)) return false;
    }
    return true;
  });

  if (hasProfileInput) {
    const profile: CandidateProfile = {
      ...defaultProfile,
      ageRange: (ageRange as CandidateProfile['ageRange'] | undefined) ?? 'unset',
      workYears: (workYears as CandidateProfile['workYears'] | undefined) ?? 'unset',
      isFreshGraduate: isFreshGraduate === undefined ? 'unset' : isFreshGraduate ? 'yes' : 'no',
      hasBankExperience: hasBankExperience === undefined ? 'unset' : hasBankExperience ? 'yes' : 'no',
      bankYears: (bankYears as CandidateProfile['bankYears'] | undefined) ?? defaultProfile.bankYears,
      hasSalesExperience: hasSalesExperience === undefined ? 'unset' : hasSalesExperience ? 'yes' : 'no',
      targetFocus: (targetFocus as CandidateProfile['targetFocus'] | undefined) ?? defaultProfile.targetFocus,
    };

    // Match SelectorPage.tsx scoring semantics: unspecified yes/no flags evaluate as 'no' once profile mode is active.
    const scoringProfile: CandidateProfile = {
      ...profile,
      isFreshGraduate: profile.isFreshGraduate === 'yes' ? 'yes' : 'no',
      hasBankExperience: profile.hasBankExperience === 'yes' ? 'yes' : 'no',
      hasSalesExperience: profile.hasSalesExperience === 'yes' ? 'yes' : 'no',
    };

    const ranked = filtered
      .map((q) => ({ item: q, scored: scoreQuestion(q, scoringProfile) }))
      .sort((a, b) => b.scored.score - a.scored.score || a.item.id - b.item.id)
      .slice(0, count)
      .map(({ item, scored }) => ({
        id: item.id,
        question: item.question,
        category: item.category,
        tags: item.tags,
        difficulty: item.difficulty,
        fitScore: scored.score,
        reasons: scored.reasons,
        ...(includeKeyPoints ? { keyPoints: item.keyPoints } : {}),
        url: buildDeepLink(ctx.siteBaseUrl, '/selector', 'draw_interview_questions', { q: String(item.id) }),
      }));

    const payload = {
      source: SOURCE_NAME,
      url: buildSelectorProfileLink(ctx.siteBaseUrl, profile),
      disclaimer: STANDARD_DISCLAIMER,
      dataUpdatedAt: interviews.updatedAt,
      mode: 'personalized_recommendation',
      datasetScope: 'questions_123_only',
      note: '題目與適配度分數皆使用與網站 /selector 相同之規則式推薦算法（僅反映條件適配優先順序，非錄取機率）；完整示範回答、社群評分、留言討論與本機練習進度請透過每題連結回網站查看。',
      totalMatchedInPool: filtered.length,
      returnedCount: ranked.length,
      questions: ranked,
    };

    return {
      result: makeToolResult(payload),
      primaryDimension: category || profile.targetFocus,
      secondaryDimension: 'personalized',
    };
  }

  const drawn = shuffleCopy(filtered, ctx.random)
    .slice(0, count)
    .map((item) => ({
      id: item.id,
      question: item.question,
      category: item.category,
      tags: item.tags,
      difficulty: item.difficulty,
      ...(includeKeyPoints ? { keyPoints: item.keyPoints } : {}),
      url: buildDeepLink(ctx.siteBaseUrl, '/selector', 'draw_interview_questions', { q: String(item.id) }),
    }));

  const payload = {
    source: SOURCE_NAME,
    url: buildDeepLink(ctx.siteBaseUrl, '/selector', 'draw_interview_questions'),
    disclaimer: STANDARD_DISCLAIMER,
    dataUpdatedAt: interviews.updatedAt,
    mode: 'filtered_draw',
    datasetScope: 'questions_123_only',
    note: '僅從 123 題正式口試題庫（ID 1–123）抽題，未混入考生原始回報（reports）或改寫練習題（sessions）。完整示範回答、社群評分與留言討論請透過每題連結回網站查看。',
    totalMatchedInPool: filtered.length,
    returnedCount: drawn.length,
    questions: drawn,
  };

  return {
    result: makeToolResult(payload),
    primaryDimension: category || (tags[0] ?? 'all'),
    secondaryDimension: 'filtered_draw',
  };
}

// --- Tool 4: get_venue_info ---

async function executeGetVenueInfo(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<ToolExecutionOutcome> {
  const name = expectOptionalString(args, 'name');
  const bank = expectOptionalString(args, 'bank');
  const reportId = expectOptionalString(args, 'report_id');
  const stage = expectOptionalString(args, 'stage');

  if (stage !== undefined && stage !== 'written' && stage !== 'interview') {
    throw new InvalidToolParamsError('Parameter "stage" must be either "written" or "interview".');
  }

  const venues = await ctx.dataSource.getVenues();
  const foldedName = name ? foldTaiwanText(name) : '';
  const normalizedBank = bank ? normalizeBankQuery(bank).displayName : '';

  const matchedVenues = venues.examVenues
    .filter((v) => {
      if (!foldedName) return !reportId && !bank && !stage;
      const hay = foldTaiwanText(`${v.name} ${v.area} ${v.address} ${v.mrt.station}`);
      return hay.includes(foldedName);
    })
    .map((v) => ({
      name: v.name,
      area: v.area,
      address: v.address,
      lat: v.lat,
      lng: v.lng,
      mrt: {
        station: v.mrt.station,
        straightLineMeters: v.mrt.meters,
        lines: v.mrt.lines.map((code) => ({
          code,
          name: venues.mrtLines[code]?.name ?? code,
        })),
      },
      googleMapsUrl: v.googleMapsUrl,
    }));

  const matchedReports = venues.reports
    .filter((r) => {
      if (reportId && r.reportId.toLowerCase() !== reportId.toLowerCase()) return false;
      if (bank && !matchesBankFilter(r.bank, bank)) return false;
      if (stage && r.stage !== stage) return false;
      if (foldedName && !reportId && !bank && !stage) {
        const hay = foldTaiwanText(
          `${r.bank} ${r.note ?? ''} ${r.rooms.map((rm) => `${rm.room} ${rm.note ?? ''}`).join(' ')}`,
        );
        return hay.includes(foldedName);
      }
      return true;
    })
    .map((r) => ({
      reportId: r.reportId,
      bank: r.bank,
      stage: r.stage,
      date: r.date,
      note: r.note ?? '',
      roomCount: r.roomCount,
      reportedAbsentRoomCount: r.reportedAbsentRoomCount,
      reportedAbsentTotal: r.reportedAbsentTotal,
      absentStatus: r.reportedAbsentTotal === null ? 'no_absence_report' : 'reported',
      rooms: r.rooms,
      url: buildDeepLink(ctx.siteBaseUrl, '/venues', 'get_venue_info', { report: r.reportId }, r.reportId),
    }));

  const topReportTarget = reportId
    ? matchedReports[0]?.reportId
    : matchedReports.length === 1 && !matchedVenues.length
      ? matchedReports[0].reportId
      : undefined;

  const topUrl = topReportTarget
    ? buildDeepLink(ctx.siteBaseUrl, '/venues', 'get_venue_info', { report: topReportTarget }, topReportTarget)
    : buildDeepLink(ctx.siteBaseUrl, '/venues', 'get_venue_info');

  const payload = {
    source: SOURCE_NAME,
    url: topUrl,
    disclaimer: STANDARD_DISCLAIMER,
    dataUpdatedAt: null,
    venueSemanticsNote:
      '考場捷運距離為 OpenStreetMap 座標直線公尺距離，實際步行時間會更長；正式試場地點一律以准考證為準。reportedAbsentTotal 為 null 表示該場次無缺考回報，不可解讀為 0 人缺考。',
    matchedVenueCount: matchedVenues.length,
    matchedReportCount: matchedReports.length,
    examVenues: matchedVenues,
    reports: matchedReports,
  };

  return {
    result: makeToolResult(payload),
    primaryDimension: normalizedBank || (matchedVenues[0]?.area ?? 'all'),
    secondaryDimension: stage || (reportId ? 'by_report_id' : 'all'),
  };
}

// --- Tool 5: estimate_salary (shared deterministic formula from src/lib/salary.ts) ---

async function executeEstimateSalary(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<ToolExecutionOutcome> {
  const yearsVal = args.years;
  if (
    typeof yearsVal !== 'number' ||
    !Number.isInteger(yearsVal) ||
    yearsVal < MIN_YEARS ||
    yearsVal > MAX_YEARS
  ) {
    throw new InvalidToolParamsError(
      `Parameter "years" is required and must be an integer between ${MIN_YEARS} and ${MAX_YEARS}.`,
    );
  }

  const includeYearlyBreakdown = expectOptionalBoolean(args, 'include_yearly_breakdown') ?? false;
  const summary = summarize(yearsVal);
  const targetYear = summary.perYear[summary.years - 1];
  const averageMonthly = Math.round(summary.average / 12);
  const promotionMilestones = summary.perYear.filter((row) => row.yearsAtGrade === 0);

  const payload = {
    source: SOURCE_NAME,
    url: buildDeepLink(ctx.siteBaseUrl, '/salary', 'estimate_salary'),
    disclaimer: STANDARD_DISCLAIMER,
    dataUpdatedAt: 'formula-v1',
    currency: 'TWD',
    years: summary.years,
    cumulativeTotal: summary.total,
    averageAnnual: summary.average,
    averageMonthly,
    targetYear,
    promotionMilestones,
    ...(includeYearlyBreakdown ? { yearlyBreakdown: summary.perYear } : {}),
    assumptions: {
      gradeBaseMonthly: GRADE_BASE,
      gradeSchedule: GRADE_SCHEDULE,
      annualRaiseRate: ANNUAL_RAISE,
      bonusMonths: BONUS_MONTHS,
      firstYearBonusFactor: FIRST_YEAR_BONUS_FACTOR,
      overtimeHoursPerMonth: OVERTIME_HOURS_PER_MONTH,
      overtimeRounding: 'Math.floor(monthly / 30 / 8 * 12) * 12',
      annualSavingsInterest: ANNUAL_SAVINGS_INTEREST,
    },
  };

  return {
    result: makeToolResult(payload),
    primaryDimension: `years_${summary.years}`,
    secondaryDimension: `grade_${targetYear.grade}`,
  };
}

// --- Dispatcher ---

export async function callMcpTool(
  toolName: string,
  rawArgs: unknown,
  ctx: ToolExecutionContext,
): Promise<ToolExecutionOutcome> {
  const args =
    rawArgs === undefined || rawArgs === null
      ? {}
      : typeof rawArgs === 'object' && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : null;

  if (!args) {
    throw new InvalidToolParamsError('Tool arguments must be a JSON object.');
  }

  switch (toolName) {
    case 'list_recruitments':
      return executeListRecruitments(args, ctx);
    case 'compare_score':
      return executeCompareScore(args, ctx);
    case 'draw_interview_questions':
      return executeDrawInterviewQuestions(args, ctx);
    case 'get_venue_info':
      return executeGetVenueInfo(args, ctx);
    case 'estimate_salary':
      return executeEstimateSalary(args, ctx);
    default:
      throw new InvalidToolParamsError(`Unknown tool: ${toolName}`);
  }
}

export const TOOL_NAMES = MCP_TOOLS.map((t) => t.name);
export const SUPPORTED_BANKS_SUMMARY = SUPPORTED_SCORES_BANKS;
