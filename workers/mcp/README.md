# 公股銀行新手村 Remote MCP Server（Cloudflare Workers）

唯讀、免登入、免 API Key 的遠端 MCP Server（Streamable HTTP / Stateless JSON-RPC 2.0），部署在 Cloudflare Workers，路由掛載於 `https://bank-interview-advisor.com/mcp`。

本 Worker 作為既有公開唯讀資料與核心純函式邏輯的邊緣層：
- **流量與故障隔離**：與 GCP e2-micro 上的主站（Caddy 96 MiB / Node API 80 MiB / SQLite）完全隔離；Agent 突發查詢不會影響人類瀏覽與互動寫入。
- **人機共用單一核心邏輯（Single Source of Truth）**：直接複用主專案的 `src/lib/scoringCore.ts`（規則式口試推薦）與 `src/lib/salary.ts`（1–30 年年薪公式），確保人類網頁與 AI Agent 結果一致。
- **零寫入、防濫用不回 HTML**：所有工具皆標註 `readOnlyHint: true`；Rate Limit 使用 Cloudflare Workers `MCP_RATE_LIMITER` binding，超限與上游故障一律回傳標準 JSON-RPC 2.0 錯誤物件。

## 工具清單

| 工具名稱 | 資料來源 / 共用邏輯 | 用途 |
| --- | --- | --- |
| `list_recruitments` | `GET /api/calendar`（快取 5 分鐘） | 查詢招考時程、Asia/Taipei 報名狀態、完整 `scheduleDetails` 與簡章連結 |
| `compare_score` | `GET /data/scores.v1.json`（快取 1 小時） | 模擬分數比對八大公股歷年各梯／各區門檻，保留 `null` 不補 0，支援銀行與考區別名 |
| `draw_interview_questions` | `GET /data/interviews.v1.json`（快取 1 小時）+ `scoringCore.ts` | 僅抽 123 題正式題庫（ID 1–123）；提供背景條件即切換為網站同款規則式推薦與推薦理由 |
| `get_venue_info` | `GET /data/venues.v1.json`（快取 1 小時） | 查詢雙北常用考場交通、捷運距離、試場備註與缺考回報（保留 `null` 不當 0） |
| `estimate_salary` | `src/lib/salary.ts`（無外部請求） | 確定性試算 1–30 年總薪資、當年年薪、平均月領與五→九等升等節點 |

每個工具回應同時提供 `content`（JSON 文字）與 `structuredContent`，並統一包含 `source`、`url`（附 `utm_source=mcp&utm_medium=tool&utm_campaign=<tool_name>` 的站內 deep link）、`disclaimer` 與 `dataUpdatedAt`。

## 本機開發與驗證

```bash
cd workers/mcp
npm install
npm run typecheck
npm run dev
```

啟動後（預設 `http://127.0.0.1:8787`），可用 `curl` 或 MCP Inspector 驗證：

```bash
# 1. 健康檢查
curl http://127.0.0.1:8787/mcp/health

# 2. MCP initialize
curl -s http://127.0.0.1:8787/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl-smoke","version":"1.0"}}}'

# 3. tools/list
curl -s http://127.0.0.1:8787/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'

# 4. 呼叫 compare_score（支援別名：台銀 / 台北）
curl -s http://127.0.0.1:8787/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"compare_score","arguments":{"bank":"台銀","region":"台北","score":75}}}'
```

單元與協定合約測試位於 `workers/mcp/test/mcp.test.ts`，在專案根目錄執行 `npm test` 即可一併跑完。

## 透過 GitHub Actions 自動部署到 Cloudflare Workers

本專案已提供 [.github/workflows/deploy-mcp-worker.yml](../../.github/workflows/deploy-mcp-worker.yml)：
- **PR**：自動執行 MCP 測試、型別檢查與 `wrangler deploy --dry-run`（不部署）。
- **Push 到 `main`（當 `workers/mcp/**`、`src/lib/scoringCore.ts`、`src/lib/salary.ts`、`src/data/types.ts` 或 workflow 變動時）或手動 `workflow_dispatch`**：先通過檢查，再自動 `wrangler deploy` 到 `https://bank-interview-advisor.com/mcp`，最後自動執行線上 smoke check（驗證 `/mcp/health`、`GET /mcp` 回 405 JSON-RPC、`POST /mcp` `tools/list`）。

### 一次性設定步驟

1. **取得 Cloudflare Account ID**：登入 [Cloudflare Dashboard](https://dash.cloudflare.com/) → 點選網域 `bank-interview-advisor.com` → 右側欄 **API** 區塊複製 **Account ID**。
2. **建立最小權限 Cloudflare API Token**：
   - 前往 **My Profile → API Tokens → Create Token**，選擇 **Edit Cloudflare Workers** 範本（或 Custom Token）。
   - 保留以下權限（用不到的 KV／R2／Tail 可移除）：
     - **Account → Workers Scripts → Edit**
     - **Account → Account Settings → Read**
     - **Zone → Workers Routes → Edit**
   - **Account Resources**：`Include → 你的帳號`。
   - **Zone Resources**：`Include → Specific zone → bank-interview-advisor.com`。
   - 建立後複製 Token（只顯示一次）。
3. **在 GitHub Repository 新增 Secrets**：
   - 前往 GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**，新增兩筆：
     - `CLOUDFLARE_API_TOKEN`：步驟 2 建立的 API Token
     - `CLOUDFLARE_ACCOUNT_ID`：步驟 1 複製的 Account ID
4. **啟用第一次部署**：
   - 推送變更到 `main` 即自動部署；或到 GitHub **Actions → Deploy MCP Worker → Run workflow** 手動觸發一次。

> 本機若偶爾想直接手動部署，一樣可在 `workers/mcp` 執行 `npx wrangler login && npm run deploy`。

## MCP Client 連線設定範例

```json
{
  "mcpServers": {
    "bank-interview-advisor": {
      "type": "http",
      "url": "https://bank-interview-advisor.com/mcp"
    }
  }
}
```

## 觀測查詢（Cloudflare Workers Analytics Engine SQL）

Worker 僅記錄無 PII 的維度資料（`blob1=method`、`blob2=toolName`、`blob3=outcome`、`blob4=primaryDimension`、`blob5=secondaryDimension`、`double1=count`、`double2=httpStatus`、`double3=latencyMs`）：

```sql
SELECT
  blob2 AS tool_name,
  blob3 AS outcome,
  blob4 AS primary_dim,
  SUM(_sample_interval * double1) AS calls,
  AVG(double3) AS avg_latency_ms
FROM bank_interview_mcp_metrics
WHERE timestamp > NOW() - INTERVAL '30' DAY
  AND blob1 = 'tools/call'
GROUP BY tool_name, outcome, primary_dim
ORDER BY calls DESC;
```
