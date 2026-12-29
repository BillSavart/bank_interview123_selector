// Post-build prerender: emit per-route dist/<route>/index.html (with SEO meta,
// JSON-LD, and crawlable semantic HTML inside #root) and dist/<route>/index.md
// (clean Markdown mirrors for Accept: text/markdown content negotiation).
// React replaces #root when JavaScript loads, while search crawlers, AI agents,
// and users without JavaScript receive complete structured content.
//
// Only the map and calendar pages carry a share image (public/og/*.jpg);
// the rest get title + description text only, no thumbnail.
import { appendFile, copyFile, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { isPublicPathEnabled, publicFeatures } from '../src/data/publicFeatures.ts';
import { BANK_SOURCES, ROLES, SLOTS, certificatesReviewed } from '../src/data/certificates.ts';
import { ENGLISH_LABEL, levelLabel, pickLabel, recommendedRoute, requirementsFor } from '../src/lib/certificateRoute.ts';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const BASE = 'https://bank-interview-advisor.com';
const SITE = '公股銀行新手村';
const RESOURCE_GUIDES = JSON.parse(await readFile(join(ROOT, 'src/data/resource-guides.json'), 'utf8'));
const INTERVIEWS_PATH = '/data/interviews.v1.json';
const SCORES_PATH = '/data/scores.v1.json';
const VENUES_PATH = '/data/venues.v1.json';
const interviewData = JSON.parse(await readFile(join(DIST, INTERVIEWS_PATH), 'utf8'));
const scoresData = JSON.parse(await readFile(join(DIST, SCORES_PATH), 'utf8'));
const venuesData = JSON.parse(await readFile(join(DIST, VENUES_PATH), 'utf8'));

const HOME = {
  path: '/',
  title: '公股銀行招考一站式準備',
  desc: '公股銀行招考一站式準備，提供面試題目篩選、招考行事曆、筆試門檻地圖與試場資訊。',
};

// Home is already correct in dist/index.html (the source index.html defaults),
// so its head meta is not rewritten here. `image` (optional) → public/og/<file>.
const ROUTES = [
  { path: '/methodology',     title: '資料來源與編輯方法', desc: '說明本站如何整理招考公告、歷年門檻、使用者回報、題目排序與 AI 參考內容，以及更新與更正原則。' },
  { path: '/selector',       title: '面試題目篩選器', desc: '依考生背景排序 123 題公股銀行常見口試題，附答題方向與示範回答。' },
  { path: '/calendar',       title: '招考行事曆',     desc: '八大公股銀行報名、筆試、面試與放榜日期，一頁掌握。',     image: { file: 'calendar.jpg',   w: 1200, h: 938 } },
  { path: '/scores-map',     title: '筆試門檻',       desc: '以台灣地圖呈現八大公股行庫歷年各考區的筆試錄取分數。', image: { file: 'scores-map.jpg', w: 1200, h: 1200 } },
  { path: '/certificates',   title: '證照專區',     desc: '整理八大公股行庫一般金融、經驗行員、徵授信與理財人員的證照要求，附英文檢定門檻與推薦考照順序。' },
  { path: '/venues',         title: '試場資訊',       desc: '各家公股銀行招考各試場的面試情報彙整，題目方向與考驗重點一頁掌握。' },
  { path: '/experience',     title: '經驗分享',       desc: '公股銀行考試篇與工作篇的第一手經驗分享。' },
  { path: '/salary',         title: '年薪計算機',     desc: '設定 1～30 年年資，試算公股銀行的總薪資、當年年薪與平均月領，含每年調薪 2% 與升等機制說明。' },
  { path: '/number-trainer', title: '大寫數字訓練器', desc: '練習壹貳參…金融大寫數字，銀行櫃檯與支票必備技能。' },
  { path: '/check-game',     title: '支票審查員',     desc: '模擬支票審查小遊戲，練習辨識票據填寫錯誤。' },
  { path: '/about',          title: '關於我們',       desc: '公股銀行新手村是非官方的公股銀行招考準備工具，集中題目、行事曆、門檻與試場資訊；附各功能使用說明。' },
  { path: '/privacy',        title: '隱私權政策',     desc: '公股銀行新手村的隱私權政策：資料收集、Cookie、第三方服務（Google Analytics／AdSense）與你的選擇。', indexable: false },
  { path: '/terms',          title: '服務條款',       desc: '公股銀行新手村的服務條款：服務說明、使用規範、投稿與留言規則、智慧財產權與責任限制。', indexable: false },
  { path: '/disclaimer',     title: '免責聲明',       desc: '公股銀行新手村為非官方學習工具，內容僅供參考；招考資訊以各單位正式公告為準，不保證錄取。', indexable: false },
].filter(({ path }) => isPublicPathEnabled(path));

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const NAV_LINKS = [
  ['/', '首頁'],
  ['/selector', '面試題目'],
  ['/calendar', '招考行事曆'],
  ['/scores-map', '筆試門檻'],
  ['/certificates', '證照專區'],
  ['/venues', '試場資訊'],
  ['/experience', '經驗分享'],
  ['/salary', '年薪計算機'],
  ['/number-trainer', '大寫數字訓練器'],
  ['/check-game', '支票審查員'],
  ['/methodology', '資料方法'],
].filter(([path]) => isPublicPathEnabled(path));

const formatMrt = (mrt) => {
  const lines = mrt.lines.map((code) => venuesData.mrtLines[code]?.name ?? code).join('／');
  const dist = mrt.meters >= 1000 ? `約 ${(mrt.meters / 1000).toFixed(1)} 公里` : `約 ${mrt.meters} 公尺`;
  return `捷運${mrt.station}站（${lines}，直線${dist}）`;
};

// One plain-data view of the certificates page, shared by the HTML and Markdown mirrors.
const slotName = (id) => SLOTS.find((slot) => slot.id === id).name;
const certificateRoles = ROLES.map((role) => {
  const route = recommendedRoute(role.id);
  return {
    name: role.name,
    order: role.route && route.steps.map((step) => slotName(step.slot)),
    bankCount: route.bankCount,
    banks: requirementsFor(role.id).map((req) => {
      const names = new Map();
      for (const slot of SLOTS) {
        const label = levelLabel(req, slot.id);
        if (label) names.set(label, [...(names.get(label) ?? []), slot.name]);
      }
      const byLevel = ['報考必備', '到職前', '試用期內', ...names.keys()]
        .filter((label, i, all) => names.has(label) && all.indexOf(label) === i)
        .map((label) => `${label}：${names.get(label).join('、')}`);
      const picks = [
        req.applyPick && `報考前 ${pickLabel(req.applyPick)}`,
        req.probationPick && `試用期內 ${pickLabel(req.probationPick)}`,
      ].filter(Boolean);
      return {
        title: `${req.bank} ${req.title}`,
        text: [req.experience, ...byLevel, ...picks, `英文：${(req.english ?? [{ need: 'none', level: '不要求' }]).map((r) => `${r.when ? `${r.when}：` : ''}${[ENGLISH_LABEL[r.need], r.level].filter(Boolean).join(' ')}${r.equals ? `（相當${r.equals}）` : ''}`).join('；')}`, req.note?.replace(/。$/, '')].filter(Boolean).join('；'),
        source: BANK_SOURCES[req.source],
      };
    }),
  };
});

function buildJsonLd(route) {
  const url = `${BASE}${route.path}`;
  if (route.path === '/') {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE,
      url: `${BASE}/`,
      inLanguage: 'zh-Hant',
      description: route.desc,
    };
  }
  const creator = { '@type': 'Organization', name: SITE, url: `${BASE}/` };
  const license = `${BASE}/terms`;
  if (route.path === '/calendar') {
    return {
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: '台灣公股銀行招考行事曆',
      description: '八大公股銀行報名、筆試、試題解答、面試與放榜日期整理（Asia/Taipei 時區，非官方整理）。資料依各銀行官方簡章與公告持續更新，供考生追蹤重要時程使用。',
      url,
      license,
      inLanguage: 'zh-Hant',
      isAccessibleForFree: true,
      creator,
      distribution: [
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${BASE}/api/calendar` },
      ],
    };
  }
  if (route.path === '/scores-map') {
    return {
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: '八大公股銀行歷年筆試門檻分數',
      description: '臺灣銀行、土地銀行、合作金庫、第一銀行、華南銀行、彰化銀行、兆豐銀行、台灣企銀歷年各考區筆試門檻整理。',
      url,
      license,
      inLanguage: 'zh-Hant',
      isAccessibleForFree: true,
      dateModified: scoresData.meta.generated,
      creator,
      distribution: [
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${BASE}${SCORES_PATH}` },
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${BASE}/banks-data.json` },
      ],
    };
  }
  if (route.path === '/selector') {
    return {
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: '公股銀行口試 123 題庫與延伸練習題組',
      description: interviewData.description,
      url,
      license,
      inLanguage: 'zh-Hant',
      isAccessibleForFree: true,
      dateModified: interviewData.updatedAt,
      creator,
      distribution: [
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${BASE}${INTERVIEWS_PATH}` },
      ],
    };
  }
  if (route.path === '/venues') {
    return {
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: '公股銀行招考試場位置、缺考統計與面試回報',
      description: venuesData.description,
      url,
      license,
      inLanguage: 'zh-Hant',
      isAccessibleForFree: true,
      creator,
      distribution: [
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${BASE}${VENUES_PATH}` },
        { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${BASE}${INTERVIEWS_PATH}` },
      ],
    };
  }
  return null;
}

