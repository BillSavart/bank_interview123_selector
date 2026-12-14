# 系統架構圖

這張圖依目前 repo 的實際檔案整理：Vite React SPA、Cloudflare（CDN／WAF／Turnstile 與 Workers Remote MCP Server）、Caddy web container、Node HTTP API、Docker Compose、兩條獨立的 GitHub Actions CI/CD 管線、GHCR、VM 本機 Docker volume 持久化，以及投稿與招考提醒使用的 Resend Email API。README 直接嵌入同一張 SVG，這裡補充圖上的判讀方式與設計邊界。

![系統架構圖](system-architecture.svg)

> 註：藍色實線為一般網頁／API runtime 請求流，青綠色實線為 Remote MCP 邊緣請求流，虛線為建置、同步與部署流。

## 圖上的重點

- **前端與公開靜態產物**：Vite React SPA 在建置期預渲染公開頁 HTML 與 Markdown 鏡像（`index.md`），並產出輕量公開資料集（`/data/scores.v1.json`、`/data/interviews.v1.json`、`/data/venues.v1.json`）。正式環境由 `web` image 內的 Caddy 服務 `/srv`，同時支援 `Accept: text/markdown` 內容協商與 `/.well-known/*`（`api-catalog`、`agent-skills`、`mcp/server-card.json`）。
- **反向代理與後台隔離**：Caddy 將 `/api/*`、`/e/*` 與爬蟲用的 `/experience/*` SEO HTML 反向代理到 `api:3000`；公開網域封鎖 `/api/admin*` 與 `/admin.html`，後台限定在獨立的 `admin` 子網域。
- **輕量 Node API**：`server/ratings-api.mjs` 直接使用原生 `node:http`（不引入 Express），負責評分、兩套留言板、經驗投稿審核、招考行事曆、Bearer 驗證的 `/api/sync-calendar` 與小遊戲排行榜；匿名投票與後台管理皆使用 HttpOnly cookie session。
- **持久化層**：互動資料存進 Docker volume `ratings_data`，正式環境以 SQLite WAL 模式讀寫 `/data/app.db`，原 JSON / JSONL 檔保留作為遷移來源與回滾安全網，並附 `VACUUM INTO` 一致快照備份腳本。
- **Cloudflare 邊緣與防火牆**：Cloudflare 負責 DNS、CDN／DDoS、Edge TLS（Full strict 搭配 15 年 Origin Certificate）、公開 GET API 短快取（`s-maxage=10`）與 Turnstile challenge；GCP 防火牆 80/443 僅放行 Cloudflare IP 網段。
- **Resend 外部通知**：唯一 runtime Email SaaS 依賴，用於投稿持久化後寄送管理員通知，以及每日金研院新招考偵測提醒；API Key 由 Compose 環境變數注入，採獨立寄信子網域 SPF／DKIM 驗證。
- **雙軌 CI/CD（不互相干擾）**：
  - 主站（`.github/workflows/deploy.yml`）：Node 24 跑 typecheck、Vitest、JSON／SQLite parity 測試與 `banks-data.json` 驗證 → 建置並推送 web / api image 至 GHCR → 以固定 `@sha256` digest 與主機指紋驗證 SSH 部署到 e2-micro，透過 `deploy/deploy-release.sh` 執行 Origin 憑證驗證，失敗自動回滾。
  - Remote MCP（`.github/workflows/deploy-mcp-worker.yml`）：獨立測試、typecheck、`wrangler deploy --dry-run` → 部署至 Cloudflare Workers → 自動驗收線上 `/mcp/health`、`GET /mcp`（405 JSON-RPC）與 `POST /mcp` `tools/list`。

## 資料層

JSON / JSONL 檔目前仍留在同一個 `ratings_data` volume，包含評分、題目留言（留言／投票／後台隱藏）、文章留言（留言／投票／後台隱藏）、經驗分享文章、文章投票、行事曆、兩個小遊戲排行榜。這些檔案在遷移期主要作為匯入來源與回滾安全網。

SQLite 不是外部資料庫服務；它仍在 API container 內用 `better-sqlite3` 存取 `/data/app.db`。依目前 `server/ratings-api.mjs`，`USE_SQLITE=1` 時 ratings、comments、posts、calendar（含同步鎖定與提醒紀錄）、leaderboards 都會走 SQLite 持久層。正式切換與備份步驟見 [deploy/SQLITE-CUTOVER.md](../deploy/SQLITE-CUTOVER.md)。

## 投稿通知邊界

投稿交易與 Email 通知刻意解耦：`POST /api/posts` 先驗證並寫入 `hidden + pending` 文章，成功後才在背景呼叫 Resend。Provider timeout、DNS 驗證或 API Key 問題只會留下 `[submission-email]` log，不會回滾投稿。後台 pending list 是可靠的待審核來源，Email 只是提示管道。

這個設計省去常駐 queue／worker，符合單機 e2-micro 的成本與記憶體限制；代價是 API process 若在背景 request 完成前終止，該封通知可能遺失。需要更高可靠性時，演進方向是 SQLite transactional outbox + retry worker。完整設計見 [投稿 Email 通知：技術設計與運維](submission-email-notifications.md)。

## 公開寫入安全邊界

React widget 取得的 Turnstile token 不直接代表信任。`POST /api/posts` 與兩套留言 API 都由 Node
server 將 token、server-only secret 與 client IP 送到 Siteverify，並驗證 hostname/action；通過後才
執行既有 per-IP rate limit 與資料寫入。Siteverify timeout 或失敗採 fail closed，Email 也不會觸發。
完整 sequence、failure matrix 與金鑰輪替見 [Cloudflare Turnstile：投稿與留言防濫用設計](turnstile-bot-protection.md)。

## 人機並行與 Remote MCP 邊緣隔離

本站同時服務「瀏覽器考生」與「AI Agent」兩條動線，但不為 Agent 犧牲人類互動功能：

- **人類主站**：保留完整視覺地圖、月曆時間軸、本機練習進度、完整示範答案、社群評分／留言、經驗投稿、年薪拉桿與互動小遊戲。
- **Agent 讀取層**：除了站內既有的 `llms.txt`、OpenAPI 3.1、`/.well-known/api-catalog`、`/.well-known/agent-skills/` 與 `Accept: text/markdown` 內容協商外，另於 `workers/mcp/` 實作唯讀 Cloudflare Workers Remote MCP Server（Streamable HTTP，掛載於 `https://bank-interview-advisor.com/mcp`）。
- **為什麼選 Cloudflare Workers 而非塞進 e2-micro Node API**：GCP e2-micro 的 `api` container 上限僅 80 MiB 且與 SQLite 共用單一 event loop；將唯讀 MCP 隔離在 Cloudflare edge 並加短 TTL 快取（行事曆 5 分鐘、靜態 JSON 1 小時），可避免 Agent 查詢突刺影響人類主站與寫入交易。
- **共用單一領域邏輯（Single Source of Truth）**：Worker 直接匯入 `src/lib/scoringCore.ts` 與 `src/lib/salary.ts`，確保人類網頁與 MCP 工具的口試適配度評分與年薪試算完全一致；所有 MCP 回應皆附站內 deep link 與免責聲明，將深度練習與社群互動導回人類主站。詳見 [Remote MCP Server 技術設計](mcp-server.md)。
