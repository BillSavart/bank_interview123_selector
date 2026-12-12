import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ClipboardCopy,
  Download,
  FileJson,
  Landmark,
  ListFilter,
  MessageCircleQuestion,
  MessagesSquare,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  CATALOG_PATH,
  makePack,
  modes,
  musePrompt,
  parseCatalog,
  selectedQuestions,
  type InterviewCatalog,
  type InterviewPack,
  type Mode,
  type PracticeQuestion,
} from '../lib/interviewPack';
import './MusePage.css';

export function MusePage() {
  const [catalog, setCatalog] = useState<InterviewCatalog>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { state, key } = useLocation();
  const [params] = useSearchParams();

  useEffect(() => {
    const controller = new AbortController();
    fetch(CATALOG_PATH, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('讀取題組失敗');
        return parseCatalog(await response.json());
      })
      .then((next) => {
        if (!controller.signal.aborted) setCatalog(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="container muse-page">
      <header className="muse-intro">
        <h1>用 Muse 模擬面試</h1>
        <p>選好題組，將指令貼到自己的 Muse，就能請它建立專屬的面試練習空間。</p>
      </header>
      {failed ? (
        <div role="alert" className="muse-box p-4">
          無法載入題組，請檢查網路連線。
          <button
            className="btn btn-outline-dark ms-2"
            onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          >
            重試
          </button>
        </div>
      ) : catalog ? (
        <Builder
          key={key}
          catalog={catalog}
          requested={params.get('report')}
          selected={selectedQuestions(state?.questionIds)}
        />
      ) : (
        <p role="status">正在載入面試題組…</p>
      )}
    </div>
  );
}

function Builder({
  catalog,
  requested,
  selected,
}: {
  catalog: InterviewCatalog;
  requested: string | null;
  selected: PracticeQuestion[];
}) {
  const reports = catalog.sessions;
  const initial = reports.find((r) => r.reportId === requested);
  const [sourceId, setSourceId] = useState(
    selected.length ? 'selector' : (initial?.reportId ?? (requested ? 'core' : reports[0].reportId)),
  );
  const [mode, setMode] = useState<Mode>('exam');
  const [count, setCount] = useState(selected.length || 5);
  const [round, setRound] = useState(0);
  const report = reports.find((r) => r.reportId === sourceId);
  const custom = sourceId === 'selector';
  const source = report ?? (custom ? 'selector' : 'core');
  const banks = [...new Set(reports.map((r) => r.bank))];
  const dates = reports.filter((r) => r.bank === report?.bank);
  const sizes = [...new Set([3, 5, 8].map((n) => (custom ? Math.min(n, selected.length) : n)))];
  const pack = makePack(catalog, source, selected, mode, count, round);
  const prompt = musePrompt(pack, window.location.origin);
  const coreCount = pack.questions.filter((q) => q.source === 'core').length;
  const onlyReorder = count === (custom ? selected.length : (report?.questions.length ?? catalog.core.length));
  const changeSource = (id: string) => {
    if (id === 'selector') setCount(selected.length);
    else if (custom) setCount(5);
    setSourceId(id);
    setRound(0);
  };

  return (
    <div className="muse-grid">
      <section className="muse-box muse-settings" aria-label="練習設定">
        <h2>
          <SlidersHorizontal size={19} />
          練習設定
        </h2>
        {requested && !initial && sourceId === 'core' && <p role="status">這一場還沒有題組，先用通用題庫練習。</p>}
        <div className="muse-targets">
          <div>
            <label htmlFor="muse-source">銀行或題庫</label>
            <select
              id="muse-source"
              className="form-select"
              value={report?.bank ?? sourceId}
              onChange={(e) =>
                changeSource(reports.find((r) => r.bank === e.target.value)?.reportId ?? e.target.value)
              }
            >
              {selected.length > 0 && <option value="selector">我的篩選結果（{selected.length} 題）</option>}
              {banks.map((bank) => (
                <option key={bank}>{bank}</option>
              ))}
              <option value="core">不限銀行・通用題庫</option>
            </select>
          </div>
          {report && (
            <div>
              <label htmlFor="muse-date">參考場次</label>
              <select
                id="muse-date"
                className="form-select"
                value={sourceId}
                onChange={(e) => changeSource(e.target.value)}
              >
                {dates.map((r) => (
                  <option key={r.reportId} value={r.reportId}>
                    {r.date.replaceAll('-', '/')}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <fieldset>
          <legend>每回題數</legend>
          <div className="muse-sizes">
            {sizes.map((n) => (
              <button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)}>
                {n} 題
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>面試模式</legend>
          <div className="muse-modes">
            {(Object.keys(modes) as Mode[]).map((value) => (
              <label key={value}>
                <input type="radio" name="muse-mode" checked={mode === value} onChange={() => setMode(value)} />
                <span>
                  {modes[value].label}
                  <small>{modes[value].hint}</small>
                </span>
              </label>
            ))}
          </div>
          <small className="muse-mode-hint">{modes[mode].hint}</small>
        </fieldset>
        <Link className="muse-filter" to="/selector">
          <ListFilter size={17} />從 123 題篩選器選題
          <ArrowUpRight size={16} />
        </Link>
      </section>

      <div className="muse-result">
        <section className="muse-box muse-handoff">
          <header className="muse-cover">
            <div className="muse-seal" aria-hidden="true">
              <Landmark strokeWidth={1.35} />
            </div>
            <div aria-live="polite">
              <div className="muse-eyebrow">
                <Sparkles size={15} />
                {pack.title} · Muse Space
              </div>
              <h2>{pack.theme}</h2>
              <p>
                {pack.mode}
                <span>／</span>
                {pack.questions.length} 題
                {report && (
                  <>
                    <span>／</span>
                    {report.date.replaceAll('-', '/')}
                  </>
                )}
              </p>
            </div>
          </header>
          <Handoff key={[sourceId, mode, count, round].join('/')} pack={pack} prompt={prompt} />
        </section>

        <section className="muse-box muse-preview" aria-label="題目預覽">
          <div className="muse-row">
            <h2>
              <MessagesSquare size={19} />
              題目預覽
            </h2>
            {pack.questions.length > 1 && (
              <button type="button" className="muse-text" onClick={() => setRound(round + 1)}>
                <RefreshCw size={15} />
                {onlyReorder ? '換順序' : '換一組'}
              </button>
            )}
          </div>
          {pack.questions.map((q, index) => (
            <details key={q.id} className="muse-question">
              <summary>
                <span className="muse-num">{String(index + 1).padStart(2, '0')}</span>
                <span>{q.question}</span>
                <ChevronDown size={17} />
              </summary>
              <div className="muse-notes">
                <small>
                  {custom
                    ? `123 題庫 · 第 ${q.id.slice(1)} 題`
                    : q.source === 'session'
                      ? `考生回報改寫 · ${q.room ?? '未標示試場'}`
                      : '通用練習題'}
                </small>
                <h3>追問方向</h3>
                <p>{q.followUp}</p>
                <h3>檢討重點</h3>
                <ul>
                  {q.keyPoints.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            </details>
          ))}
          <div className="muse-source">
            {custom ? (
              pack.source
            ) : (
              <>
                {report && (
                  <>
                    <Link to={`/venues?report=${report.reportId}`}>查看原場次</Link> ·{' '}
                  </>
                )}
                {report && `考生回報改寫 ${pack.questions.length - coreCount} 題。`}
                {coreCount > 0 && `通用題 ${coreCount} 題。`}
                題目及講評僅供練習參考。
                <a href={CATALOG_PATH} target="_blank" rel="noreferrer">
                  <FileJson size={15} />
                  公開題組 JSON
                </a>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Handoff({ pack, prompt }: { pack: InterviewPack; prompt: string }) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'manual'>('ready');
  const details = useRef<HTMLDetailsElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus('copied');
    } catch {
      setStatus('manual');
      if (details.current) details.current.open = true;
      text.current?.focus();
      text.current?.select();
    }
  };

  return (
    <div className="muse-steps">
      <div className="muse-actions">
        <button type="button" onClick={copy}>
          {status === 'copied' ? (
            <>
              <Check size={18} />
              已複製指令
            </>
          ) : (
            <>
              <ClipboardCopy size={18} />
              複製建立指令
            </>
          )}
        </button>
        <a href="https://muse.ai/" target="_blank" rel="noopener noreferrer">
          開啟 Muse
          <ArrowUpRight size={18} />
        </a>
      </div>
      <p role="status">
        {status === 'manual'
          ? '無法自動複製，請手動複製下方完整指令。'
          : status === 'copied'
            ? '已複製。到 Muse 貼上並送出，建立後說「開始面試」。'
            : '複製指令後，開啟 Muse 貼上並送出。建立後說「開始面試」。'}
      </p>
      <div className="muse-safe">
        <ShieldCheck size={16} />
        本站不會自動傳送資料。貼上後由 Muse 處理，請勿填入個資。
      </div>
      <div className="muse-tools">
        <a
          download={`interview-${pack.reportId ?? 'practice'}.json`}
          href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(pack, null, 2))}`}
        >
          <Download size={15} />
          下載這組 JSON
        </a>
        <details ref={details}>
          <summary>
            <MessageCircleQuestion size={16} />
            查看完整指令
            <ChevronDown size={15} />
          </summary>
          <textarea ref={text} readOnly rows={10} aria-label="完整建立指令" value={prompt} />
        </details>
      </div>
    </div>
  );
}