function appendJsonLd(html, schema) {
  if (!schema) return html;
  // Escape `<` to avoid prematurely closing </script>.
  const json = JSON.stringify(schema).replace(/</g, '\\u003c');
  return html.replace('</head>', `    <script type="application/ld+json">${json}</script>\n  </head>`);
}

function renderResourceGuide(path) {
  const guide = RESOURCE_GUIDES[path];
  if (!guide) return '';

  const sections = guide.sections
    .map((section) => {
      const paragraphs = section.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('\n');
      const bullets = section.bullets?.length
        ? `<ul>${section.bullets.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`
        : '';
      return `<section class="resource-guide-section"><h2>${esc(section.heading)}</h2>${paragraphs}${bullets}</section>`;
    })
    .join('\n');
  const links = guide.related
    .map((item) => `<a href="${esc(item.to)}">${esc(item.label)}</a>`)
    .join('　');

  return `<article class="container py-4 resource-guide-page">
<header class="resource-guide-hero">
<p class="interview-kicker">${esc(guide.eyebrow)}</p>
<h1 class="display-title mb-3">${esc(guide.title)}</h1>
<p class="page-intro">${esc(guide.intro)}</p>
<p class="resource-guide-reviewed">人工檢視日期：${esc(guide.reviewed)}</p>
</header>
<div class="resource-guide-content">${sections}</div>
<aside class="resource-guide-next"><h2>接著使用站內工具</h2><nav aria-label="相關工具">${links}</nav></aside>
</article>`;
}

