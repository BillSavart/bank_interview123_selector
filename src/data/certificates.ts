// 八大公股行庫各類組的證照與英文要求。
// 每一列要求都逐條核對過該梯次的官方簡章（見 source），換新簡章時請整列重看，
// 特別是「試用期間考核」那一節：很多行庫報名時不要證照，但試用期滿前要補齊。

export const certificatesReviewed = '2026-12-19';

/** 銀行簡章的「一格」要求。簡章常允許數張證照擇一，所以用類別而不是單張證照。 */
export type SlotId =
  | 'trust'
  | 'ethics'
  | 'life'
  | 'sitca'
  | 'invest'
  | 'property'
  | 'deriv'
  | 'fxIns'
  | 'control'
  | 'basicFx'
  | 'basicCredit';

export type Slot = {
  id: SlotId;
  name: string;
  short: string;
  /** 報考前必須先通過的類別。 */
  requires?: SlotId[];
};

// 順序同時是推薦路線同分時的先後。
export const SLOTS: Slot[] = [
  { id: 'trust', name: '信託業務', short: '信託' },
  { id: 'ethics', name: '金融常識與職業道德', short: '道德' },
  { id: 'life', name: '人身保險', short: '人身' },
  { id: 'sitca', name: '投信投顧', short: '投信投顧' },
  { id: 'deriv', name: '衍生性／結構型商品', short: '衍生性' },
  { id: 'invest', name: '投資型保險', short: '投資型', requires: ['life'] },
  { id: 'property', name: '財產保險', short: '產險' },
  { id: 'fxIns', name: '外幣保單', short: '外幣', requires: ['life'] },
  { id: 'control', name: '銀行內控', short: '內控' },
  { id: 'basicFx', name: '初階外匯', short: '外匯' },
  { id: 'basicCredit', name: '初階授信', short: '授信' },
];

export type RoleId = 'general' | 'experienced' | 'credit' | 'wealth';

/** route：是否排推薦考照順序。經驗行員與徵授信直接看各行庫的要求表格。 */
export const ROLES: { id: RoleId; name: string; route: boolean }[] = [
  { id: 'general', name: '一般金融人員', route: true },
  { id: 'experienced', name: '經驗行員', route: false },
  { id: 'credit', name: '徵授信人員', route: false },
  { id: 'wealth', name: '理財人員', route: true },
];

/** 編輯判斷：不看統計分數，指定類組裡 slot 固定排在 before 前面。 */
export const ROUTE_OVERRIDES: { role: RoleId; slot: SlotId; before: SlotId }[] = [
  { role: 'general', slot: 'deriv', before: 'invest' },
];

export const BANKS = ['臺灣銀行', '土地銀行', '合作金庫', '第一銀行', '華南銀行', '彰化銀行', '兆豐銀行', '台灣企銀'] as const;
export type BankName = (typeof BANKS)[number];

export type Pick = { count: number; from: SlotId[] };

/**
 * 英文門檻，一種報考條件一筆；門檻因經驗或報考管道而不同時，用 when 並列，不要寫進 note。
 * must：沒有就不能報考；bonus：口試加分；pay：影響起敘；none：這個條件下不要求。
 */
export type English = { need: 'must' | 'bonus' | 'pay' | 'none'; level: string; equals?: string; when?: string };

export type Requirement = {
  bank: BankName;
  role: RoleId;
  title: string;
  experience?: string;
  /** 口試（或書審）前就要有。 */
  apply?: SlotId[];
  /** 口試前從中具備幾張即可。 */
  applyPick?: Pick;
  /** 到職前要有。 */
  onboard?: SlotId[];
  /** 試用期滿前要有。 */
  probation?: SlotId[];
  /** 試用期滿前從中取得幾張即可。 */
  probationPick?: Pick;
  /** 簡章列為口試加分。 */
  bonus?: SlotId[];
  note?: string;
  english?: English[];
  source: SourceId;
};

const TABF = 'https://svc.tabf.org.tw/_File/Download';

