import { describe, expect, it } from 'vitest';
import { interviewData } from '../../../src/data/interviewData';
import { scoresData } from '../../../src/data/scoresData';
import { venuesData } from '../../../src/data/venuesData';
import {
  parseCalendarDeepLink,
  parseQuestionDeepLink,
  parseVenueDeepLink,
  resolveMapDeepLink,
} from '../../../src/lib/deepLinks';
import { summarize } from '../../../src/lib/salary';
import { defaultProfile, scoreQuestion } from '../../../src/lib/scoringCore';
import { profileFromParams } from '../../../src/lib/selectorStorage';
import { createDataSource } from '../src/dataSource';
import { RPC_ERRORS, handleMcpRequest } from '../src/mcpHandler';
import { createLocalFixedWindowLimiter } from '../src/rateLimit';
import type {
  AnalyticsDataPoint,
  CalendarResponse,
  InterviewDataset,
  ScoresDataset,
  VenuesDataset,
  WorkerEnv,
} from '../src/types';

const SAMPLE_CALENDAR: CalendarResponse = {
  updatedAt: '2026-12-14T09:30:00+08:00',
  timeZone: 'Asia/Taipei',
  events: [
    {
      id: 'evt-bot-115',
      org: '臺灣銀行115年新進人員甄試',
      signupStart: '2026-12-10',
      signupEnd: '2026-12-14',
      writtenExam: '2027-01-10',
      answerKey: '2027-01-11',
      writtenResult: '2027-02-01',
      interview: '2027-02-14',
      interview2: '2027-02-21',
      finalResult: '2027-03-01',
      link: 'https://svc.tabf.org.tw/115bot',
      note: '多類組分場次報名與面試',
      scheduleDetails: [
        { kind: 'signup', label: '一般金融人員', start: '2026-12-10', end: '2026-12-14', period: '' },
        { kind: 'signup', label: '資訊人員', start: '2026-12-01T10:00:00+08:00', end: '2026-12-14T17:00:00+08:00', period: '' },
        { kind: 'written', label: '筆試', start: '2027-01-10', end: '', period: '上午' },
        { kind: 'interview', label: '一面第一場', start: '2027-02-14', end: '', period: '上午' },
        { kind: 'interview', label: '一面第二場', start: '2027-02-15', end: '', period: '下午' },
        { kind: 'interview2', label: '二面', start: '2027-02-21', end: '', period: '全日' },
        { kind: 'final', label: '最終放榜', start: '2027-03-01', end: '', period: '下午' },
      ],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-14T09:30:00+08:00',
    },
    {
      id: 'evt-tcb-115',
      org: '合作金庫商業銀行115年新進人員甄試',
      signupStart: '2026-12-20T10:00:00+08:00',
      signupEnd: '2027-01-05T17:00:00+08:00',
      writtenExam: '2027-01-24',
      answerKey: '',
      writtenResult: '',
      interview: '2027-03-07',
      interview2: '',
      finalResult: '2027-03-16',
      link: 'https://svc.tabf.org.tw/115tcb',
      note: '',
      scheduleDetails: [
        { kind: 'signup', label: '全部類組', start: '2026-12-20T10:00:00+08:00', end: '2027-01-05T17:00:00+08:00', period: '' },
        { kind: 'written', label: '筆試', start: '2027-01-24', end: '', period: '' },
        { kind: 'interview', label: '口試', start: '2027-03-07', end: '', period: '' },
      ],
      createdAt: '2026-12-05T00:00:00.000Z',
      updatedAt: '2026-12-12T08:00:00+08:00',
    },
    {
      id: 'evt-tbb-114',
      org: '臺灣中小企業銀行114年第二次新進人員甄試',
      signupStart: '2026-11-01T10:00:00+08:00',
      signupEnd: '2026-11-15T17:00:00+08:00',
      writtenExam: '2026-11-30',
      answerKey: '',
      writtenResult: '',
      interview: '2026-12-20',
      interview2: '',
      finalResult: '2026-12-28',
      link: 'https://svc.tabf.org.tw/114tbb',
      note: '',
      scheduleDetails: [
        { kind: 'signup', label: '', start: '2026-11-01T10:00:00+08:00', end: '2026-11-15T17:00:00+08:00', period: '' },
        { kind: 'interview', label: '面試', start: '2026-12-20', end: '', period: '' },
      ],
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-15T17:00:00+08:00',
    },
  ],
};