// The public HTML and the React tools use the same unfiltered source data.
function renderPageData(path) {
  if (path === '/') {
    return `<h2>公開資料端點</h2>
<ul>
<li><a href="/api/calendar" type="application/json">招考行事曆（JSON API）</a></li>
<li><a href="${SCORES_PATH}" type="application/json">八大行庫歷年筆試門檻（純分數 JSON）</a></li>
<li><a href="${INTERVIEWS_PATH}" type="application/json">完整口試題庫與面試回報（JSON）</a></li>
<li><a href="${VENUES_PATH}" type="application/json">常用考場交通與試場缺考備註（JSON）</a></li>
<li><a href="/llms.txt">LLM 資料索引（llms.txt）</a></li>
<li><a href="/openapi.json" type="application/json">OpenAPI 3.1 規格</a></li>
</ul>`;
  }
  if (path === '/calendar') {
    return `<p><a href="/api/calendar" type="application/json">招考行事曆 API（GET /api/calendar）</a></p>
<p>固定使用 Asia/Taipei 時區，完整日期與多類組明細請讀取 <code>events[].scheduleDetails</code>。報名與考試日期請以主辦單位最新公告為準。</p>`;
  }
  if (path === '/scores-map') {
    const banks = scoresData.banks
      .map((b) => `<li>${esc(b.name)}：共 ${b.rounds.length} 梯次（最新：${esc(b.rounds.at(-1) ?? '')}），${b.regions.length} 個考區／類組</li>`)
      .join('\n');
    return `<p><a href="${SCORES_PATH}" type="application/json">八大行庫歷年筆試門檻（純分數 JSON，不含地圖幾何）</a>　<a href="/banks-data.json" type="application/json">含台灣地圖 SVG 幾何版（banks-data.json）</a></p>
<p>產檔日期（UTC）：${esc(scoresData.meta.generated)}。無可用分數維持 <code>null</code>，請勿當作 0 或自行補值。</p>
<h2>收錄銀行</h2><ul>${banks}</ul>`;
  }
  if (path === '/selector') {
    const link = `<p><a href="${INTERVIEWS_PATH}" type="application/json">完整口試題庫與面試回報（JSON）</a></p>`;
    const items = interviewData.questions.map(({ id, question, category }) =>
      `<li id="q-${id}" value="${id}">${esc(question)} <small>（${esc(category)}）</small></li>`,
    );
    return `${link}<h2>公股銀行招考討論區 Jack／聯合哥口試題庫</h2><ol>${items.join('\n')}</ol>`;
  }
  if (path === '/certificates') {
    const roles = certificateRoles.map((role) => `<section><h2>${esc(role.name)}</h2>
${role.order ? `<p>推薦順序（統計 ${role.bankCount} 家）：${esc(role.order.join(' → '))}</p>\n` : ''}<ul>${role.banks.map((b) => `<li><strong>${esc(b.title)}</strong>：${esc(b.text)}。<a href="${esc(b.source.url)}">${esc(b.source.label)}簡章</a></li>`).join('\n')}</ul></section>`).join('\n');
    return `<p>核對日期：${certificatesReviewed}。報名前請以當次簡章為準。</p>
${roles}`;
  }
  if (path === '/venues') {
    const links = `<p><a href="${VENUES_PATH}" type="application/json">考場座標、捷運距離與缺考／試場備註（JSON）</a>　<a href="${INTERVIEWS_PATH}" type="application/json">完整口試題庫與面試回報（JSON）</a></p>`;
    const venueItems = venuesData.examVenues
      .map((v) => `<li><strong>${esc(v.name)}</strong>（${esc(v.area)}）— ${esc(v.address)}；${esc(formatMrt(v.mrt))}</li>`)
      .join('\n');
    const absenceReports = venuesData.reports
      .filter((r) => r.stage === 'written' || r.reportedAbsentTotal !== null)
      .map((r) => {
        const rooms = r.rooms
          .filter((s) => typeof s.absent === 'number')
          .map((s) => `${esc(s.room)}${s.grade ? `（${esc(s.grade)}）` : ''}：缺考 ${s.absent} 人`)
          .join('；');
        return `<li>${esc(r.bank)}（${esc(r.date)}，${r.stage === 'written' ? '筆試' : '面試'}）已回報缺考合計 ${r.reportedAbsentTotal ?? 0} 人 — ${rooms}</li>`;
      })
      .join('\n');
    const list = (items) => `<ul>${items.map((text) => `<li>${esc(text)}</li>`).join('')}</ul>`;
    const interviewSections = interviewData.reports.map((r) => {
      const rooms = r.rooms.map(({ room, grade, items }) =>
        `<h3>${esc(room)}${grade ? ` · ${esc(grade)}` : ''}</h3>${list(items)}`,
      ).join('');
      const extras = r.extras.length ? `<h3>未標示試場的回報</h3>${list(r.extras)}` : '';
      return `<section id="${esc(r.reportId)}"><h2>${esc(r.bank)} · ${esc(r.date)}</h2>${rooms}${extras}</section>`;
    }).join('\n');
    return `${links}
<h2>雙北常用考場與最近捷運站</h2>
<p>座標與地址供行前規劃，正式試場以准考證為準。</p>
<ul>${venueItems}</ul>
${absenceReports ? `<h2>考生回報缺考紀錄</h2><ul>${absenceReports}</ul>` : ''}
<h2>各場次面試回報</h2>
<p>以下為考生回報，僅供參考。</p>
${interviewSections}`;
  }
  return '';
}