export const BANK_SOURCES = {
  bot: { label: '臺灣銀行 115 年第 2 次', period: '115/8/6–8/26', url: `${TABF}/115bot05/Readme/10545Readme547164.pdf` },
  land: { label: '土地銀行 115 年', period: '115/6/25–7/8', url: `${TABF}/115landbank01/Readme/10535Readme390632.pdf` },
  tcb: { label: '合作金庫 115 年第 2 次', period: '115/3/2–4/8', url: `${TABF}/115tcbbank02/Readme/10504Readme240199.pdf` },
  first: { label: '第一銀行 115 年第 2 次', period: '115/10/1–10/20', url: `${TABF}/115firstbank04/Readme/10551Readme191501.pdf` },
  hncb: { label: '華南銀行 115 年度', period: '114/11/20–12/3', url: `${TABF}/114hncb08/Readme/10487Readme172881.pdf` },
  chb: { label: '彰化銀行 115 年新進人員', period: '115/3/11–3/24', url: `${TABF}/115chb01/Readme/10507Readme947594.pdf` },
  chbExp: { label: '彰化銀行 115 年經驗行員', period: '115/9/7–10/5', url: `${TABF}/115chb05/Readme/10546Readme041123.pdf` },
  mega: { label: '兆豐銀行 115 年新進行員', period: '115/3/31–4/20', url: `${TABF}/115megabank03/Readme/10514Readme168287.pdf` },
  megaRm: { label: '兆豐銀行 115 年第 2 次理專', period: '115/10/8–12/23', url: `${TABF}/115megabank04/Readme/10553Readme028970.pdf` },
  tbb: { label: '台灣企銀 115 年度', period: '115/4/30–5/13', url: `${TABF}/115tbb01/Readme/10520Readme877630.pdf` },
} satisfies Record<string, { label: string; period: string; url: string }>;

export type SourceId = keyof typeof BANK_SOURCES;

