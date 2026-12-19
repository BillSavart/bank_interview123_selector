# 公股銀行新手村（面試題目選擇器）

React + Bootstrap + TypeScript 的 static-first 全端 side project，搭配輕量 Node API、SQLite、Cloudflare（CDN／Turnstile／Workers Remote MCP）與 GCP e2-micro，採**人機並行（Human-first + Agent-ready）**設計：同時提供考生完整的瀏覽器互動工具，以及免登入、唯讀的 OpenAPI／Markdown 協商／Agent Skills／Remote MCP 介面。題庫 PDF 放在 `public/20260515bank123.pdf`，語意標註資料放在 `bank123_pdftojson.json`，建置前會產生前端使用的題庫資料。

## 系統架構

![系統架構圖](docs/system-architecture.svg)

藍色實線為一般網頁／API runtime 請求流，青綠色實線為 Remote MCP 邊緣請求流，虛線為建置、同步與部署流。互動資料讀寫同一個 `ratings_data` volume 裡的 SQLite `/data/app.db`（原 JSON / JSONL 檔保留作為匯入來源與回滾安全網）；AI Agent 的 Remote MCP 查詢由 Cloudflare Workers（`workers/mcp/`）在邊緣隔離處理，並直接複用核心純函式邏輯（`src/lib/scoringCore.ts`、`src/lib/salary.ts`）。完整說明見 [系統架構](docs/system-architecture.md) 與 [Remote MCP Server 技術設計](docs/mcp-server.md)。

## 技術亮點

- **Static-first hybrid architecture**：題庫與大部分 UI 在 Vite build time 產生（含公開頁 HTML fallback、Markdown 鏡像與輕量 JSON 資料集），互動功能才走輕量 `node:http` API，讓 1GB e2-micro 也能穩定運行。
- **人機並行 + Remote MCP 邊緣隔離**：不為迎合 AI 而縮減人類互動功能（保留地圖、月曆、練習進度、留言社群、年薪試算與小遊戲），另提供 `llms.txt`、OpenAPI 3.1、`/.well-known/api-catalog`、`/.well-known/agent-skills/`、`Accept: text/markdown` 內容協商，以及獨立部署於 Cloudflare Workers 的唯讀 Remote MCP Server（`https://bank-interview-advisor.com/mcp`，含 5 個工具、邊緣快取、Workers Rate Limiter 429 JSON-RPC 錯誤與無 PII 的 Analytics Engine 觀測）。
- **Single Source of Truth 共用領域邏輯**：口試規則推薦（`src/lib/scoringCore.ts`）與年薪公式（`src/lib/salary.ts`）同時驅動 React SPA 與 Cloudflare Workers MCP，確保人機結果一致，並透過附 UTM 的 deep link 將深度練習與社群討論導回主站。
- **可回滾的持久層演進**：同一套 domain model 支援 JSON／JSONL 與 SQLite WAL backend，並於 CI 執行 parity test 驗證讀寫與重啟持久化一致。
- **安全的非同步通知**：投稿採 persist-first，Email 採 best-effort；Resend API Key 只存在後端環境變數，使用 UUID idempotency key 去重，供應商失敗不會造成投稿遺失。
- **分層防濫用與會話隔離**：公開投稿與匿名留言由 Cloudflare Turnstile Managed widget + 後端 Siteverify（fail-closed）保護，疊加 honeypot、輸入限制、每 IP rate limit 與投稿待審核；匿名投票與後台管理改採 HttpOnly cookie session，後台隔離於獨立 `admin` 子網域。
- **招考行事曆監控與半自動同步**：GitHub Actions 定時監控台灣金融研訓院 `Exam.aspx`，偵測到未收錄新招考時經指紋驗證 SSH 觸發 VM Resend 提醒；本機端執行 `./sync-calendar.sh` 解析時程表 PDF 並透過獨立 Bearer token（`SYNC_CALENDAR_TOKEN`）呼叫 `POST /api/sync-calendar` 一鍵同步上站，自動保護後台人工編輯與刪除紀錄，且 `ADMIN_TOKEN` 不離開 VM。
- **Production-minded delivery**：Cloudflare edge、Caddy reverse proxy、15 年 Origin Certificate、Docker Compose、GHCR 固定 `@sha256` digest、Verified SSH deploy（含 Origin-pinned HTTPS 驗證與失敗自動回滾），以及獨立的 MCP Worker 自動部署與線上 smoke check（`.github/workflows/deploy-mcp-worker.yml`）。