function renderFallback(route) {
  const nav = NAV_LINKS.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('　');
  const resourceGuide = renderResourceGuide(route.path);
  return `<header class="container py-3"><nav aria-label="主要導覽">${nav}</nav></header>
<main class="site-main">
${resourceGuide || `<article class="container py-4">
<h1 class="display-title mb-3">${esc(route.title)}</h1>
<p class="page-intro">${esc(route.desc)}</p>
${renderPageData(route.path)}
</article>`}
</main>
<footer class="site-footer">
<span>公股銀行新手村為非官方學習工具，正式資訊請以各招考單位公告為準。</span>
<nav aria-label="網站資訊"><a href="/about">關於我們</a>　<a href="/methodology">資料與編輯方法</a>　<a href="/terms">服務條款</a>　<a href="/disclaimer">免責聲明</a>　<a href="/privacy">隱私權政策</a></nav>
</footer>`;
}

function renderMarkdown(route) {
  const canonical = `${BASE}${route.path}`;
  const header = [
    `# ${route.title} | ${SITE}`,
    '',
    `> ${route.desc}`,
    '',
    `- 網址：${canonical}`,
    `- LLM 資料索引：${BASE}/llms.txt`,
    `- Agent Skill：${BASE}/.well-known/agent-skills/bank-interview-advisor/SKILL.md`,
    `- OpenAPI 規格：${BASE}/openapi.json`,
    '',
  ];

  const guide = RESOURCE_GUIDES[route.path];
  if (guide) {
    const body = [
      `# ${guide.title}`,
      '',
      `> ${guide.intro}`,
      '',
      `- 網址：${canonical}`,
      `- 人工檢視日期：${guide.reviewed}`,
      '',
    ];
    for (const section of guide.sections) {
      body.push(`## ${section.heading}`, '');
      for (const p of section.paragraphs) body.push(p, '');
      if (section.bullets?.length) {
        for (const item of section.bullets) body.push(`- ${item}`);
        body.push('');
      }
    }
    return body.join('\n');
  }

  if (route.path === '/') {
    header.push(
      '## 公開資料端點（免登入 GET）',
      '',
      `- 招考行事曆 JSON：${BASE}/api/calendar`,
      `- 八大行庫歷年筆試門檻（純分數 JSON）：${BASE}${SCORES_PATH}`,
      `- 完整 123 題口試題庫與面試回報 JSON：${BASE}${INTERVIEWS_PATH}`,
      `- 雙北常用考場交通與試場缺考／備註 JSON：${BASE}${VENUES_PATH}`,
      `- API Catalog（RFC 9727）：${BASE}/.well-known/api-catalog`,
      '',
      '## 主要頁面',
      '',
      ...NAV_LINKS.map(([href, label]) => `- [${label}](${BASE}${href})`),
      '',
    );
    return header.join('\n');
  }

  if (route.path === '/calendar') {
    header.push(
      '## 結構化資料',
      '',
      `- JSON API：${BASE}/api/calendar`,
      '- 時區固定為 `Asia/Taipei`（UTC+08:00），收錄與上個月至未來第三個月有交集的招考。',
      '- 完整日期與類組明細請讀取 `events[].scheduleDetails`；無明確鐘點的日期請勿推定為午夜。',
      '- 正式日期與資格請一律核對各筆 `link` 指向的主辦單位公告。',
      '',
    );
    return header.join('\n');
  }

  if (route.path === '/scores-map') {
    header.push(
      '## 結構化資料',
      '',
      `- 純分數 JSON（建議機器查詢）：${BASE}${SCORES_PATH}`,
      `- 含地圖 SVG 幾何 JSON：${BASE}/banks-data.json`,
      `- 產檔日期（UTC）：${scoresData.meta.generated}`,
      '- 不同銀行的 `rounds[]` 索引不共用；`vals[i] === null` 表示無可用分數，請勿當作 0 或補值。',
      '',
      '## 收錄銀行與梯次概覽',
      '',
      ...scoresData.banks.map(
        (b) => `- **${b.name}**：${b.rounds.length} 梯次（${b.rounds[0]} ～ ${b.rounds.at(-1)}），${b.regions.length} 個考區／類組`,
      ),
      '',
    );
    return header.join('\n');
  }

  if (route.path === '/selector') {
    header.push(
      '## 結構化資料',
      '',
      `- 完整題庫、面試回報與延伸題組 JSON：${BASE}${INTERVIEWS_PATH}`,
      `- 題庫更新日期：${interviewData.updatedAt}`,
      '',
      '## 公股銀行招考討論區 Jack／聯合哥口試題庫（123 題）',
      '',
      ...interviewData.questions.map((q) => `${q.id}. ${q.question}（${q.category}｜${q.difficulty}）`),
      '',
    );
    return header.join('\n');
  }

  if (route.path === '/certificates') {
    header.push(`核對日期：${certificatesReviewed}。報名前請以當次簡章為準。`, '');
    for (const role of certificateRoles) {
      header.push(`## ${role.name}`, '');
      if (role.order) header.push(`推薦順序（統計 ${role.bankCount} 家）：${role.order.join(' → ')}`, '');
      for (const b of role.banks) header.push(`- **${b.title}**：${b.text}。[${b.source.label}簡章](${b.source.url})`);
      header.push('');
    }
    return header.join('\n');
  }

  if (route.path === '/venues') {
    header.push(
      '## 結構化資料',
      '',
      `- 考場座標、最近捷運站與試場缺考／備註 JSON：${BASE}${VENUES_PATH}`,
      `- 完整面試回報題目 JSON：${BASE}${INTERVIEWS_PATH}`,
      '',
      '## 雙北常用考場與最近捷運站',
      '',
      ...venuesData.examVenues.map(
        (v) => `- **${v.name}**（${v.area}）：${v.address}｜${formatMrt(v.mrt)}｜座標 ${v.lat}, ${v.lng}`,
      ),
      '',
      '## 各場次面試與試場回報',
      '',
      '> 以下皆為考生回報，只代表個別場次，未必是逐字原題。',
      '',
    );
    for (const r of interviewData.reports) {
      header.push(`### ${r.bank} · ${r.date}（${r.reportId}）`, '');
      for (const room of r.rooms) {
        header.push(`- **${room.room}${room.grade ? ` · ${room.grade}` : ''}**`);
        for (const item of room.items) header.push(`  - ${item}`);
      }
      if (r.extras.length) {
        header.push('- **未標示試場的回報**');
        for (const item of r.extras) header.push(`  - ${item}`);
      }
      header.push('');
    }
    return header.join('\n');
  }

  header.push(
    '## 說明',
    '',
    '公股銀行新手村為非官方、免費的公股銀行招考準備工具。正式報名資格、日期與試場請以各招考單位最新公告為準。',
    '',
  );
  return header.join('\n');
}

