# Remote MCP Server 技術設計與架構取捨

本文件記錄公股銀行新手村 Remote MCP Server（`workers/mcp/`）的架構決策、協定邊界、資料語意防線與觀測方式。

## 1. 產品定位：人機並行（Human-first + Agent-ready）

本站不為了迎合 AI Agent 而縮減人類使用者的互動體驗，兩條動線各司其職：

| 動線 | 最適合的場景 | 實作方式 |
| --- | --- | --- |
| **人類網頁（React SPA）** | 台灣縣市熱力圖視覺比較、月曆與倒數看板、Leaflet 考場地圖、本機「不熟／練過／熟練」練習進度、完整示範回答、社群評分／留言／投稿、年薪拉桿與互動小遊戲 | Vite 靜態建置 + Caddy + Node HTTP API + SQLite |
| **AI Agent（MCP + OpenAPI + Skill）** | 對話式查詢近期報名截止、以模擬分數快速比對多考區歷年落點、個人化推薦口試題並進行模擬追問、查詢考場捷運距離與確定性年薪試算 | Cloudflare Workers Remote MCP（`POST /mcp`）＋既有公開 JSON / Markdown 端點 |

兩者之間以 **Single Source of Truth** 銜接：
1. **共用資料來源**：MCP Worker 不自建資料庫，只讀取既有公開唯讀端點（`/api/calendar`、`/data/scores.v1.json`、`/data/interviews.v1.json`、`/data/venues.v1.json`）。
2. **共用領域邏輯**：`draw_interview_questions` 與 `estimate_salary` 直接匯入主專案的 `src/lib/scoringCore.ts` 與 `src/lib/salary.ts`，確保兩端評分與薪資公式零分叉。
3. **導流閉環**：MCP 不外洩 `answer_bank.json` 的完整示範回答或社群留言，而是回傳題目、`keyPoints` 與附 UTM 的站內 deep link，引導考生回主站深度練習與參與討論。

## 2. 關鍵架構取捨（ADR）

### 為什麼部署在 Cloudflare Workers 而非既有 Node API？
- **資源與故障隔離**：既有 GCP e2-micro VM 上的 `api` container 記憶體上限僅 `80 MiB`，且 `better-sqlite3` 同步寫入與 Node event loop 共用單一執行緒。把唯讀 MCP 放到 Cloudflare edge，就算 Agent 端出現突發查詢或長批次呼叫，也不會衝擊人類主站與 SQLite。
- **短 TTL 邊緣快取吸收回源**：Worker 內部實作雙層快取（Cloudflare `caches.default`＋isolate 記憶體快取），行事曆 TTL 5 分鐘、靜態資料集 TTL 1 小時，避免每次 tool call 都穿透到原站（即使 Caddy 對靜態檔送出 `Cache-Control: no-cache`，Worker 仍以獨立快取鍵維持可控 TTL）。
- **代價**：新增 `workers/mcp/` 獨立子專案與 `.github/workflows/deploy-mcp-worker.yml` 部署管線；透過結構化介面與零執行期第三方依賴，將維護成本與冷啟動降到最低。

### 為什麼採 Stateless Streamable HTTP？
- 唯讀查詢不需要跨請求 session state，也不需要長連線 SSE 推送；每個 `POST /mcp` 都是自包含的 JSON-RPC 2.0 請求，直接回傳 `application/json`，相容 `2025-03-26`、`2025-06-18`、`2025-11-25` 與 stateless `2026-07-28` client。
- 對 `GET /mcp`、`DELETE /mcp` 明確回傳 HTTP `405`＋JSON-RPC 錯誤與 `Allow: POST, OPTIONS`（絕不回 HTML）。

## 3. 資料語意防線（Anti-Hallucination Guardrails）

| 風險 | 防線實作位置 | 具體做法 |
| --- | --- | --- |
| 日期無鐘點被補成 `00:00` | `workers/mcp/src/tools.ts` | 原樣透傳 `scheduleDetails`，絕不修改原始字串；純日期截止於 Asia/Taipei 當天寬鬆視為 `signup_open` 並標註 `deadlineTimeUnspecified: true` |
| `null` 門檻被當 0 分或內插 | `workers/mcp/src/tools.ts` | `compare_score` 對缺值嚴格輸出 `cutoff: null`、`diff: null`、`status: "no_data"`；另附 `latestAvailable` 避免土銀 `114總行` 等特殊梯次造成誤判 |
| 銀行／考區別名造成查無資料或 deep link 失效 | `workers/mcp/src/normalize.ts` | 統一處理 `臺／台` 混用與簡稱（台銀、合庫、台企銀、台北／雙北），並在組裝 deep link 時還原為 `deepLinks.ts` 嚴格比對所需的官方字串 |
| 混稱 123 題庫與考生回報／改寫題 | `workers/mcp/src/tools.ts` | `draw_interview_questions` 強制只抽 `questions[]`（`1 <= id <= 123`），並於輸出標明 `datasetScope: "questions_123_only"` |
| `reportedAbsentTotal === null` 被說成無人缺考 | `workers/mcp/src/tools.ts` | 保留 `null` 並附 `absentStatus: "no_absence_report"` 與說明 |
| Cloudflare WAF 429 或原站 502 回 HTML | `rateLimit.ts` / `dataSource.ts` / `mcpHandler.ts` | 在 Worker 程式碼內呼叫 `MCP_RATE_LIMITER` binding 回 JSON-RPC `-32029`；驗證上游 Content-Type 與 JSON 結構，故障時回 JSON-RPC `-32052`，絕不回 HTML 或空成功 |

## 4. 隱私友善觀測

- 使用 Cloudflare Workers Analytics Engine（`MCP_ANALYTICS` binding），以非阻塞方式寫入聚合維度：`method`、`toolName`、`outcome`、`primaryDimension`（正規化銀行名／分類／考區）、`secondaryDimension`、`httpStatus`、`latencyMs`。
- **刻意不記錄**：client IP、使用者身分、模擬分數原值、任意關鍵字全文。
- 站內回流透過 deep link 上的 `utm_source=mcp&utm_medium=tool&utm_campaign=<tool_name>` 匯入既有 GA4（`G-HC1BBG8BJE`）。
