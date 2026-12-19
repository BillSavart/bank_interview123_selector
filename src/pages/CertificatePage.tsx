import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, ExternalLink, GraduationCap, Info } from 'lucide-react';
import {
  BANKS,
  BANK_SOURCES,
  ROLES,
  SLOTS,
  certificatesReviewed,
  type Requirement,
  type RoleId,
  type SlotId,
} from '../data/certificates';
import {
  ENGLISH_LABEL,
  byLevelOrder,
  levelLabel,
  levelOf,
  missingInTotal,
  missingToApply,
  pickLabel,
  recommendedRoute,
  requirementsFor,
  type Level,
} from '../lib/certificateRoute';

const OWNED_KEY = 'bank-owned-certificates';
const slotById = new Map(SLOTS.map((slot) => [slot.id, slot]));

function loadOwned(): Set<SlotId> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(OWNED_KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id): id is SlotId => slotById.has(id)) : []);
  } catch {
    return new Set();
  }
}

function statusOf(req: Requirement, owned: ReadonlySet<SlotId>) {
  const toApply = missingToApply(req, owned);
  if (toApply > 0) return { tone: 'missing', text: `還缺 ${toApply} 張才能報考` };
  const total = missingInTotal(req, owned);
  return total > 0
    ? { tone: 'open', text: `證照可報考，錄取後再補 ${total} 張` }
    : { tone: 'done', text: '證照已齊' };
}

const pickNote = (req: Requirement) => [
  req.applyPick && `報考前 ${pickLabel(req.applyPick)}`,
  req.probationPick && `試用期內 ${pickLabel(req.probationPick)}`,
].filter(Boolean).join('，');