function setRootContent(html, content) {
  const re = /<div id="root">[\s\S]*?<\/div>/;
  if (!re.test(html)) throw new Error('prerender: #root not found in index.html');
  return html.replace(re, `<div id="root">${content}</div>`);
}

// Replace the content="" of a <meta name|property="key"> tag.
function setMeta(html, key, value) {
  const re = new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*(")`);
  if (!re.test(html)) throw new Error(`prerender: meta "${key}" not found in index.html`);
  return html.replace(re, `$1${esc(value)}$2`);
}

// Point <link rel="canonical"> at this route's clean URL.
function setCanonical(html, url) {
  const re = /(<link rel="canonical" href=")[^"]*(")/;
  if (!re.test(html)) throw new Error('prerender: <link rel="canonical"> not found in index.html');
  return html.replace(re, `$1${esc(url)}$2`);
}

function setRobots(html, value) {
  const tag = `<meta name="robots" content="${esc(value)}" />`;
  const re = /<meta name="robots" content="[^"]*"\s*\/?>/;
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', `    ${tag}\n  </head>`);
}

const template = await readFile(join(DIST, 'index.html'), 'utf8');

// Only change the generated site. Keep the original game assets in public/.
if (!publicFeatures.games) await rm(join(DIST, 'checkgame'), { recursive: true, force: true });
if (publicFeatures.experience) {
  await appendFile(join(DIST, 'robots.txt'), `Sitemap: ${BASE}/api/sitemap-posts.xml\n`);
}

// Vite's homepage output also starts as an empty SPA shell. Give it the same
// crawlable, visible fallback, WebSite JSON-LD, and Markdown mirror.
const homeHtml = appendJsonLd(setRootContent(template, renderFallback(HOME)), buildJsonLd(HOME));
await writeFile(join(DIST, 'index.html'), homeHtml);
await writeFile(join(DIST, 'index.md'), renderMarkdown(HOME));
console.log(`prerendered homepage fallback + index.md — ${SITE}`);

for (const r of ROUTES) {
  const fullTitle = `${r.title} | ${SITE}`;
  const url = `${BASE}${r.path}`;

  let html = template.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(fullTitle)}</title>`);
  html = setMeta(html, 'description', r.desc);
  html = setCanonical(html, url);
  html = setMeta(html, 'og:url', url);
  html = setMeta(html, 'og:title', fullTitle);
  html = setMeta(html, 'og:description', r.desc);
  html = setMeta(html, 'twitter:title', fullTitle);
  html = setMeta(html, 'twitter:description', r.desc);
  if (r.indexable === false) html = setRobots(html, 'noindex, follow');
  html = appendJsonLd(html, buildJsonLd(r));
  html = setRootContent(html, renderFallback(r));

  // The template ships the brand share card (og/home.jpg) as the default; routes
  // with their own thumbnail just overwrite the image meta, others inherit it.
  if (r.image) {
    const img = `${BASE}/og/${r.image.file}`;
    html = setMeta(html, 'og:image', img);
    html = setMeta(html, 'og:image:width', String(r.image.w));
    html = setMeta(html, 'og:image:height', String(r.image.h));
    html = setMeta(html, 'twitter:image', img);
  }

  const outDir = join(DIST, r.path);
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'index.html'), html);
  await writeFile(join(outDir, 'index.md'), renderMarkdown(r));
  console.log(`prerendered ${r.path}/index.html + index.md — ${fullTitle}${r.image ? ' [+og image]' : ''}`);
}

// sitemap.xml — homepage + every prerendered route. lastmod is the build date;
// our routes are static pages, so a single shared date is fine. robots.txt
// (in public/) points crawlers here.
const today = new Date().toISOString().slice(0, 10);
const urls = ['/', ...ROUTES.filter((r) => r.indexable !== false).map((r) => r.path)];
const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls
    .map((p) => `  <url><loc>${BASE}${p}</loc><lastmod>${today}</lastmod></url>`)
    .join('\n') +
  '\n</urlset>\n';
await writeFile(join(DIST, 'sitemap.xml'), sitemap);
console.log(`wrote sitemap.xml — ${urls.length} URLs`);

// Mirror the canonical Agent Skill at /skill.md for agents that probe the root
// path directly, while keeping .well-known/agent-skills/ as the single source.
await copyFile(
  join(DIST, '.well-known/agent-skills/bank-interview-advisor/SKILL.md'),
  join(DIST, 'skill.md'),
);
console.log('copied dist/skill.md from .well-known/agent-skills/bank-interview-advisor/SKILL.md');