深入技術設計文件：

- [系統架構說明](docs/system-architecture.md)
- [Remote MCP Server 技術設計與架構取捨](docs/mcp-server.md)（本機開發與部署見 [workers/mcp/README.md](workers/mcp/README.md)）
- [投稿 Email 通知技術設計](docs/submission-email-notifications.md)
- [Cloudflare Turnstile 防濫用技術設計](docs/turnstile-bot-protection.md)
- [Docker + CI/CD 與 MCP Worker 自動部署](deploy/CICD.md)

## 功能

- 依年齡、工作年資、是否應屆、是否有銀行經驗、銀行年資、是否有銷售經驗推薦題目。
- 可選擇準備重點：均衡準備、報考動機、業務推廣、客戶應對、法遵洗防、時事財經。
- 可搜尋題目、分類或標籤。
- 可依題型分類篩選。
- 每題可直接「展開答案」，從 `answer_bank.json` 讀取該題專屬答題重點與示範回答，並依目前考生條件加上微調句。
- 參考答案旁可用 1-5 顆星評分，平均分數與評分人數會儲存在 VM 本機 Docker volume。
- 每題答案下方有匿名留言板，支援讚、倒讚、依時間或分數排序；淨分數 `<= -100` 的留言預設隱藏，使用者可自行切換顯示。
- 經驗分享文章底下也有一個獨立的匿名留言板（同樣支援讚／倒讚與排序），與題目留言分開存放、後台分開管理。
- 使用者可投稿經驗文章；投稿與匿名留言先通過 Turnstile 後端驗證，新投稿再進入 `hidden + pending` 待審核狀態，成功持久化後可透過 Resend 寄送管理員 Email 通知。
- 留言列表最多顯示約 5 則高度，超過後在留言區內部捲動，避免卡片被大量留言撐長。
- 統計小卡可直接點擊篩選，例如點選「進階題」或「重要十大問題」會更新下方題目清單。
- 考生條件會記在瀏覽器 localStorage，重新整理或下次造訪自動還原；「複製分享連結」會把與預設不同的條件編成網址參數（例如 `/selector?age=under24&fresh=yes`），對方開啟後套用並清掉網址參數。邏輯在 `src/lib/selectorStorage.ts`。
- 每題可標記「不熟／練過／熟練」，進度只存在本機瀏覽器；題目上方「我的練習進度」顯示整體與各分類進度條（點分類可篩選），統計小卡「只看不熟」可集中複習不熟的題目。
- 手機版會把考生條件收進彈出式選單，保留更多空間給題目列表。
- 首屏提供免責提醒，推薦結果僅供準備方向參考，仍應以自身經歷為主。
- 畫面左下角顯示 `Credit: 公股銀行招考討論區 Jack/聯合哥`，右下角提供回到頂端按鈕。
- 題庫 PDF 保留在 `public`，網站上可直接開啟原始 PDF。
- 證照專區（`/certificates`）依類組（一般金融／經驗行員／徵授信／理財）整理八大行庫的證照要求，並為一般金融與理財人員排出推薦考照順序，可勾選已取得的證照看各行庫還缺幾張，英文檢定門檻獨立一欄。簡章資料在 `src/data/certificates.ts`（每列附官方簡章連結，換新簡章時整列重核，特別留意試用期條款），統計與排序在 `src/lib/certificateRoute.ts`（附測試）。
- 試場資訊（`/venues`）彙整各家招考的試場情報：頁面上方為**試場地圖**，用 Leaflet + OpenStreetMap（Standard 圖磚、免金鑰，遵守[圖磚使用政策](https://operations.osmfoundation.org/policies/tiles/)）標出台北市與新北（板橋／中和／永和）常用考場，marker 依分區上色編號、與側欄清單連動，彈窗附最近捷運站、路線色與「在 Google 地圖開啟」；下方依銀行分組列出筆試各試場缺考統計與面試各試場考題。考場資料在 `src/data/examVenues.ts`，地圖元件在 `src/components/VenueMap.tsx`。
- 招考行事曆（`/calendar`）以月曆條狀呈現各家銀行報名起迄、筆試、試題解答、筆試放榜、面試、二面與最終放榜日（僅保留上個月～下下下個月視窗）。上方倒數看板列出 7 天內報名／文件上傳截止與 30 天內筆試、面試；可依招考機構篩選，並切換「月曆／清單」檢視（手機預設清單，當月已過日期預設收合），篩選與檢視偏好記在本機。日期運算集中在 `src/lib/calendarView.ts`（附 `calendarView.test.ts`）。除後台手動維護外，GitHub Actions 每日自動監控金研院 `Exam.aspx` 並在發現新招考時透過 Resend 寄信提醒，本機執行 `npm run sync:calendar` 即可解析時程表 PDF 並一鍵同步上站；後台手動編輯過的招考會自動鎖定、刪除的招考不會再被同步建回或重複提醒。
- 年薪計算機（`/salary`）依職等、調薪與升等機制試算年資 1～30 年的年薪：拉桿設定年資即顯示總薪資、當年年薪與平均月領，並附逐年明細（固定列出 1～30 年）。月薪五等 40,900 元起、每年調薪 2%，升等時程為五→六、六→七各 2 年、七→八 3 年、八→九 6 年（九等自第 14 年起）；年薪含 12 個月本薪、獎金 4 個月、加班費（時薪＝月薪÷30÷8，每月加班 12 小時、無條件捨去）與行儲利息，第一年獎金因新人考績打八折。計算邏輯集中在 `src/lib/salary.ts`（附 `salary.test.ts` 對帳測試）。

- **開放資料與 AI Agent 介面**：所有公開頁支援 `Accept: text/markdown`；公開唯讀 JSON（`/api/calendar`、`/api/posts`、`/data/scores.v1.json`、`/data/interviews.v1.json`、`/data/venues.v1.json`）與探索規格（`/llms.txt`、`/openapi.json`、`/.well-known/api-catalog`、`/.well-known/agent-skills/index.json`、`/.well-known/mcp/server-card.json`）免登入開放 CORS；另於 `https://bank-interview-advisor.com/mcp` 提供唯讀 Cloudflare Workers Remote MCP Server（`list_recruitments`、`compare_score`、`draw_interview_questions`、`get_venue_info`、`estimate_salary`）。

## 本機開發

### 環境需求

- Node.js 24 LTS（CI 固定 `24.22.3`；Vite 8 / TypeScript 6 至少需 Node 20.19+ 或 22.12+）。可用 `node -v` 確認。
- 根目錄 `package.json` 以 `packageManager` 固定 `npm@10.8.2`；`workers/mcp/` 則為獨立 Cloudflare Workers 子專案，有各自的 `package-lock.json`。
- 第一次 clone 後依照 lockfile 安裝相依套件：

```bash
npm ci
```

只有在刻意新增、升級或移除 dependency 時才執行 `npm install` 並提交更新後的
`package-lock.json`；一般開發與 CI 都使用 `npm ci`，確保安裝可重現且 lockfile 漂移會直接失敗。

整個系統分三個部分，本機測試時可依需求各自啟動：

| 部分 | 指令 | 預設位址 | 負責內容 |
| --- | --- | --- | --- |
| 前端（Vite dev server） | `npm run dev` | http://localhost:5173 | React 畫面、題庫、答案展開、選題邏輯 |
| 後端（輕量 Node API） | `npm run api:local` | http://127.0.0.1:3000 | 評分、留言、留言投票、行事曆、心得文、小遊戲排行榜 |
| Remote MCP Worker（選用） | `cd workers/mcp && npm run dev` | http://127.0.0.1:8787/mcp | Cloudflare Workers 唯讀 MCP Server（詳細見 [workers/mcp/README.md](workers/mcp/README.md)） |

Vite dev server 會把所有 `/api/*` 請求 proxy 到 `http://127.0.0.1:3000`（設定在 [vite.config.ts](vite.config.ts)），所以前端程式碼一律打相對路徑 `/api/...`，本機與正式環境都不用改。

### 只測前端（不需要 API）

如果只想看畫面、題庫、選題排序與答案展開（這些都是靜態資料，不依賴後端）：

```bash
npm run dev
```

開瀏覽器到終端機印出的位址（預設 http://localhost:5173）。此時評分、留言等功能會因為連不到 API 而載入失敗，但**不影響主畫面**，console 會出現幾個 `/api/...` 的 fetch 錯誤屬正常。

### 前端 + 後端都測（完整功能）

要測評分、留言、留言投票、行事曆、心得文或小遊戲排行榜，請**另開一個 terminal**，啟動本機 API：

```bash
npm run api:local
```

`api:local` 已經幫你把所有資料檔指向專案內的本機檔（不會碰到正式環境 `/data`），對應 [package.json](package.json) 裡的設定，等同於：

```bash
RATINGS_FILE=.local-ratings.json \
COMMENTS_FILE=.local-comments.jsonl \
COMMENT_VOTES_FILE=.local-comment-votes.jsonl \
COMMENT_MOD_FILE=.local-comment-mods.jsonl \
POST_COMMENTS_FILE=.local-post-comments.jsonl \
POST_COMMENT_VOTES_FILE=.local-post-comment-votes.jsonl \
POST_COMMENT_MOD_FILE=.local-post-comment-mods.jsonl \
CHECKGAME_FILE=.local-checkgame-top.json \
NUMBERGAME_FILE=.local-numbergame-top.json \
CALENDAR_FILE=.local-calendar.json \
POSTS_FILE=.local-posts.json \
POST_VOTES_FILE=.local-post-votes.jsonl \
node server/ratings-api.mjs
```

> `COMMENTS_*` 是題目（面試篩選器）留言板的資料；`POST_COMMENTS_*` 是經驗分享
> 文章底下的留言板。兩套分開存、後台也分開管理，互不影響。

這些 `.local-*` 檔已列在 `.gitignore`，第一次寫入評分／留言時才會自動建立，可以隨時刪掉重置本機資料。

啟動後可以直接打健康檢查端點確認 API 活著：

```bash
curl http://127.0.0.1:3000/api/health
```

兩個 server 都跑起來後，回到 http://localhost:5173 操作，評分與留言就會真的存進本機 `.local-*` 檔。

> 補充：`npm run api`（不帶 `:local`）會用 server 程式內建的 `/data/...` 預設路徑，那是給正式環境 Docker volume 用的；本機開發請用 `npm run api:local`。

### 本機後台（admin）登入

招考行事曆／留言管理等 `/api/admin/*` 寫入受 `ADMIN_TOKEN` 保護，沒設就整個後台停用（任何密碼都會回 401）。`npm run api:local` 已內建本機預設密碼：

- **本機 admin 密碼：`local-admin`**

本機開發時，後台在 `/admin` 路徑（只有 dev 模式才開放），啟動前端後開 http://localhost:5173/admin ，在登入框輸入 `local-admin` 即可。

想換成自己的密碼，啟動前先 export 同名環境變數即可覆寫（不必改 `package.json`）：

```bash
ADMIN_TOKEN=我的密碼 npm run api:local
```

> 這個 `local-admin` 只是本機方便用的預設值，正式環境的 `ADMIN_TOKEN` 是另外在 VM 設定的長隨機字串，見 [deploy/CICD.md](deploy/CICD.md)，兩者互不影響。

### 投稿 Email 通知（選用）

公開投稿成功存成 `hidden + pending` 後，API 可透過 Resend 寄一封管理員通知。通知預設停用；同時設定以下三個環境變數才會啟用：

```bash
RESEND_API_KEY=re_xxxxxxxxx \
SUBMISSION_NOTIFY_EMAIL=你的收件信箱 \
SUBMISSION_EMAIL_FROM='銀行面試考古題 <notifications@send.你的已驗證網域>' \
npm run api:local
```

多個收件信箱可用逗號分隔。程式使用 Node 原生 `fetch` 呼叫 Resend `POST /emails`，並以 `submission-<post UUID>` 作為 idempotency key。信中包含標題、作者、分類、投稿時間、投稿編號、文章內文與後台連結。

通知採 persist-first／best-effort：投稿先寫入 SQLite 或 JSON store、API 回傳成功，再於背景寄信；即使 DNS、API Key、網路或郵件服務暫時失敗，待審核投稿仍會保留。完整設計、Cloudflare DNS、部署、觀測與故障處理見：

- [docs/submission-email-notifications.md](docs/submission-email-notifications.md)
- [deploy/CICD.md](deploy/CICD.md)
- [deploy/.env.example](deploy/.env.example)

### Turnstile 防機器人（正式環境建議啟用）

前端從 `/api/security-config` 取得公開 Site key 並產生單次 token；API 再以 Secret key 呼叫
Cloudflare Siteverify，驗證 success、hostname 與 action 後才允許投稿／留言寫入。Secret 不會進入
Vite bundle。正式環境在 `deploy/.env` 設定：

```dotenv
TURNSTILE_SITE_KEY=0x4AAAA...
TURNSTILE_SECRET_KEY=0x4AAAA...
TURNSTILE_EXPECTED_HOSTNAMES=bank-interview-advisor.com,www.bank-interview-advisor.com
TURNSTILE_TIMEOUT_MS=5000
```

兩個 key 都沒設定時 widget 刻意停用，方便本機開發；只設定一個 key 則受保護寫入 fail closed。
完整 threat model、request flow、failure matrix、rotation 與驗證方式見
[docs/turnstile-bot-protection.md](docs/turnstile-bot-protection.md)。

### 常用本機指令

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 啟動前端 dev server（HMR 熱更新） |
| `npm run api:local` | 啟動本機 API（資料寫入專案內 `.local-*` 檔） |
| `npm run typecheck` | 只跑 TypeScript 型別檢查（`tsc -b`） |
| `npm run test` | 跑 Vitest 單元測試 |
| `npm run test:parity` | 驗證 JSON／SQLite 後端讀寫一致性與重啟持久化 |
| `npm run watch:calendar` | 抓取金研院 `Exam.aspx` 最新招考清單 JSON |
| `npm run scrape:calendar` | 本機抓取金研院全部招考時程表 PDF 並輸出同步 JSON |
| `./sync-calendar.sh` | 本機抓取研訓院時程表 PDF，依現有設定同步至正式站（支援 `--local`） |
| `./sync-calendar.sh --dry-run` | 預覽同步資料，輸出 JSON |
| `npm run build` | 完整建置（含 `extract:questions` 與預渲染），輸出到 `dist/` |
| `npm run preview` | 用 Vite 預覽 `dist/` 的建置結果，模擬正式靜態站 |

> `npm run preview` 預覽的是建置後的靜態檔，不含 API；要連 API 一樣得另開 `npm run api:local`。

## 更新題庫

如果已經有語意標註 JSON，請更新根目錄的 `bank123_pdftojson.json` 後執行：

```bash
npm run extract:questions
```

若沒有 `bank123_pdftojson.json`，腳本會退回從 `public/20260515bank123.pdf` 抽文字並用關鍵字規則標籤化。

## 填寫預製答案

答案庫在根目錄 `answer_bank.json`。每題用題號當 key：

```json
{
  "1": {
    "keyPoints": ["這題答題重點 1", "這題答題重點 2", "這題答題重點 3"],
    "answer": "這題專屬的完整示範回答。",
    "variants": {
      "freshGraduate": "應屆畢業生版本補充句。",
      "noBankExperience": "無銀行經驗版本補充句。",
      "focusMotivation": "準備重點為報考動機時的補充句。"
    }
  }
}
```

可用下面指令產生分批給 web ChatGPT 的提示詞：

```bash
npm run make:answer-prompts
```

它會產生：

- `answer_bank.template.json`：123 題完整空白 JSON 格式。
- `answer_prompts/question-001.md` 到 `question-123.md`：一題一題貼給 GPT 用。
- `answer_prompts/chunk-01.md` 到 `chunk-13.md`：每 10 題一批貼給 GPT 用。

如果想每批 5 題：

```bash
npm run make:answer-prompts -- 5
```

把 ChatGPT 回傳的 JSON 合併進 `answer_bank.json` 後，重新整理本地頁面即可看到答案。前端會依年齡、年資、是否應屆、銀行經驗、銀行年資、銷售經驗與準備重點，挑出對應的 `variants` 顯示在主答案下方。目前 `answer_bank.json` 已補齊 123 題。

## GCP e2-micro 部署

目前不使用 Vercel、Firebase 或外部資料庫。網域在 Cloudflare 託管並開橘雲（Proxied），A record 指向 GCP e2-micro 的外部 IP，VM 上用 Docker Compose 跑 Caddy 靜態前端與輕量 Node API；互動資料持久化在 VM Docker volume，投稿通知則由 API 呼叫外部 Resend Email API。

正式環境的幾個重點：

- **TLS**：Caddy 用 Cloudflare **Origin Certificate**（15 年）終止 TLS，不跑 Let's Encrypt；Cloudflare SSL/TLS 模式為 **Full (strict)**。
- **邊緣快取**：公開 GET API 帶 `s-maxage=10`，搭配 Cloudflare `/api/*` Cache Rule，由邊緣吸收重複讀取，e2-micro 在高流量下幾乎閒置。
- **防火牆**：GCP 80/443 只允許 Cloudflare 網段，外人無法繞過 Cloudflare 直連 VM（取代 Cloudflare Tunnel，單機 e2-micro 用 Tunnel 並不省錢）。
- **公開寫入保護**：Turnstile token 必須經 API server 呼叫 Siteverify 驗證，前端 widget 本身不構成信任邊界。
- **招考行事曆監控與同步**：[.github/workflows/watch-tabf-exams.yml](.github/workflows/watch-tabf-exams.yml) 每日台北時間 `09:30` 與 `18:30`（錯開 `03:30` SQLite 備份與 `04:00` 每日部署）抓取 `www.tabf.org.tw/Exam.aspx` 並經既有指紋驗證 SSH 執行 `deploy/sync-calendar.sh --alerts`，若出現未收錄的新招考即透過 VM 既有 Resend 設定寄出彙整提醒信；因 `svc.tabf.org.tw` 會阻擋海外雲端機房 IP，收到通知後由本機執行 `./sync-calendar.sh` 抓取時程表 PDF 並透過獨立 Bearer token（`SYNC_CALENDAR_TOKEN`）呼叫 `POST /api/sync-calendar` 同步上站。
- **Remote MCP Worker 獨立部署**：[.github/workflows/deploy-mcp-worker.yml](.github/workflows/deploy-mcp-worker.yml) 在 `workers/mcp/**`、`src/lib/scoringCore.ts` 或 `src/lib/salary.ts` 異動時自動執行測試、型別檢查、`wrangler deploy` 與線上 smoke check，完全不經過 GCP VM。

部署細節見：

- [deploy/README.md](deploy/README.md)
- [deploy/CICD.md](deploy/CICD.md)
- [docs/submission-email-notifications.md](docs/submission-email-notifications.md)
- [docs/turnstile-bot-protection.md](docs/turnstile-bot-protection.md)

`npm run build` 會先執行 `npm run extract:questions`，確保最新語意 JSON 或 PDF 會轉成網站資料。

## 選題邏輯

目前這套不是 AI 即時判斷，而是透明、可調整的規則式推薦系統。實作位置主要在：

- `scripts/extract-questions.mjs`：優先讀取 `bank123_pdftojson.json` 的語意標註；若檔案不存在，才從 PDF 抽題並用關鍵字規則產生標籤與難度。
- `src/lib/scoringCore.ts`、`src/lib/scoring.ts`：純 TypeScript 規則計分引擎，由瀏覽器端與 Cloudflare Workers MCP 共用。
- `src/pages/SelectorPage.tsx`：排序、篩選、顯示推薦理由、答案展開與練習進度。

### 資料處理流程

1. 題庫 PDF 放在 `public/20260515bank123.pdf`。
2. Gemini 或人工整理後的語意標註 JSON 放在 `bank123_pdftojson.json`。
3. 執行 `npm run extract:questions`。
4. 如果 JSON 存在，系統會驗證題號、分類、題目、標籤與難度，並移除 `[cite: n]` 這類來源註記。
5. 如果 JSON 不存在，系統才會抽出 PDF 文字，依章節與關鍵字產生 `category`、`difficulty`、`tags`。
6. 產生 `src/data/questions.generated.ts`，前端直接讀取這份靜態資料。

### 題目標籤

每題可以有多個標籤。目前主要由 `bank123_pdftojson.json` 的語意標註決定，以下是前端支援的標準標籤；如果退回 PDF 關鍵字模式，才會用右欄的關鍵字判斷。

| 標籤 | 介面顯示 | 判斷條件 |
| --- | --- | --- |
| `top10` | 十大必問 | 題號小於等於 10 |
| `motivation` | 動機 | 包含：為什麼、動機、應徵、報考、錄取 |
| `freshGraduate` | 新鮮人 | 包含：大學、畢業、科目、社團、升學、研究所、實習、應屆 |
| `experienced` | 有年資 | 包含：上一份工作、離職、轉換跑道、工作經驗、過去、職涯 |
| `noBankExperience` | 無銀行經驗 | 包含：沒有經驗、無銀行、非本科系、白紙 |
| `bankExperience` | 銀行實務 | 包含：銀行經驗、實習、櫃檯、存匯、業務、部門 |
| `sales` | 銷售 | 包含：銷售、推銷、行銷、業績、產品、金融商品、理專、保險、債券 |
| `customerService` | 客戶 | 包含：客戶、客人、奧客、客訴、VIP、服務、大聲、抱怨 |
| `compliance` | 法遵 | 包含：洗錢、法規、內控、內部控制、金管會、通報、防詐、違法、規定 |
| `fintech` | 數位金融 | 包含：數位、金融科技、行動支付、台灣 Pay、開放銀行 |
| `marketNews` | 時事 | 包含：央行、升息、降息、匯率、房市、通膨、新聞、關稅、碳、美元、日幣 |
| `scenario` | 情境 | 包含：如果、遇到、怎麼處理、如何處理、怎麼辦 |
| `manager` | 主管 | 包含：主管、長官 |
| `teamwork` | 團隊 | 包含：同事、團隊 |
| `pressure` | 抗壓 | 包含：壓力、挫折、抗壓、情緒、不合理 |

### 難度判斷

| 難度 | 判斷條件 |
| --- | --- |
| 核心必練 | 題號小於等於 10 |
| 進階 | 包含：央行、洗錢、內部控制、金管會、外匯、升息、降息、匯率 |
| 情境題 | 包含：如果、遇到、推銷、銷售、客戶、主管 |
| 基礎 | 不符合以上條件 |

### 考生條件

| 條件 | 選項 |
| --- | --- |
| 年齡 | 未選擇、24 歲以下、25-29 歲、30 歲以上 |
| 工作年資 | 未選擇、無正式工作經驗、未滿 2 年、2-5 年、5 年以上 |
| 是否應屆畢業生 | checkbox。未勾選代表否 |
| 是否有銀行經驗 | checkbox。未勾選代表否 |
| 銀行年資 | 未滿 1 年、1-3 年、3 年以上。只有選擇有銀行經驗時顯示 |
| 是否有銷售經驗 | checkbox。未勾選代表否 |
| 準備重點 | 均衡準備、報考動機、業務推廣、客戶應對、法遵洗防、時事財經 |
| 顯示題數 | 10 到 123 題，每 1 題為一級 |

預設條件：

| 條件 | 預設值 |
| --- | --- |
| 年齡 | 未選擇 |
| 工作年資 | 未選擇 |
| 是否應屆畢業生 | 未選擇 |
| 是否有銀行經驗 | 未選擇 |
| 銀行年資 | 未滿 1 年 |
| 是否有銷售經驗 | 未選擇 |
| 準備重點 | 均衡準備 |
| 顯示題數 | 123 |

### 準備重點對應標籤

使用者選擇「準備重點」後，系統會提高對應標籤的題目分數。

| 準備重點 | 對應標籤 |
| --- | --- |
| 均衡準備 | `top10`、`motivation`、`scenario`、`customerService` |
| 報考動機 | `motivation`、`top10`、`noBankExperience` |
| 業務推廣 | `sales`、`customerService`、`scenario` |
| 客戶應對 | `customerService`、`scenario`、`pressure` |
| 法遵洗防 | `compliance`、`scenario` |
| 時事財經 | `marketNews`、`fintech` |

### 加權算法

預設進站時年齡與工作年資都未選擇，系統不計分也不排序，題目會照題號從 `1` 到 `123` 完整顯示。此時 checkbox 雖然視覺上未勾選，但不會先觸發「否」的加權。只要使用者選擇年齡或工作年資，checkbox 的未勾選狀態才會被視為「否」並進入加權排序。

加權排序模式下，每一題一開始都有基本分 `10` 分，接著依條件加減分。最後分數會限制在 `0-100`，避免題目適配度超出百分比語意。

| 條件 | 分數 | 顯示原因 |
| --- | ---: | --- |
| 題目有 `top10` 標籤 | +28 | 口試高頻核心題 |
| 使用者是應屆畢業生，題目有 `freshGraduate` | +22 | 適合應屆畢業生 |
| 使用者不是應屆畢業生，題目有 `experienced` | +18 | 可連結工作經歷 |
| 使用者沒有銀行經驗，題目有 `noBankExperience` | +24 | 補強無銀行經驗說法 |
| 使用者有銀行經驗，題目有 `bankExperience` | +18 | 延伸銀行實務經驗 |
| 使用者有銀行經驗且銀行年資未滿 1 年，題目有 `bankExperience` | +8 | 不額外顯示原因 |
| 使用者有銀行經驗且銀行年資未滿 1 年，題目有 `customerService` 或 `scenario` | +8 | 強化銀行適應期情境 |
| 使用者有銀行經驗且銀行年資 1-3 年，題目有 `bankExperience` | +12 | 不額外顯示原因 |
| 使用者有銀行經驗且銀行年資 1-3 年，題目有 `sales` 或 `compliance` | +8 | 連結銀行實務表現 |
| 使用者有銀行經驗且銀行年資 3 年以上，題目有 `bankExperience` | +14 | 不額外顯示原因 |
| 使用者有銀行經驗且銀行年資 3 年以上，題目有 `manager` 或 `teamwork` | +10 | 延伸資深行員協作題 |
| 使用者有銀行經驗且銀行年資 3 年以上，題目有 `compliance` 或 `marketNews` | +8 | 展現進階銀行視野 |
| 使用者有銷售經驗，題目有 `sales` | +18 | 凸顯銷售經驗 |
| 使用者沒有銷售經驗，題目有 `sales` | +8 | 預先準備業績壓力 |
| 工作年資是無正式工作經驗，題目有 `freshGraduate` | +10 | 不額外顯示原因 |
| 工作年資是 5 年以上，題目有 `experienced` | +10 | 不額外顯示原因 |
| 年齡是 30 歲以上，題目有 `experienced` | +8 | 不額外顯示原因 |
| 年齡是 24 歲以下，題目有 `freshGraduate` | +8 | 不額外顯示原因 |
| 題目符合準備重點對應標籤，且準備重點是「均衡準備」 | 每個命中標籤 +8，最多 +20 | 均衡準備 |
| 題目符合準備重點對應標籤，且準備重點不是「均衡準備」 | 每個命中標籤 +18，最多 +28 | 對應準備重點 |
| 使用者沒有銀行經驗，題目有 `manager` 或 `teamwork` | -14 | 不額外顯示原因 |
| 使用者沒有銀行經驗，題目有 `bankExperience` 且不是動機題 | -10 | 不額外顯示原因 |
| 使用者有銀行經驗但銀行年資未滿 1 年，題目有 `manager` 或 `teamwork` | -8 | 不額外顯示原因 |
| 使用者是應屆畢業生，題目有 `experienced` 且不是前 10 題 | -8 | 不額外顯示原因 |
| 題目是進階題，但準備重點不是「時事財經」或「法遵洗防」 | -4 | 不額外顯示原因 |

顯示在題目卡片上的原因最多只取前 3 個，避免介面太吵。

### 排序與篩選流程

前端每次條件改變後會重新計算：

1. 先依「題型分類」篩選。
2. 再依搜尋關鍵字篩選。搜尋範圍包含題目文字、分類與標籤。
3. 如果年齡與工作年資都未選擇，依題號由小到大排序。
4. 如果有任一條件，對篩選後的每一題執行 `scoreQuestion()`。
5. 加權排序模式下，依分數由高到低排序。
6. 如果分數相同，題號小的排前面。
7. 依「顯示題數」截取前 N 題。

```ts
questions
  .filter(byCategory)
  .filter(byKeyword)
  .map((question) => hasProfileCriteria ? scoreQuestion(question, profile) : { question, score: 0 })
  .sort((a, b) => hasProfileCriteria
    ? b.score - a.score || a.question.id - b.question.id
    : a.question.id - b.question.id)
  .slice(0, practiceSize);
```

### 範例

假設使用者條件是：不是應屆畢業生、沒有銀行經驗、沒有銷售經驗、準備重點是均衡準備。

題目：「可以說服我們為何要錄取沒有經驗/非本科系的畢業生嗎？」

| 命中原因 | 分數 |
| --- | ---: |
| 基本分 | +10 |
| 前 10 題核心題 | +28 |
| 無銀行經驗題 | +24 |
| 均衡準備命中 `top10` | +8 |
| 均衡準備命中 `motivation` | +8 |

總分約為 `78`，因此會排在很前面。

### 目前限制

1. 語意標籤品質取決於 `bank123_pdftojson.json`，如果 JSON 標錯，前端會照錯誤標籤排序。
2. 目前 JSON 只有正向標籤，還沒有 `negativeTags` 或信心分數。
3. 年齡與工作年資目前只影響「新鮮人」和「有年資」方向，還沒有細分到職等、報考類組或銀行別。
4. 現在是前端靜態排序，不會記錄使用者練習結果，也不會根據答題表現調整推薦。

### 後續可優化方向

1. 在 `bank123_pdftojson.json` 加上 `negativeTags` 與 `confidence`，讓 build 階段能保留更細的語意判斷。
2. 加上報考銀行、類組、學歷背景、是否轉職、是否有金融證照等條件。
3. 加上「已練習」、「不熟」、「想複習」狀態，做個人化排序。
4. 將每題分數拆成更明確的權重設定檔，例如 `src/data/scoring-rules.ts`。
5. 未來若要更聰明，可以在 build 階段呼叫 LLM API 重新產生 JSON，但網站 runtime 仍維持靜態。
