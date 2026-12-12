import { describe, expect, it } from 'vitest';
import { interviewData as data } from './interviewData';
import { interviewQuestions } from './questions.generated';
import { VENUE_REPORTS } from './venues';

describe('公開口試資料', () => {
  it('保留原始題號、完整分類標籤與答題重點，無篩選或個人化內容', () => {
    expect(data.questions.map(({ keyPoints, ...q }) => q)).toEqual(interviewQuestions);
    expect(data.questions.every((q) => q.keyPoints.length > 0)).toBe(true);
    expect(JSON.stringify(data)).not.toMatch(
      /"(?:answer|variants|profile|ageRange|workYears|note|absent|prompt)":/,
    );
  });

  it('每場面試回報都保留原始試場、題目和零散回報，不混入筆試資料', () => {
    const reports = VENUE_REPORTS.filter((r) => r.stage === 'interview');
    expect(data.reports.map((r) => r.reportId)).toEqual(reports.map((r) => r.id));
    for (const [i, report] of reports.entries()) {
      const result = data.reports[i];
      expect(result).toMatchObject({ bank: report.bank, date: report.date, extras: report.extras ?? [] });
      expect(result.rooms.flatMap((room) => room.items)).toEqual(report.sessions.flatMap((s) => s.questions ?? []));
    }
  });

  it('維持原有公開資料的延伸題組，保留對應的場次來源', () => {
    const ids = [...data.core, ...data.sessions.flatMap((s) => s.questions)].map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const session of data.sessions) {
      const report = data.reports.find((r) => r.reportId === session.reportId);
      expect(report).toMatchObject({ bank: session.bank, date: session.date });
      for (const q of session.questions) {
        if ('room' in q) expect(report!.rooms.map((r) => r.room)).toContain(q.room);
      }
    }
  });
});
