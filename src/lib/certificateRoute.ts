import { REQUIREMENTS, ROUTE_OVERRIDES, SLOTS, type BankName, type English, type Pick, type Requirement, type RoleId, type SlotId } from '../data/certificates.ts';

export type Level = 'apply' | 'onboard' | 'probation' | 'pick' | 'bonus';

const LEVEL_LABEL: Record<Exclude<Level, 'pick'>, string> = {
  apply: '報考必備',
  onboard: '到職前',
  probation: '試用期內',
  bonus: '加分',
};

// 越早要用到的證照權重越高；幾擇幾的不一定要選它，所以折半。
export const LEVEL_WEIGHT: Record<Level, number> = { apply: 1, onboard: 1, probation: 0.8, pick: 0.5, bonus: 0.1 };

export function levelOf(req: Requirement, slot: SlotId): Level | null {
  if (req.apply?.includes(slot)) return 'apply';
  if (req.onboard?.includes(slot)) return 'onboard';
  if (req.probation?.includes(slot)) return 'probation';
  if (req.applyPick?.from.includes(slot) || req.probationPick?.from.includes(slot)) return 'pick';
  if (req.bonus?.includes(slot)) return 'bonus';
  return null;
}

export const ENGLISH_LABEL: Record<English['need'], string> = { must: '報考必備', bonus: '加分', pay: '起敘較高', none: '' };

export const pickLabel = (pick: Pick) => `${pick.from.length} 擇 ${pick.count}`;

/** 顯示用標記；幾擇幾直接寫出該行庫的數字，例如「4 擇 1」。 */
export function levelLabel(req: Requirement, slot: SlotId): string | null {
  const level = levelOf(req, slot);
  if (level !== 'pick') return level && LEVEL_LABEL[level];
  const pick = [req.applyPick, req.probationPick].find((item) => item?.from.includes(slot));
  return pick ? pickLabel(pick) : null;
}

/** 以目前持有的證照，距離「可以報考並參加口試」還缺幾張。 */
export function missingToApply(req: Requirement, owned: ReadonlySet<SlotId>): number {
  const missing = (req.apply ?? []).filter((slot) => !owned.has(slot)).length;
  const pick = req.applyPick;
  if (!pick) return missing;
  return missing + Math.max(0, pick.count - pick.from.filter((slot) => owned.has(slot)).length);
}

/** 連同到職前與試用期的要求，全部達成還缺幾張。 */
export function missingInTotal(req: Requirement, owned: ReadonlySet<SlotId>): number {
  const required = new Set([...(req.apply ?? []), ...(req.onboard ?? []), ...(req.probation ?? [])]);
  const missing = [...required].filter((slot) => !owned.has(slot)).length;
  const pick = req.probationPick;
  if (!pick) return missing;
  return missing + Math.max(0, pick.count - pick.from.filter((slot) => owned.has(slot)).length);
}

export const requirementsFor = (role: RoleId) => REQUIREMENTS.filter((req) => req.role === role);

/** 排序用的職缺。一般金融人員的順序是給沒有經驗的人看，要求經驗的職缺只列在表格，不列入統計。 */
const rankedRequirements = (role: RoleId) =>
  requirementsFor(role).filter((req) => role !== 'general' || !req.experience);

function groupByBank(rows: Requirement[]) {
  const groups = new Map<BankName, Requirement[]>();
  for (const row of rows) groups.set(row.bank, [...(groups.get(row.bank) ?? []), row]);
  return groups;
}

const LEVEL_ORDER: Level[] = ['apply', 'onboard', 'probation', 'pick', 'bonus'];
export const byLevelOrder = (a: Level, b: Level) => LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b);

export type SlotStat = { slot: SlotId; score: number };

/** 以「家」為單位統計；同一家有多個職缺時取平均，避免職缺多的行庫被重複計算。只列為加分的類別不排入。 */
export function slotStats(role: RoleId): SlotStat[] {
  const groups = [...groupByBank(rankedRequirements(role)).values()];
  return SLOTS.flatMap(({ id }) => {
    const levels = groups.map((rows) => rows.map((row) => levelOf(row, id)));
    if (!levels.flat().some((level) => level && level !== 'bonus')) return [];
    const score = levels.reduce((total, bank) =>
      total + bank.reduce((sum, level) => sum + (level ? LEVEL_WEIGHT[level] : 0), 0) / bank.length, 0);
    return [{ slot: id, score }];
  });
}

export type RouteStep = SlotStat & { banksOpen: number; banksDone: number };

/** 依統計分數排序，再套用 ROUTE_OVERRIDES 的編輯判斷，並確保先決證照排在前面。 */
export function recommendedRoute(role: RoleId): { bankCount: number; openAtStart: number; steps: RouteStep[] } {
  const groups = groupByBank(rankedRequirements(role));
  const pending = slotStats(role).sort((a, b) => b.score - a.score);
  for (const { slot, before } of ROUTE_OVERRIDES.filter((rule) => rule.role === role)) {
    const from = pending.findIndex((stat) => stat.slot === slot);
    const to = pending.findIndex((stat) => stat.slot === before);
    if (from > to && to >= 0) pending.splice(to, 0, ...pending.splice(from, 1));
  }
  const owned = new Set<SlotId>();
  const countBanks = (missing: typeof missingToApply) =>
    [...groups.values()].filter((rows) => rows.some((row) => missing(row, owned) === 0)).length;

  const openAtStart = countBanks(missingToApply);
  const steps: RouteStep[] = [];
  while (pending.length > 0) {
    const index = pending.findIndex(({ slot }) =>
      (SLOTS.find((item) => item.id === slot)?.requires ?? []).every((id) => owned.has(id)));
    const [next] = pending.splice(Math.max(0, index), 1);
    owned.add(next.slot);
    steps.push({ ...next, banksOpen: countBanks(missingToApply), banksDone: countBanks(missingInTotal) });
  }
  return { bankCount: groups.size, openAtStart, steps };
}
