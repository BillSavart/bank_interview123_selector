import type { BankRegionScores, BankScores } from './types';

// Canonical bank identifiers used across scores.v1.json, calendar, and venues.
// Note that scores.v1.json uses 「臺灣銀行」 (traditional 臺) and 「台灣企銀」 (台),
// while calendar events / user queries mix both variants and short aliases.
interface BankAliasRule {
  canonicalScoresName: string;
  canonicalCalendarName: string;
  aliases: string[];
}

const BANK_RULES: BankAliasRule[] = [
  {
    canonicalScoresName: '臺灣銀行',
    canonicalCalendarName: '臺灣銀行',
    aliases: ['臺灣銀行', '台灣銀行', '臺銀', '台銀', 'bot'],
  },
  {
    canonicalScoresName: '土地銀行',
    canonicalCalendarName: '土地銀行',
    aliases: ['土地銀行', '臺灣土地銀行', '台灣土地銀行', '土銀', 'landbank'],
  },
  {
    canonicalScoresName: '合作金庫',
    canonicalCalendarName: '合作金庫',
    aliases: ['合作金庫', '合作金庫銀行', '合作金庫商業銀行', '合庫', '合庫銀', 'tcb'],
  },
  {
    canonicalScoresName: '第一銀行',
    canonicalCalendarName: '第一銀行',
    aliases: ['第一銀行', '第一商業銀行', '一銀', 'firstbank'],
  },
  {
    canonicalScoresName: '華南銀行',
    canonicalCalendarName: '華南銀行',
    aliases: ['華南銀行', '華南商業銀行', '華南', '華銀', 'hncb'],
  },
  {
    canonicalScoresName: '彰化銀行',
    canonicalCalendarName: '彰化銀行',
    aliases: ['彰化銀行', '彰化商業銀行', '彰銀', 'chb'],
  },
  {
    canonicalScoresName: '兆豐銀行',
    canonicalCalendarName: '兆豐銀行',
    aliases: ['兆豐銀行', '兆豐國際商業銀行', '兆豐', '兆銀', 'megabank'],
  },
  {
    canonicalScoresName: '台灣企銀',
    canonicalCalendarName: '臺灣企銀',
    aliases: [
      '台灣企銀',
      '臺灣企銀',
      '臺灣中小企業銀行',
      '台灣中小企業銀行',
      '台企銀',
      '臺企銀',
      '台企',
      '臺企',
      'tbb',
    ],
  },
];

// Additional institutions that appear in /api/calendar (outside the 8 scores banks).
const EXTRA_ORG_ALIASES: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: '農業金庫', aliases: ['農業金庫', '全國農業金庫', '農金'] },
  { canonical: '中央銀行', aliases: ['中央銀行', '央行'] },
  { canonical: '中華郵政', aliases: ['中華郵政', '郵局', '郵政'] },
  { canonical: '財金資訊', aliases: ['財金資訊', '財金公司', '財金'] },
  { canonical: '輸出入銀行', aliases: ['輸出入銀行', '中國輸出入銀行', '輸銀'] },
];

const REGION_ALIASES: Array<{ canonical: string; aliases: string[] }> = [
  {
    canonical: '大台北',
    aliases: ['大台北', '大臺北', '台北', '臺北', '台北市', '臺北市', '雙北', '北北基', '新北', '新北市'],
  },
  { canonical: '桃園', aliases: ['桃園', '桃園市', '桃園縣'] },
  { canonical: '新竹', aliases: ['新竹', '新竹市', '新竹縣', '竹苗'] },
  { canonical: '苗栗', aliases: ['苗栗', '苗栗縣'] },
  { canonical: '台中', aliases: ['台中', '臺中', '台中市', '臺中市'] },
  { canonical: '彰化', aliases: ['彰化', '彰化縣'] },
  { canonical: '南投', aliases: ['南投', '南投縣'] },
  { canonical: '雲林', aliases: ['雲林', '雲林縣'] },
  { canonical: '嘉義', aliases: ['嘉義', '嘉義市', '嘉義縣'] },
  { canonical: '台南', aliases: ['台南', '臺南', '台南市', '臺南市'] },
  { canonical: '高雄', aliases: ['高雄', '高雄市'] },
  { canonical: '屏東', aliases: ['屏東', '屏東縣'] },
  { canonical: '宜蘭', aliases: ['宜蘭', '宜蘭縣'] },
  { canonical: '花蓮', aliases: ['花蓮', '花蓮縣'] },
  { canonical: '台東', aliases: ['台東', '臺東', '台東縣', '臺東縣'] },
  { canonical: '澎湖', aliases: ['澎湖', '澎湖縣'] },
  { canonical: '金門', aliases: ['金門', '金門縣'] },
  { canonical: '馬祖', aliases: ['馬祖', '連江', '連江縣'] },
  { canonical: '基隆', aliases: ['基隆', '基隆市'] },
];

