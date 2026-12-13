import banksData from '../../public/banks-data.json' with { type: 'json' };

export const scoresDataPath = '/data/scores.v1.json';

// Lightweight written-exam cutoff dataset without the ~88 KB Taiwan county SVG
// map geometry in /banks-data.json, so agents and scripts can fetch all 8 banks'
// historical scores in a single small payload without truncation.
export const scoresData = {
  version: 1,
  provider: '公股銀行新手村',
  description:
    '八大公股銀行歷年各梯次與考區筆試門檻分數（不含地圖 SVG 幾何）。不同銀行的 rounds[] 索引不共用；vals[i] 為 null 表示無可用分數，請勿當作 0 或補值。',
  meta: banksData.meta,
  regionToCounty: banksData.regionToCounty,
  banks: banksData.banks,
};
