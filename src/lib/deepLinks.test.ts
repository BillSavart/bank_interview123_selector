import { describe, expect, it } from 'vitest';
import {
  parseCalendarDeepLink,
  parseQuestionDeepLink,
  parseVenueDeepLink,
  resolveMapDeepLink,
} from './deepLinks';

describe('deepLinks parsers', () => {
  const validQuestionIds = new Set([1, 12, 87, 123]);
  const validReportIds = new Set(['bot-interview-20261018', 'tcb-interview-20260613']);
  const sampleBanks = [
    {
      name: '臺灣銀行',
      rounds: ['113一招', '114一招'],
      regions: [{ region: '大台北' }, { region: '桃園' }],
    },
    {
      name: '兆豐銀行',
      rounds: ['113', '114'],
      regions: [{ region: '大台北' }, { region: '台中' }],
    },
  ];

  it('parses /selector question deep links from ?q= and #q- formats', () => {
    expect(parseQuestionDeepLink('?q=12', '', validQuestionIds)).toBe(12);
    expect(parseQuestionDeepLink('?age=under24&q=87', '', validQuestionIds)).toBe(87);
    expect(parseQuestionDeepLink('', '#q-123', validQuestionIds)).toBe(123);
    expect(parseQuestionDeepLink('', '#12', validQuestionIds)).toBe(12);
    expect(parseQuestionDeepLink('?q=1', '#q-123', validQuestionIds)).toBe(1);
    expect(parseQuestionDeepLink('?q=999', '', validQuestionIds)).toBeNull();
    expect(parseQuestionDeepLink('?q=abc', '#bad', validQuestionIds)).toBeNull();
  });

  it('parses /venues report deep links from #hash and ?report=', () => {
    expect(parseVenueDeepLink('', '#bot-interview-20261018', validReportIds)).toBe('bot-interview-20261018');
    expect(parseVenueDeepLink('?report=tcb-interview-20260613', '', validReportIds)).toBe('tcb-interview-20260613');
    expect(parseVenueDeepLink('', '#all', validReportIds)).toBe('all');
    expect(parseVenueDeepLink('?report=all', '', validReportIds)).toBe('all');
    expect(parseVenueDeepLink('', '#unknown-id', validReportIds)).toBeNull();
    expect(parseVenueDeepLink('', '', validReportIds)).toBeNull();
  });

  it('resolves /scores-map bank, round, latest, and region with safe fallbacks', () => {
    expect(resolveMapDeepLink(sampleBanks, '?bank=兆豐銀行&round=113&region=台中')).toEqual({
      bankIdx: 1,
      roundIdx: 0,
      region: '台中',
    });
    expect(resolveMapDeepLink(sampleBanks, '?bank=臺灣銀行&round=latest&region=桃園')).toEqual({
      bankIdx: 0,
      roundIdx: -1,
      region: '桃園',
    });
    expect(resolveMapDeepLink(sampleBanks, '?bank=不存在&round=999&region=火星')).toEqual({
      bankIdx: 0,
      roundIdx: 1,
      region: null,
    });
  });

  it('parses /calendar event and bank deep links', () => {
    expect(parseCalendarDeepLink('?event=abc-123&bank=臺灣銀行,兆豐銀行')).toEqual({
      eventId: 'abc-123',
      banks: ['臺灣銀行', '兆豐銀行'],
    });
    expect(parseCalendarDeepLink('?bank=臺灣銀行&bank=第一銀行')).toEqual({
      eventId: null,
      banks: ['臺灣銀行', '第一銀行'],
    });
    expect(parseCalendarDeepLink('')).toEqual({ eventId: null, banks: [] });
  });
});