function createFixtureFetch(overrides: Partial<Record<string, () => Response | Promise<Response>>> = {}) {
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const { pathname } = new URL(url);
    calls.push(pathname);

    const custom = overrides[pathname];
    if (custom) return custom();

    const json = (payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });

    if (pathname === '/api/calendar') return json(SAMPLE_CALENDAR);
    if (pathname === '/data/scores.v1.json') return json(scoresData as unknown as ScoresDataset);
    if (pathname === '/data/interviews.v1.json') return json(interviewData as unknown as InterviewDataset);
    if (pathname === '/data/venues.v1.json') return json(venuesData as unknown as VenuesDataset);
    return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
  };
  return { fetchImpl, calls };
}

function mcpPost(body: unknown, headers: Record<string, string> = {}, path = '/mcp'): Request {
  return new Request(`https://bank-interview-advisor.com${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'CF-Connecting-IP': '203.0.113.10',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('Cloudflare Workers Remote MCP Server', () => {
  const FIXED_NOW = Date.parse('2026-12-14T20:00:00+08:00');

  it('handles CORS preflight, health check, and rejects GET/DELETE /mcp with JSON-RPC 405 (no HTML)', async () => {
    const optRes = await handleMcpRequest(
      new Request('https://bank-interview-advisor.com/mcp', { method: 'OPTIONS' }),
    );
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(optRes.headers.get('Access-Control-Expose-Headers')).toContain('MCP-Protocol-Version');

    const healthRes = await handleMcpRequest(
      new Request('https://bank-interview-advisor.com/mcp/health', { method: 'GET' }),
    );
    expect(healthRes.status).toBe(200);
    const health = await healthRes.json();
    expect(health.ok).toBe(true);
    expect(health.transport).toBe('streamable-http');
    expect(health.tools).toEqual([
      'list_recruitments',
      'compare_score',
      'draw_interview_questions',
      'get_venue_info',
      'estimate_salary',
    ]);

    for (const method of ['GET', 'DELETE'] as const) {
      const res = await handleMcpRequest(new Request('https://bank-interview-advisor.com/mcp', { method }));
      expect(res.status).toBe(405);
      expect(res.headers.get('Content-Type')).toContain('application/json');
      expect(res.headers.get('Allow')).toBe('POST, OPTIONS');
      const body = await res.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.error.code).toBe(RPC_ERRORS.INVALID_REQUEST);
    }
  });

  it('supports initialize, notifications/initialized, ping, tools/list, and JSON-RPC batches', async () => {
    const initRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'vitest-client', version: '1.0.0' },
        },
      }),
    );
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get('MCP-Protocol-Version')).toBe('2025-06-18');
    const initBody = await initRes.json();
    expect(initBody.result.protocolVersion).toBe('2025-06-18');
    expect(initBody.result.serverInfo.name).toBe('bank-interview-advisor-mcp');
    expect(initBody.result.capabilities.tools.listChanged).toBe(false);

    const notifRes = await handleMcpRequest(
      mcpPost({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    );
    expect(notifRes.status).toBe(202);
    expect(await notifRes.text()).toBe('');

    const listRes = await handleMcpRequest(mcpPost({ jsonrpc: '2.0', id: 2, method: 'tools/list' }));
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.result.tools).toHaveLength(5);
    for (const tool of listBody.result.tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.destructiveHint).toBe(false);
      expect(tool.description.length).toBeGreaterThan(40);
      expect(tool.inputSchema.type).toBe('object');
    }

    const batchRes = await handleMcpRequest(
      mcpPost([
        { jsonrpc: '2.0', id: 'a', method: 'ping' },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 'b', method: 'resources/list' },
      ]),
    );
    expect(batchRes.status).toBe(200);
    const batchBody = await batchRes.json();
    expect(batchBody).toHaveLength(2);
    expect(batchBody[0]).toEqual({ jsonrpc: '2.0', id: 'a', result: {} });
    expect(batchBody[1]).toEqual({ jsonrpc: '2.0', id: 'b', result: { resources: [] } });
  });

  it('list_recruitments preserves full scheduleDetails without injecting midnight and evaluates Taipei signup statuses', async () => {
    const { fetchImpl } = createFixtureFetch();
    const dataSource = createDataSource({}, { fetchImpl, now: () => FIXED_NOW, useEdgeCache: false });

    const res = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: {
          name: 'list_recruitments',
          arguments: { bank: '台銀', status: 'signup_open', stage: 'interview2' },
        },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    const out = body.result.structuredContent;
    expect(out.source).toBe('公股銀行新手村');
    expect(out.disclaimer).toContain('非官方');
    expect(out.dataUpdatedAt).toBe('2026-12-14T09:30:00+08:00');
    expect(out.totalMatched).toBe(1);

    const evt = out.recruitments[0];
    expect(evt.id).toBe('evt-bot-115');
    // Multi-track: track 1 is date-only 2026-12-14 (open at 20:00 Taipei, deadlineTimeUnspecified=true),
    // track 2 ended at 17:00+08:00 (closed). Aggregate stays signup_open and raw strings are untouched.
    expect(evt.signupStatus).toBe('signup_open');
    expect(evt.deadlineTimeUnspecified).toBe(true);
    expect(evt.signupDetailStatuses[0].status).toBe('signup_open');
    expect(evt.signupDetailStatuses[1].status).toBe('closed');
    expect(evt.scheduleDetails).toHaveLength(SAMPLE_CALENDAR.events[0].scheduleDetails.length);
    expect(evt.scheduleDetails[0].start).toBe('2026-12-10');
    expect(evt.scheduleDetails[0].end).toBe('2026-12-14');
    expect(evt.scheduleDetails[0].start).not.toContain('00:00');

    // Verify deep link contract with frontend calendar parser + UTM params
    const parsedUrl = new URL(evt.url);
    expect(parsedUrl.searchParams.get('utm_source')).toBe('mcp');
    expect(parsedUrl.searchParams.get('utm_campaign')).toBe('list_recruitments');
    expect(parseCalendarDeepLink(parsedUrl.search).eventId).toBe('evt-bot-115');

    // Also verify upcoming + closed filters with bank aliases (合庫 / 台企銀)
    const upcomingRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'list_recruitments', arguments: { bank: '合庫', status: 'upcoming' } },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );
    const upcomingOut = (await upcomingRes.json()).result.structuredContent;
    expect(upcomingOut.totalMatched).toBe(1);
    expect(upcomingOut.recruitments[0].id).toBe('evt-tcb-115');

    const closedRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: { name: 'list_recruitments', arguments: { bank: '台企銀', status: 'closed' } },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );
    const closedOut = (await closedRes.json()).result.structuredContent;
    expect(closedOut.totalMatched).toBe(1);
    expect(closedOut.recruitments[0].id).toBe('evt-tbb-114');
  });

  it('compare_score normalizes bank/region aliases, preserves null without 0/interpolation, and emits valid frontend deep links', async () => {
    const { fetchImpl } = createFixtureFetch();
    const dataSource = createDataSource({}, { fetchImpl, now: () => FIXED_NOW, useEdgeCache: false });

    // 1. 臺灣銀行 新竹 has null in 114二招 and 82.32 in 114一招
    const res = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 20,
        method: 'tools/call',
        params: {
          name: 'compare_score',
          arguments: { bank: '台銀', region: '新竹市', score: 80 },
        },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );

    const out = (await res.json()).result.structuredContent;
    expect(out.source).toBe('公股銀行新手村');
    expect(out.bank).toBe('臺灣銀行');
    expect(out.comparisonWarning).toContain('null');

    const hsinchu = out.regions[0];
    expect(hsinchu.region).toBe('新竹');
    const round114Second = hsinchu.rounds.find((r: { round: string }) => r.round === '114二招');
    expect(round114Second.cutoff).toBeNull();
    expect(round114Second.diff).toBeNull();
    expect(round114Second.status).toBe('no_data');
    expect(hsinchu.latestAvailable.round).toBe('114一招');
    expect(hsinchu.latestAvailable.cutoff).toBe(82.32);
    expect(hsinchu.latestAvailable.diff).toBe(-2.32);
    expect(hsinchu.latestAvailable.status).toBe('below');

    // Deep link must resolve to exact canonical bank & region in frontend deepLinks.ts!
    const mapUrl = new URL(hsinchu.url);
    expect(mapUrl.searchParams.get('utm_source')).toBe('mcp');
    const resolved = resolveMapDeepLink(scoresData.banks, mapUrl.search);
    expect(scoresData.banks[resolved.bankIdx].name).toBe('臺灣銀行');
    expect(resolved.region).toBe('新竹');
    expect(resolved.roundIdx).toBe(-1);

    // 2. 臺灣銀行 台中 114一招 shares a combined district with 彰化
    const taichungRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 21,
        method: 'tools/call',
        params: {
          name: 'compare_score',
          arguments: { bank: '臺銀', region: '臺中', round: '114一招', score: 80 },
        },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );
    const tcOut = (await taichungRes.json()).result.structuredContent;
    expect(tcOut.regions[0].rounds[0].sharedDistrictWith).toEqual(['台中', '彰化']);

    // 3. Unknown bank returns structured tool error (isError: true) with supported bank list
    const unknownRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 22,
        method: 'tools/call',
        params: { name: 'compare_score', arguments: { bank: '玉山銀行', score: 75 } },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );
    const unknownBody = await unknownRes.json();
    expect(unknownBody.result.isError).toBe(true);
    expect(unknownBody.result.structuredContent.supportedBanks).toHaveLength(8);
  });

  it('draw_interview_questions restricts to IDs 1-123 and matches scoringCore.ts in personalized mode', async () => {
    const { fetchImpl } = createFixtureFetch();
    const dataSource = createDataSource({}, { fetchImpl, now: () => FIXED_NOW, useEdgeCache: false });
    const validIds = new Set(interviewData.questions.map((q) => q.id));

    // Mode A: filtered draw without keyPoints
    const drawRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 30,
        method: 'tools/call',
        params: {
          name: 'draw_interview_questions',
          arguments: { tags: ['compliance'], count: 4, include_key_points: false },
        },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW, random: () => 0.42 },
    );
    const drawOut = (await drawRes.json()).result.structuredContent;
    expect(drawOut.mode).toBe('filtered_draw');
    expect(drawOut.datasetScope).toBe('questions_123_only');
    expect(drawOut.questions).toHaveLength(4);
    for (const q of drawOut.questions) {
      expect(q.id).toBeGreaterThanOrEqual(1);
      expect(q.id).toBeLessThanOrEqual(123);
      expect(q.tags).toContain('compliance');
      expect('keyPoints' in q).toBe(false);
      const qUrl = new URL(q.url);
      expect(parseQuestionDeepLink(qUrl.search, qUrl.hash, validIds)).toBe(q.id);
    }

    // Mode B: personalized recommendation reusing src/lib/scoringCore.ts
    const recRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 31,
        method: 'tools/call',
        params: {
          name: 'draw_interview_questions',
          arguments: {
            age_range: '25to29',
            work_years: '2to5',
            is_fresh_graduate: false,
            has_bank_experience: false,
            has_sales_experience: false,
            target_focus: 'balanced',
            count: 5,
          },
        },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );
    const recOut = (await recRes.json()).result.structuredContent;
    expect(recOut.mode).toBe('personalized_recommendation');
    expect(recOut.questions).toHaveLength(5);

    const expectedProfile = {
      ...defaultProfile,
      ageRange: '25to29' as const,
      workYears: '2to5' as const,
      isFreshGraduate: 'no' as const,
      hasBankExperience: 'no' as const,
      hasSalesExperience: 'no' as const,
      targetFocus: 'balanced' as const,
    };
    const expectedTop5 = interviewData.questions
      .map((q) => scoreQuestion(q, expectedProfile))
      .sort((a, b) => b.score - a.score || a.question.id - b.question.id)
      .slice(0, 5);

    expect(recOut.questions.map((q: { id: number }) => q.id)).toEqual(expectedTop5.map((x) => x.question.id));
    expect(recOut.questions.map((q: { fitScore: number }) => q.fitScore)).toEqual(expectedTop5.map((x) => x.score));
    expect(recOut.questions[0].keyPoints.length).toBeGreaterThan(0);

    // Top-level profile deep link must round-trip cleanly through selectorStorage.ts
    const profileUrl = new URL(recOut.url);
    const parsedSelector = profileFromParams(profileUrl.searchParams);
    expect(parsedSelector).not.toBeNull();
    expect(parsedSelector!.profile.ageRange).toBe('25to29');
    expect(parsedSelector!.profile.hasBankExperience).toBe('no');
  });

  it('get_venue_info resolves MRT line names, preserves reportedAbsentTotal null, and places UTM before hash', async () => {
    const { fetchImpl } = createFixtureFetch();
    const dataSource = createDataSource({}, { fetchImpl, now: () => FIXED_NOW, useEdgeCache: false });
    const validReportIds = new Set(venuesData.reports.map((r) => r.reportId));

    const venueRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 40,
        method: 'tools/call',
        params: { name: 'get_venue_info', arguments: { name: '台師大' } },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );
    const venueOut = (await venueRes.json()).result.structuredContent;
    expect(venueOut.matchedVenueCount).toBe(1);
    expect(venueOut.examVenues[0].mrt.station).toBe('古亭');
    expect(venueOut.examVenues[0].mrt.lines.map((l: { name: string }) => l.name)).toEqual([
      '松山新店線',
      '中和新蘆線',
    ]);

    const nullAbsentReport = venuesData.reports.find((r) => r.reportedAbsentTotal === null);
    expect(nullAbsentReport).toBeDefined();

    const reportRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 41,
        method: 'tools/call',
        params: { name: 'get_venue_info', arguments: { report_id: nullAbsentReport!.reportId } },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );
    const reportOut = (await reportRes.json()).result.structuredContent;
    expect(reportOut.matchedReportCount).toBe(1);
    expect(reportOut.reports[0].reportedAbsentTotal).toBeNull();
    expect(reportOut.reports[0].absentStatus).toBe('no_absence_report');

    // Query params must appear BEFORE #hash, and parse cleanly with parseVenueDeepLink
    const rUrl = new URL(reportOut.reports[0].url);
    expect(rUrl.searchParams.get('utm_source')).toBe('mcp');
    expect(rUrl.hash).toBe(`#${encodeURIComponent(nullAbsentReport!.reportId)}`);
    expect(parseVenueDeepLink(rUrl.search, rUrl.hash, validReportIds)).toBe(nullAbsentReport!.reportId);
  });

  it('estimate_salary matches src/lib/salary.ts exactly and rejects invalid years', async () => {
    const res = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 50,
        method: 'tools/call',
        params: {
          name: 'estimate_salary',
          arguments: { years: 14, include_yearly_breakdown: true },
        },
      }),
    );
    const out = (await res.json()).result.structuredContent;
    const expected = summarize(14);
    expect(out.cumulativeTotal).toBe(expected.total);
    expect(out.averageAnnual).toBe(expected.average);
    expect(out.averageMonthly).toBe(Math.round(expected.average / 12));
    expect(out.targetYear.grade).toBe(9);
    expect(out.yearlyBreakdown).toHaveLength(14);
    expect(out.promotionMilestones.map((m: { grade: number }) => m.grade)).toEqual([5, 6, 7, 8, 9]);
    expect(new URL(out.url).pathname).toBe('/salary');

    const badRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 51,
        method: 'tools/call',
        params: { name: 'estimate_salary', arguments: { years: 31 } },
      }),
    );
    const badBody = await badRes.json();
    expect(badBody.error.code).toBe(RPC_ERRORS.INVALID_PARAMS);
  });

  it('caches upstream responses within TTL and refreshes after expiry', async () => {
    let clock = FIXED_NOW;
    const { fetchImpl, calls } = createFixtureFetch();
    const dataSource = createDataSource(
      {},
      { fetchImpl, now: () => clock, calendarTtlSeconds: 300, useEdgeCache: false },
    );

    const callCalendar = (id: number) =>
      handleMcpRequest(
        mcpPost({
          jsonrpc: '2.0',
          id,
          method: 'tools/call',
          params: { name: 'list_recruitments', arguments: {} },
        }),
        {},
        undefined,
        { dataSource, now: () => clock },
      );

    await callCalendar(1);
    clock += 60_000; // +1 min (still cached)
    await callCalendar(2);
    expect(calls).toEqual(['/api/calendar']);

    clock += 300_000; // past 5-min TTL
    await callCalendar(3);
    expect(calls).toEqual(['/api/calendar', '/api/calendar']);
  });

  it('returns standard JSON-RPC errors (never HTML or fake empty success) on upstream 502 HTML or rate limit 429', async () => {
    const { fetchImpl } = createFixtureFetch({
      '/api/calendar': () =>
        new Response('<html><body><h1>502 Bad Gateway</h1></body></html>', {
          status: 502,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    });
    const dataSource = createDataSource({}, { fetchImpl, now: () => FIXED_NOW, useEdgeCache: false });

    const upstreamRes = await handleMcpRequest(
      mcpPost({
        jsonrpc: '2.0',
        id: 60,
        method: 'tools/call',
        params: { name: 'list_recruitments', arguments: {} },
      }),
      {},
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );
    expect(upstreamRes.headers.get('Content-Type')).toContain('application/json');
    const upstreamBody = await upstreamRes.json();
    expect(upstreamBody.error.code).toBe(RPC_ERRORS.UPSTREAM_UNAVAILABLE);
    expect(upstreamBody.error.data.retryable).toBe(true);
    expect(upstreamBody.result).toBeUndefined();

    // Rate limit via Cloudflare binding mock
    const limitedEnv: WorkerEnv = {
      MCP_RATE_LIMITER: {
        async limit() {
          return { success: false };
        },
      },
    };
    const rlRes = await handleMcpRequest(
      mcpPost({ jsonrpc: '2.0', id: 61, method: 'tools/list' }),
      limitedEnv,
    );
    expect(rlRes.status).toBe(429);
    expect(rlRes.headers.get('Content-Type')).toContain('application/json');
    expect(Number(rlRes.headers.get('Retry-After'))).toBeGreaterThan(0);
    const rlBody = await rlRes.json();
    expect(rlBody.error.code).toBe(RPC_ERRORS.RATE_LIMITED);

    // Rate limit via local fixed-window fallback
    const limiter = createLocalFixedWindowLimiter(1, 60_000, () => FIXED_NOW);
    const first = await handleMcpRequest(
      mcpPost({ jsonrpc: '2.0', id: 62, method: 'ping' }),
      {},
      undefined,
      { rateLimiter: limiter, now: () => FIXED_NOW },
    );
    expect(first.status).toBe(200);
    const second = await handleMcpRequest(
      mcpPost({ jsonrpc: '2.0', id: 63, method: 'ping' }),
      {},
      undefined,
      { rateLimiter: limiter, now: () => FIXED_NOW },
    );
    expect(second.status).toBe(429);
    expect((await second.json()).error.code).toBe(RPC_ERRORS.RATE_LIMITED);
  });

  it('records privacy-safe Analytics Engine datapoints without IP or raw candidate score', async () => {
    const { fetchImpl } = createFixtureFetch();
    const dataSource = createDataSource({}, { fetchImpl, now: () => FIXED_NOW, useEdgeCache: false });
    const written: AnalyticsDataPoint[] = [];

    const env: WorkerEnv = {
      MCP_ANALYTICS: {
        writeDataPoint(dp) {
          if (dp) written.push(dp);
        },
      },
    };

    await handleMcpRequest(
      mcpPost(
        {
          jsonrpc: '2.0',
          id: 70,
          method: 'tools/call',
          params: { name: 'compare_score', arguments: { bank: '台銀', region: '台北', score: 78.65 } },
        },
        { 'CF-Connecting-IP': '198.51.100.42' },
      ),
      env,
      undefined,
      { dataSource, now: () => FIXED_NOW },
    );

    expect(written).toHaveLength(1);
    const dp = written[0];
    expect(dp.blobs).toEqual(['tools/call', 'compare_score', 'ok', '臺灣銀行', '大台北']);
    const serialized = JSON.stringify(dp);
    expect(serialized).not.toContain('198.51.100.42');
    expect(serialized).not.toContain('78.65');
  });
});
