import rawCatalog from '../../public/data/interviews.v1.json';
import { describe, expect, it } from 'vitest';
import { VENUE_REPORTS } from '../data/venues';
import { interviewQuestions } from '../data/questions.generated';
import {
  CATALOG_PATH,
  MAX_QUESTIONS,
  makePack,
  musePrompt,
  parseCatalog,
  selectedQuestions,
} from './interviewPack';

const catalog = parseCatalog(rawCatalog);
const site = 'https://bank-interview-advisor.com';

describe('公開面試資料', () => {
  it('每一個題組都對應正確的面試回報，無場次編號時不補造試場', () => {
    const reports = VENUE_REPORTS.filter((r) => r.stage === 'interview');
    const ids = catalog.sessions.map((s) => s.reportId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const session of catalog.sessions) {
      const report = reports.find((r) => r.id === session.reportId);
      expect(report).toMatchObject({ bank: session.bank, date: session.date });
      for (const q of session.questions) {
        if (q.room) expect(report!.sessions.map((s) => s.room)).toContain(q.room);
        else expect(report!.extras?.length).toBeGreaterThan(0);
      }
    }
  });

  it('題號在所有場次及通用題中唯一，題組格式不符時拒絕載入', () => {
    const ids = [...catalog.core, ...catalog.sessions.flatMap((s) => s.questions)].map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(() => parseCatalog({ ...catalog, sessions: [] })).toThrow();
    expect(() => parseCatalog({ ...catalog, core: catalog.core.slice(0, 2) })).toThrow();
    expect(() => parseCatalog({ ...catalog, core: catalog.core.map((q) => ({ ...q, followUp: '' })) })).toThrow();
  });

  it('所有場次與題數都不混用其他銀行的回報，且換題不改動原始資料', () => {
    const before = JSON.stringify(catalog);
    for (const session of catalog.sessions) {
      for (const size of [3, 5, 8]) {
        const pack = makePack(catalog, session, [], 'exam', size, 7);
        expect(pack.questions).toHaveLength(size);
        expect(new Set(pack.questions.map((q) => q.id)).size).toBe(size);
        expect(pack.questions.filter((q) => q.source === 'session')).toHaveLength(
          Math.min(size, session.questions.length),
        );
        for (const q of pack.questions) {
          const allowed = q.source === 'session' ? session.questions : catalog.core;
          expect(allowed.map((item) => item.id)).toContain(q.id);
        }
      }
    }
    expect(JSON.stringify(catalog)).toBe(before);
  });
});

describe('交給個人 Muse 的資料', () => {
  it('只用白名單題號重建資料，保留篩選順序，不複製個資與答案', () => {
    const selected = selectedQuestions([9, '123', 1, 9, { ageRange: '30plus' }, -1, null, '私密文字']);
    expect(selected.map((q) => q.id)).toEqual(['q9', 'q1']);
    expect(selectedQuestions(undefined)).toEqual([]);
    const pack = makePack(catalog, 'selector', selected, 'coach', 5, 0);
    expect(pack.questions).toHaveLength(2);
    expect(pack.questions[0].question).toBe(interviewQuestions.find((q) => q.id === 9)?.question);
    for (const q of pack.questions) {
      expect(q.keyPoints.length).toBeGreaterThan(0);
      expect(Object.keys(q).sort()).toEqual(['followUp', 'id', 'keyPoints', 'question', 'source']);
    }
    expect(musePrompt(pack, site)).not.toMatch(/私密文字|ageRange|30plus|variants|workYears|answer"|更新題庫/);
    expect(selectedQuestions(interviewQuestions.map((q) => q.id))).toHaveLength(MAX_QUESTIONS);
  });

  it('指令完整內嵌本回合資料，僅在正式網站提供按需更新的固定路徑', () => {
    const pack = makePack(catalog, catalog.sessions[1], [], 'probe', 5, 1);
    const prompt = musePrompt(pack, site);
    expect(prompt).toContain('每題連續追問兩次');
    expect(prompt).toContain(site + CATALOG_PATH);
    expect(prompt).toContain('不要公開空間');
    expect(JSON.parse(prompt.split('\n\n').at(-1)!)).toEqual(pack);
    expect(musePrompt(pack, 'http://localhost:5186')).not.toMatch(/https?:\/\//);
    const core = makePack(catalog, 'core', [], 'exam', 3, 0);
    expect(core.questions.every((q) => q.source === 'core')).toBe(true);
    expect(core).not.toHaveProperty('reportId');
  });
});