export function foldTaiwanText(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, '')
    .replace(/臺/g, '台')
    .toLowerCase();
}

export function normalizeBankQuery(raw: string): {
  scoresName: string | null;
  calendarKeywords: string[];
  displayName: string;
} {
  const trimmed = raw.trim();
  const folded = foldTaiwanText(trimmed);
  if (!folded) {
    return { scoresName: null, calendarKeywords: [], displayName: '' };
  }

  for (const rule of BANK_RULES) {
    const foldedAliases = rule.aliases.map(foldTaiwanText);
    if (foldedAliases.some((alias) => folded === alias || folded.includes(alias) || alias.includes(folded))) {
      return {
        scoresName: rule.canonicalScoresName,
        calendarKeywords: Array.from(
          new Set([
            foldTaiwanText(rule.canonicalScoresName),
            foldTaiwanText(rule.canonicalCalendarName),
            ...foldedAliases.filter((a) => a.length >= 2),
          ]),
        ),
        displayName: rule.canonicalScoresName,
      };
    }
  }

  for (const extra of EXTRA_ORG_ALIASES) {
    const foldedAliases = extra.aliases.map(foldTaiwanText);
    if (foldedAliases.some((alias) => folded === alias || folded.includes(alias) || alias.includes(folded))) {
      return {
        scoresName: null,
        calendarKeywords: Array.from(new Set([foldTaiwanText(extra.canonical), ...foldedAliases])),
        displayName: extra.canonical,
      };
    }
  }

  return {
    scoresName: null,
    calendarKeywords: [folded],
    displayName: trimmed,
  };
}

export function normalizeOrgLabel(org: string): string {
  const folded = foldTaiwanText(org);
  for (const rule of BANK_RULES) {
    if (rule.aliases.some((alias) => folded.includes(foldTaiwanText(alias)))) {
      return rule.canonicalCalendarName;
    }
  }
  for (const extra of EXTRA_ORG_ALIASES) {
    if (extra.aliases.some((alias) => folded.includes(foldTaiwanText(alias)))) {
      return extra.canonical;
    }
  }
  return org.replace(/\s*(民國)?\d.*$/, '').trim() || org.trim();
}

export function matchesBankFilter(targetText: string, bankQuery: string): boolean {
  const norm = normalizeBankQuery(bankQuery);
  if (!norm.calendarKeywords.length) return true;
  const foldedTarget = foldTaiwanText(targetText);
  return norm.calendarKeywords.some((kw) => foldedTarget.includes(kw));
}

export function resolveScoresBank(banks: BankScores[], bankQuery: string): BankScores | null {
  const trimmed = bankQuery.trim();
  if (!trimmed) return null;

  const exact = banks.find((b) => b.name === trimmed);
  if (exact) return exact;

  const norm = normalizeBankQuery(trimmed);
  if (norm.scoresName) {
    const byNorm = banks.find((b) => b.name === norm.scoresName);
    if (byNorm) return byNorm;
  }

  const folded = foldTaiwanText(trimmed);
  return (
    banks.find((b) => {
      const bf = foldTaiwanText(b.name);
      return bf === folded || bf.includes(folded) || folded.includes(bf);
    }) ?? null
  );
}

export function resolveBankRegions(bank: BankScores, regionQuery: string): BankRegionScores[] {
  const trimmed = regionQuery.trim();
  if (!trimmed) return bank.regions;

  const exact = bank.regions.find((r) => r.region === trimmed);
  if (exact) return [exact];

  const folded = foldTaiwanText(trimmed);

  // Check exact folded match first (e.g. 臺中 -> 台中, 旗山美濃 -> 旗山美濃)
  const foldedExact = bank.regions.find((r) => foldTaiwanText(r.region) === folded);
  if (foldedExact) return [foldedExact];

  // Check region alias table (e.g. 台北 / 雙北 / 新北 -> 大台北)
  for (const rule of REGION_ALIASES) {
    if (rule.aliases.some((alias) => foldTaiwanText(alias) === folded)) {
      const matched = bank.regions.filter(
        (r) => foldTaiwanText(r.region) === foldTaiwanText(rule.canonical) || r.parent === rule.canonical,
      );
      if (matched.length > 0) {
        // Put the core region first, followed by any sub-regions whose parent matches.
        return matched.sort((a, b) => Number(b.isCore) - Number(a.isCore));
      }
    }
  }

  // Fallback to substring match on region name or parent.
  return bank.regions.filter((r) => {
    const rf = foldTaiwanText(r.region);
    const pf = r.parent ? foldTaiwanText(r.parent) : '';
    return rf.includes(folded) || folded.includes(rf) || (pf && pf === folded);
  });
}

export const SUPPORTED_SCORES_BANKS = BANK_RULES.map((r) => r.canonicalScoresName);