export function CertificatePage() {
  const [params, setParams] = useSearchParams();
  const role: RoleId = ROLES.find((item) => item.id === params.get('role'))?.id ?? 'general';
  const [owned, setOwned] = useState(loadOwned);

  useEffect(() => {
    try {
      localStorage.setItem(OWNED_KEY, JSON.stringify([...owned]));
    } catch {
      // 無痕模式或容量不足時只影響記憶功能，不影響使用。
    }
  }, [owned]);

  const rows = useMemo(() => requirementsFor(role), [role]);
  const route = useMemo(() => recommendedRoute(role), [role]);
  const openAll = route.steps.findIndex((step) => step.banksOpen === route.bankCount) + 1;
  const roleInfo = ROLES.find((item) => item.id === role) ?? ROLES[0];
  // 有推薦順序的類組，欄位跟著順序排；只列為加分的證照放最後。
  const rank = (id: SlotId) => {
    const index = route.steps.findIndex((step) => step.slot === id);
    return index < 0 ? SLOTS.length : index;
  };
  const columns = SLOTS.filter((slot) => rows.some((row) => levelOf(row, slot.id)))
    .sort((a, b) => (roleInfo.route ? rank(a.id) - rank(b.id) : 0));
  const legend = [...new Map(rows.flatMap((row) => columns.flatMap((slot) => {
    const level = levelOf(row, slot.id);
    return level ? [[levelLabel(row, slot.id) ?? '', level] as const] : [];
  })))].sort((a, b) => byLevelOrder(a[1], b[1]));
  const absent = BANKS.filter((bank) => !rows.some((row) => row.bank === bank));

  const toggleOwned = (slot: SlotId) => setOwned((current) => {
    const next = new Set(current);
    if (!next.delete(slot)) next.add(slot);
    return next;
  });

  return (
    <div className="container py-4 cert-page">
      <div className="interview-kicker">
        <GraduationCap size={18} />
        證照專區
      </div>
      <h1 className="cert-title">考公股銀行，先拿哪幾張證照</h1>
      <p className="cert-intro">
        想考一般金融或理財人員，先拿<strong>信託、金融常識與職業道德、人身保險</strong>，這三張在兩類的推薦順序都是前三。選好類組後，下面會依八大行庫最近一次的簡章，列出報考前、試用期內要哪些證照和英文檢定。
      </p>

      <div className="cert-roles" role="group" aria-label="選擇報考類組">
        {ROLES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === role ? 'is-active' : ''}
            aria-pressed={item.id === role}
            onClick={() => setParams(item.id === 'general' ? {} : { role: item.id }, { replace: true, preventScrollReset: true })}
          >
            {item.name}
          </button>
        ))}
      </div>

      {roleInfo.route && (
      <section className="cert-section" aria-labelledby="cert-route-title">
        <h2 id="cert-route-title">{roleInfo.name}的推薦考照順序</h2>
        <p className="cert-lead">
          依 {route.bankCount} 家簡章的要求排序，考到第 {openAll} 張就 {route.bankCount} 家都能報考。勾選已取得的證照，下方會算出你還缺幾張。
        </p>
        <ol className="cert-route" style={{ '--cert-cols': route.steps.length % 5 === 0 ? 5 : 4 } as CSSProperties}>
          {route.steps.map((step) => {
            const slot = slotById.get(step.slot);
            if (!slot) return null;
            const has = owned.has(step.slot);
            return (
              <li key={step.slot} className={has ? 'is-owned' : ''}>
                <label>
                  <span className="cert-route-name">{slot.name}</span>
                  <span className="cert-route-own">
                    <input type="checkbox" checked={has} onChange={() => toggleOwned(step.slot)} />
                    已取得
                  </span>
                </label>
              </li>
            );
          })}
        </ol>
      </section>
      )}

      <section className="cert-section" aria-labelledby="cert-banks-title">
        <h2 id="cert-banks-title">各行庫{roleInfo.name}要哪些證照</h2>
        {!roleInfo.route && (
          <fieldset className="cert-owned">
            <legend>勾選已取得的證照，表格會算出你還缺幾張</legend>
            {columns.map((slot) => (
              <label key={slot.id} className="cert-own">
                <input type="checkbox" checked={owned.has(slot.id)} onChange={() => toggleOwned(slot.id)} />
                {slot.name}
              </label>
            ))}
          </fieldset>
        )}
        <ul className="cert-levels" aria-label="標記說明">
          {legend.map(([label, level]) => <li key={label}><span className={`cert-tag is-${level}`}>{label}</span></li>)}
        </ul>
        <table className="cert-table">
          <thead>
            <tr>
              <th scope="col">行庫與職缺</th>
              <th scope="col">英文</th>
              {columns.map((slot) => <th key={slot.id} scope="col">{slot.short}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const status = statusOf(row, owned);
              const source = BANK_SOURCES[row.source];
              const picks = pickNote(row);
              return (
                <tr key={`${row.bank}-${row.title}`}>
                  <th scope="row">
                    <span className="cert-bank">{row.bank}</span>
                    <span className="cert-job">{row.title}</span>
                    {row.experience && <span className="cert-exp">{row.experience}</span>}
                    <span className={`cert-status is-${status.tone}`}>{status.text}</span>
                    {(picks || row.note) && <span className="cert-note">{[picks && `${picks}。`, row.note].filter(Boolean).join('')}</span>}
                    <a href={source.url} target="_blank" rel="noreferrer">
                      簡章（報名 {source.period}）
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </th>
                  <td className="cert-english" data-label="英文">
                    {(row.english ?? [{ need: 'none' as const, level: '不要求', when: undefined, equals: undefined }]).map((rule, i, all) => (
                      <div key={rule.when ?? rule.level}>
                        {rule.need !== 'none' && rule.need !== all[i - 1]?.need && (
                          <span className={`cert-tag is-${rule.need === 'must' ? 'apply' : 'bonus'}`}>{ENGLISH_LABEL[rule.need]}</span>
                        )}
                        {rule.when && <span className="cert-english-when">{rule.when}</span>}
                        <span className={`cert-english-level is-${rule.need}`}>{rule.level}</span>
                        {rule.equals && <span className="cert-english-when">相當{rule.equals}</span>}
                      </div>
                    ))}
                  </td>
                  {columns.map((slot) => {
                    const level = levelOf(row, slot.id);
                    return (
                      <td key={slot.id} data-label={slot.short} className={level ? '' : 'is-empty'}>
                        {level && (
                          <span className={`cert-tag is-${level}${owned.has(slot.id) ? ' is-owned' : ''}`}>
                            {owned.has(slot.id) && <Check size={12} aria-label="已取得" />}
                            {levelLabel(row, slot.id)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {absent.length > 0 && (
          <p className="cert-method">{absent.join('、')}在收錄的簡章裡沒有獨立招考這一類，所以不列入統計。</p>
        )}
      </section>

      <div className="venue-disclaimer">
        <Info size={16} />
        <p>
          內容依各行庫官方簡章與測驗單位公告整理，核對日期 {certificatesReviewed}。每次招考的證照要求都可能調整，報名前請以當次簡章為準。
        </p>
      </div>
    </div>
  );
}
