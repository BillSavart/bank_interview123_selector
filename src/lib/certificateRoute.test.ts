import { describe, expect, it } from 'vitest';
import { BANKS, BANK_SOURCES, REQUIREMENTS, ROLES, SLOTS, type SlotId } from '../data/certificates';
import { levelLabel, levelOf, missingInTotal, missingToApply, recommendedRoute, requirementsFor, slotStats } from './certificateRoute';

const find = (bank: string, title: string) => {
  const row = REQUIREMENTS.find((req) => req.bank === bank && req.title === title);
  if (!row) throw new Error(`missing ${bank} ${title}`);
  return row;
};
const own = (...slots: SlotId[]) => new Set<SlotId>(slots);

describe('certificate requirements data', () => {
  it('covers all eight banks for general staff and cites an official prospectus for every row', () => {
    expect(new Set(requirementsFor('general').map((req) => req.bank))).toEqual(new Set(BANKS));
    for (const req of REQUIREMENTS) {
      expect(BANK_SOURCES[req.source].url).toMatch(/^https:\/\/svc\.tabf\.org\.tw\/.+\.pdf$/);
    }
  });

  it('never lists a slot under two required stages of the same row', () => {
    for (const req of REQUIREMENTS) {
      const all = [...(req.apply ?? []), ...(req.onboard ?? []), ...(req.probation ?? []), ...(req.bonus ?? [])];
      expect(new Set(all).size, `${req.bank} ${req.title}`).toBe(all.length);
      for (const slot of req.probationPick?.from ?? []) expect(all).not.toContain(slot);
    }
  });
});

describe('English requirements', () => {
  it('lists every opening that cannot be applied for without an English certificate', () => {
    const must = REQUIREMENTS.flatMap((req) => (req.english ?? [])
      .filter((rule) => rule.need === 'must')
      .map((rule) => [req.bank, req.title, rule.when, rule.level].filter(Boolean).join(' ')));
    expect(must).toEqual([
      '土地銀行 一般金融人員 全民英檢初級',
      '第一銀行 一般行員 B 多益 700',
      '彰化銀行 一般行員（二） 多益 650',
      '兆豐銀行 辦事員（六職等） 金融基測報考 任一英檢，不限分數',
      '兆豐銀行 辦事員（七職等） 沒有 2 年經驗 多益 650',
      '兆豐銀行 辦事員（七職等） 有銀行 2 年經驗 任一英檢，不限分數',
      '兆豐銀行 高級辦事員（八職等） 沒有 2 年經驗 多益 700',
      '兆豐銀行 高級辦事員（八職等） 有金融業或會計師事務所 2 年經驗 多益 550',
    ]);
  });
});

describe('eligibility', () => {
  it('opens Bank of Taiwan with ethics and trust, and Land Bank only with six certificates', () => {
    const bot = find('臺灣銀行', '一般金融人員');
    expect(missingToApply(bot, own())).toBe(2);
    expect(missingToApply(bot, own('ethics', 'trust'))).toBe(0);
    expect(missingInTotal(bot, own('ethics', 'trust', 'life', 'basicFx'))).toBe(1);
    expect(missingToApply(find('土地銀行', '一般金融人員'), own('ethics', 'trust'))).toBe(4);
  });

  it('needs any one of three for Hua Nan, then all three before onboarding', () => {
    const hncb = find('華南銀行', '一般行員（金融業務組）');
    expect(missingToApply(hncb, own())).toBe(1);
    expect(missingToApply(hncb, own('property'))).toBe(0);
    expect(levelOf(hncb, 'life')).toBe('onboard');
    expect(missingInTotal(hncb, own('property'))).toBe(4);
  });
});

describe('labels', () => {
  it('spells out how many of how many for pick-some requirements', () => {
    expect(levelLabel(find('臺灣銀行', '一般金融人員'), 'invest')).toBe('4 擇 1');
    expect(levelLabel(find('彰化銀行', '一般行員（一）'), 'trust')).toBe('5 擇 2');
    expect(levelLabel(find('台灣企銀', '一般行員'), 'life')).toBe('3 擇 2');
    expect(levelLabel(find('臺灣銀行', '一般金融人員'), 'trust')).toBe('報考必備');
    expect(levelLabel(find('合作金庫', '一般金融人員'), 'life')).toBeNull();
  });
});

describe('recommended route', () => {
  it('lists First Bank C under general staff but keeps experienced openings out of the ranking', () => {
    const rowC = find('第一銀行', '一般行員 C');
    expect(rowC.role).toBe('general');
    expect(levelOf(rowC, 'control')).toBe('apply');
    // 只剩華南的試用期要求（0.8）；若 C 被算進來，分數會更高。
    expect(slotStats('general').find((stat) => stat.slot === 'control')?.score).toBeCloseTo(0.8);
  });

  it('puts derivatives before investment-linked insurance for general staff, and after it for wealth staff', () => {
    const order = (role: 'general' | 'wealth') => recommendedRoute(role).steps.map((step) => step.slot);
    expect(order('general').indexOf('invest') - order('general').indexOf('deriv')).toBe(1);
    expect(order('wealth').indexOf('invest')).toBeLessThan(order('wealth').indexOf('deriv'));
  });

  it('keeps prerequisites first and ends with every bank satisfied', () => {
    for (const { id } of ROLES) {
      const { steps, bankCount } = recommendedRoute(id);
      const order = steps.map((step) => step.slot);
      for (const { id: slot, requires = [] } of SLOTS) {
        if (!order.includes(slot)) continue;
        for (const first of requires) expect(order.indexOf(first)).toBeLessThan(order.indexOf(slot));
      }
      expect(steps.at(-1)).toMatchObject({ banksOpen: bankCount, banksDone: bankCount });
    }
  });

  it('supports the page headline: the same top three for both roles that show a route', () => {
    const routed = ROLES.filter((role) => role.route).map((role) => role.id);
    expect(routed).toEqual(['general', 'wealth']);
    for (const id of routed) {
      expect(recommendedRoute(id).steps.slice(0, 3).map((step) => step.slot)).toEqual(['trust', 'ethics', 'life']);
    }
  });
});