export const REQUIREMENTS: Requirement[] = [
  // --- 一般金融人員 ---
  {
    bank: '臺灣銀行', role: 'general', title: '一般金融人員',
    apply: ['ethics', 'trust'],
    probation: ['life', 'basicFx'],
    probationPick: { count: 1, from: ['deriv', 'invest', 'fxIns', 'sitca'] },
    note: '道德證照效期須在 116/12/31 以後。投信投顧這一格只收投信投顧業務員或法規乙科。',
    english: [{ need: 'bonus', level: '全民英檢中級', equals: '多益 550' }], source: 'bot',
  },
  {
    bank: '土地銀行', role: 'general', title: '一般金融人員',
    apply: ['ethics', 'trust', 'life', 'property', 'deriv', 'sitca'],
    probation: ['invest', 'fxIns'],
    note: '八家中報名門檻最高。道德證照在口試時須還有 2 年以上效期。試用期內的證照要在期滿 3 週前取得。',
    english: [{ need: 'must', level: '全民英檢初級', equals: '多益 225' }], source: 'land',
  },
  { bank: '合作金庫', role: 'general', title: '一般金融人員', probation: ['trust', 'ethics'], english: [{ need: 'bonus', level: '多益 550' }], source: 'tcb' },
  {
    bank: '第一銀行', role: 'general', title: '一般行員 A',
    probation: ['life', 'trust', 'sitca', 'ethics'],
    note: '試用期條款只寫信託業務專業測驗與投信投顧業務員，沒有列出乙科或高業可以替代。',
    english: [{ need: 'bonus', level: '多益 800' }], source: 'first',
  },
  {
    bank: '第一銀行', role: 'general', title: '一般行員 B',
    probation: ['life', 'trust', 'sitca', 'ethics'],
    note: '試用期條款只寫信託業務專業測驗與投信投顧業務員，沒有列出乙科或高業可以替代。',
    english: [{ need: 'must', level: '多益 700' }], source: 'first',
  },
  {
    bank: '第一銀行', role: 'general', title: '一般行員 C', experience: '銀行經驗 2 年以上',
    apply: ['trust', 'control'], probation: ['life', 'sitca', 'deriv', 'ethics'],
    english: [{ need: 'bonus', level: '多益 800' }], source: 'first',
  },
  {
    bank: '華南銀行', role: 'general', title: '一般行員（金融業務組）',
    applyPick: { count: 1, from: ['life', 'property', 'trust'] },
    onboard: ['life', 'property', 'trust'],
    probation: ['control', 'ethics'],
    bonus: ['sitca', 'invest'],
    note: '口試前有 1 張就能報考，到職前 3 張都要齊。人身保險可用外幣保單證照代替。',
    english: [{ need: 'bonus', level: '多益 785' }], source: 'hncb',
  },
  {
    bank: '彰化銀行', role: 'general', title: '一般行員（一）',
    probationPick: { count: 2, from: ['life', 'invest', 'trust', 'sitca', 'ethics'] },
    note: '道德證照在試用期滿時仍須有效。', english: [{ need: 'bonus', level: '多益 550' }], source: 'chb',
  },
  {
    bank: '彰化銀行', role: 'general', title: '一般行員（二）',
    probationPick: { count: 2, from: ['life', 'invest', 'trust', 'sitca', 'ethics'] },
    note: '道德證照在試用期滿時仍須有效。', english: [{ need: 'must', level: '多益 650' }], source: 'chb',
  },
  { bank: '兆豐銀行', role: 'general', title: '辦事員（六職等）', probation: ['life', 'trust', 'ethics'], note: '證照要在試用期滿 3 週前取得並登錄。', english: [{ need: 'none', when: '筆試報考', level: '不要求' }, { need: 'must', when: '金融基測報考', level: '任一英檢，不限分數' }], source: 'mega' },
  {
    bank: '兆豐銀行', role: 'general', title: '辦事員（七職等）',
    probation: ['life', 'trust', 'ethics', 'basicFx'],
    note: '證照要在試用期滿 3 週前取得並登錄。',
    english: [
      { need: 'must', when: '沒有 2 年經驗', level: '多益 650' },
      { need: 'must', when: '有銀行 2 年經驗', level: '任一英檢，不限分數' },
    ], source: 'mega',
  },
  {
    bank: '兆豐銀行', role: 'general', title: '高級辦事員（八職等）',
    probation: ['life', 'trust', 'ethics', 'basicFx'],
    note: '證照要在試用期滿 3 週前取得並登錄。',
    english: [
      { need: 'must', when: '沒有 2 年經驗', level: '多益 700' },
      { need: 'must', when: '有金融業或會計師事務所 2 年經驗', level: '多益 550' },
    ], source: 'mega',
  },
  {
    bank: '台灣企銀', role: 'general', title: '一般行員',
    probationPick: { count: 2, from: ['trust', 'life', 'basicFx'] },
    note: '起敘為 5 等 10 級，進用時有初階外匯為 5 等 12 級。',
    english: [{ need: 'pay', when: '6 等 7 級起敘', level: '全民英檢中級', equals: '多益 550' }], source: 'tbb',
  },

  // --- 經驗行員 ---
  {
    bank: '華南銀行', role: 'experienced', title: '經驗行員 A 組', experience: '外匯、授信、理財合計 3 年以上，至少含 2 項',
    apply: ['control', 'life', 'property', 'trust'], onboard: ['basicFx'], bonus: ['sitca', 'invest'],
    note: '人身保險可用外幣保單證照代替。',
    english: [{ need: 'bonus', level: '多益 785' }], source: 'hncb',
  },
  {
    bank: '華南銀行', role: 'experienced', title: '經驗行員 B 組', experience: '營業單位經驗 2 年以上',
    apply: ['control', 'life', 'property', 'trust'], bonus: ['sitca', 'invest'],
    note: '人身保險可用外幣保單證照代替。',
    english: [{ need: 'bonus', level: '多益 785' }], source: 'hncb',
  },
  {
    bank: '彰化銀行', role: 'experienced', title: '銀行業務經驗行員', experience: '銀行經驗 2 年以上',
    apply: ['life', 'invest', 'trust', 'sitca', 'ethics'], bonus: ['basicFx'],
    english: [{ need: 'bonus', level: '多益 550' }], source: 'chbExp',
  },
  {
    bank: '台灣企銀', role: 'experienced', title: '經驗行員（存匯組）', experience: '存匯經驗 2 年以上',
    probationPick: { count: 2, from: ['trust', 'life', 'basicFx'] },
    source: 'tbb',
  },

  // --- 徵授信人員 ---
  {
    bank: '合作金庫', role: 'credit', title: '徵授信人員', experience: '徵信或授信 3 年以上',
    apply: ['basicCredit'], probation: ['trust', 'ethics'],
    source: 'tcb',
  },
  {
    bank: '第一銀行', role: 'credit', title: '徵授信經驗行員', experience: '企金徵授信 3 年以上',
    apply: ['trust', 'control'], probation: ['life', 'sitca', 'deriv', 'ethics'], bonus: ['basicCredit'],
    english: [{ need: 'bonus', level: '多益 800' }], source: 'first',
  },
  {
    bank: '彰化銀行', role: 'credit', title: '徵授信人員', experience: '徵授信 3 年以上，且目前仍在銀行任職',
    apply: ['life', 'invest', 'trust', 'sitca', 'control', 'ethics'], bonus: ['basicCredit'],
    english: [{ need: 'bonus', level: '多益 550' }], source: 'chbExp',
  },
  {
    bank: '台灣企銀', role: 'credit', title: '經驗行員（徵授信組）', experience: '企金徵授信 3 年以上',
    probationPick: { count: 2, from: ['trust', 'life', 'basicFx'] },
    source: 'tbb',
  },

  // --- 理財人員 ---
  {
    bank: '臺灣銀行', role: 'wealth', title: '儲備理財專員',
    apply: ['ethics', 'trust', 'life', 'invest'], probation: ['deriv', 'fxIns', 'sitca'], bonus: ['basicFx'],
    note: '不要求理財經驗。試用期的投信投顧這一格為高業、投信投顧（含乙科）或分析人員擇一。',
    english: [{ need: 'bonus', level: '全民英檢中級', equals: '多益 550' }], source: 'bot',
  },
  {
    bank: '合作金庫', role: 'wealth', title: '理財人員', experience: '理專經驗 2 年以上',
    apply: ['life', 'property', 'invest', 'fxIns', 'trust', 'sitca', 'ethics'], probation: ['deriv'],
    source: 'tcb',
  },
  {
    bank: '合作金庫', role: 'wealth', title: '助理理財人員', experience: '基金或保險銷售經驗 1 年以上',
    apply: ['life', 'invest', 'fxIns', 'trust', 'sitca', 'ethics'], probation: ['property', 'deriv'],
    source: 'tcb',
  },
  {
    bank: '第一銀行', role: 'wealth', title: '專案理財人員', experience: '理專經驗 2 年以上',
    apply: ['ethics', 'life', 'invest', 'trust', 'sitca', 'deriv'], probation: ['property', 'fxIns'],
    note: '到職辦理登錄時，投信投顧這一格只寫投信投顧業務員，沒有列出乙科或高業可以替代。', source: 'first',
  },
  {
    bank: '第一銀行', role: 'wealth', title: '專案助理理財人員',
    probation: ['life', 'invest', 'trust', 'sitca', 'ethics', 'fxIns'], bonus: ['deriv'],
    note: '不要求經驗與證照即可報考，但外幣保單以外的 5 張要在到職 4 個月內考齊。',
    source: 'first',
  },
  {
    bank: '華南銀行', role: 'wealth', title: '資深理財輔導人員（FC）', experience: '理財銷售或輔導 3 年以上',
    apply: ['trust', 'sitca', 'life', 'invest', 'fxIns', 'deriv', 'ethics'],
    source: 'hncb',
  },
  {
    bank: '彰化銀行', role: 'wealth', title: '財富管理顧問', experience: '理專等相關經驗 2 年以上',
    apply: ['life', 'invest', 'fxIns', 'trust', 'sitca', 'ethics'], probation: ['deriv'],
    english: [{ need: 'bonus', level: '多益 550' }], source: 'chbExp',
  },
  {
    bank: '兆豐銀行', role: 'wealth', title: '理財專員', experience: '理專 2 年、銀行 3 年，或證券、保險或投信投顧 5 年以上',
    apply: ['trust', 'life', 'fxIns', 'sitca', 'ethics'], probation: ['invest', 'deriv'],
    english: [{ need: 'bonus', level: '任一英檢' }], source: 'megaRm',
  },
  {
    bank: '台灣企銀', role: 'wealth', title: '儲備理財人員', experience: '工作經驗 2 年以下',
    apply: ['life', 'invest', 'fxIns', 'trust', 'sitca', 'ethics'], probation: ['deriv'],
    english: [{ need: 'bonus', level: '任一英檢' }], source: 'tbb',
  },
  {
    bank: '台灣企銀', role: 'wealth', title: '財富管理輔導專員', experience: '理財主管輔導銷售 3 年，或理財顧問（FC）2 年以上',
    apply: ['life', 'invest', 'fxIns', 'trust', 'sitca', 'deriv', 'ethics'],
    note: '道德證照口試當日可接受逾期，但報到時須仍有效。',
    english: [{ need: 'bonus', level: '任一英檢' }], source: 'tbb',
  },
];
