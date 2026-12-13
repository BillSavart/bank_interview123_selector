// Pure URL deep-link parsers shared by SelectorPage, VenuePage, MapPage, and CalendarPage.
// Keeping these side-effect-free makes them trivial to unit-test and guarantees
// invalid/stale query parameters gracefully fall back to defaults.

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Parse a question deep link from `/selector?q=12` or `/selector#q-12`.
 * Returns a validated question ID or null.
 */
export function parseQuestionDeepLink(
  search: string,
  hash: string,
  validIds: ReadonlySet<number>,
): number | null {
  const params = new URLSearchParams(search);
  const rawQuery = params.get('q')?.trim();
  const rawHash = safeDecode(hash.replace(/^#/, '')).trim();
  const hashMatch = rawHash.match(/^(?:q-)?(\d+)$/i);
  const candidate = rawQuery && /^\d+$/.test(rawQuery) ? Number(rawQuery) : hashMatch ? Number(hashMatch[1]) : null;
  if (candidate === null || !Number.isInteger(candidate) || !validIds.has(candidate)) return null;
  return candidate;
}

/**
 * Parse a venue report deep link from `/venues#<reportId>` or `/venues?report=<reportId>`.
 * Accepts `'all'` or any known report ID; returns null if unrecognized.
 */
export function parseVenueDeepLink(
  search: string,
  hash: string,
  validIds: ReadonlySet<string>,
): string | null {
  const params = new URLSearchParams(search);
  const rawHash = safeDecode(hash.replace(/^#/, '')).trim();
  const rawQuery = params.get('report')?.trim() ?? '';
  const candidate = rawHash || rawQuery;
  if (!candidate) return null;
  if (candidate === 'all') return 'all';
  return validIds.has(candidate) ? candidate : null;
}

export interface MapDeepLinkBank {
  name: string;
  rounds: string[];
  regions: Array<{ region: string }>;
}

export interface MapDeepLinkTarget {
  bankIdx: number;
  roundIdx: number;
  region: string | null;
}

/**
 * Resolve `/scores-map?bank=臺灣銀行&round=114一招&region=大台北`.
 * Supports `round=latest` (mapped to -1). Unknown values safely fall back to defaults.
 */
export function resolveMapDeepLink(
  banks: ReadonlyArray<MapDeepLinkBank>,
  search: string,
): MapDeepLinkTarget {
  if (!banks.length) return { bankIdx: 0, roundIdx: 0, region: null };
  const params = new URLSearchParams(search);
  const bankParam = params.get('bank')?.trim() ?? '';
  const roundParam = params.get('round')?.trim() ?? '';
  const regionParam = params.get('region')?.trim() ?? '';

  const foundBank = bankParam ? banks.findIndex((b) => b.name === bankParam) : -1;
  const bankIdx = foundBank >= 0 ? foundBank : 0;
  const bank = banks[bankIdx];

  let roundIdx = Math.max(0, bank.rounds.length - 1);
  if (roundParam === 'latest') {
    roundIdx = -1;
  } else if (roundParam) {
    const foundRound = bank.rounds.indexOf(roundParam);
    if (foundRound >= 0) roundIdx = foundRound;
  }

  const region =
    regionParam && bank.regions.some((r) => r.region === regionParam) ? regionParam : null;

  return { bankIdx, roundIdx, region };
}

export interface CalendarDeepLinkTarget {
  eventId: string | null;
  banks: string[];
}

/**
 * Parse `/calendar?event=<id>` and `/calendar?bank=臺灣銀行` (repeatable or comma-separated).
 */
export function parseCalendarDeepLink(search: string): CalendarDeepLinkTarget {
  const params = new URLSearchParams(search);
  const eventId = params.get('event')?.trim() || null;
  const banks = params
    .getAll('bank')
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);
  return { eventId, banks: [...new Set(banks)] };
}
