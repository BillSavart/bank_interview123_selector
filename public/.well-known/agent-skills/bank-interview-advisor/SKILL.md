---
name: bank-interview-advisor
description: Query Taiwan public-bank (八大公股銀行) recruitment schedules, historical written-exam cutoff scores, exam venue locations/MRT distances, the 123-question interview bank, and candidate room reports from 公股銀行新手村 (bank-interview-advisor.com). Use when answering questions about Taiwan public-bank exam dates, cutoff trends, exam venues, interview reports, or running mock interviews. Do not treat this data as an official substitute for exam brochures or admission tickets.
compatibility: Requires HTTPS GET access to https://bank-interview-advisor.com. All read endpoints are public, CORS-enabled, and require no authentication.
metadata:
  author: 公股銀行新手村
  homepage: https://bank-interview-advisor.com
  version: "1.2.0"
---

# 公股銀行新手村（bank-interview-advisor.com）使用指南

本 skill 用於讀取台灣八大公股銀行招考的非官方公開整理資料，涵蓋招考行事曆、歷年筆試門檻、雙北考場交通與試場備註、123 題口試題庫、考生面試回報與改寫練習題組。

## 資料定位與邊界

- 本站為非官方整理工具。凡涉及報名資格、截止時間、考科、應繳文件與試場地點，一律提醒使用者以主辦單位最新公告與准考證為準。
- 所有查詢皆走公開 `GET` 端點或唯讀 Remote MCP Server（`POST https://bank-interview-advisor.com/mcp`，Streamable HTTP），不需要 API key 或登入；公開頁面也支援 `Accept: text/markdown` 直接回傳精簡 Markdown。
- 不要呼叫受 Cloudflare Turnstile 保護的寫入端點（例如評分、留言、投票 `POST` API）。

## 公開端點速查

| 用途 | 端點 | 格式 | 備註 |
| --- | --- | --- | --- |
| Remote MCP Server（唯讀工具） | `POST https://bank-interview-advisor.com/mcp` | JSON-RPC | Streamable HTTP；含 `list_recruitments`、`compare_score`、`draw_interview_questions`、`get_venue_info`、`estimate_salary` |
| 招考行事曆 | `GET https://bank-interview-advisor.com/api/calendar` | JSON | 時區固定 `Asia/Taipei`；上個月至未來第三個月視窗 |
| 歷年筆試門檻（推薦） | `GET https://bank-interview-advisor.com/data/scores.v1.json` | JSON | 約 35 KB 純分數資料，不含台灣地圖 SVG 幾何 |
| 考場交通與缺考／備註 | `GET https://bank-interview-advisor.com/data/venues.v1.json` | JSON | 雙北常用考場座標、最近捷運站、試場備註與缺考回報 |
| 口試題庫與面試回報 | `GET https://bank-interview-advisor.com/data/interviews.v1.json` | JSON | 含 `questions`（123 題）、`reports`（原始回報）、`sessions`（改寫題組）、`core`（通用題） |
| 公開唯讀 OpenAPI 規格 | `GET https://bank-interview-advisor.com/openapi.json` | JSON | OpenAPI 3.1.0 完整 schema（亦收錄於 `/.well-known/api-catalog`） |
| 欄位規格與更新頻率 | `GET https://bank-interview-advisor.com/llms.txt` | Markdown | 完整 schema 定義與更新週期說明 |
| 編輯方法與更正原則 | `GET https://bank-interview-advisor.com/methodology` | HTML / MD | 帶 `Accept: text/markdown` 可直接取純文字指南 |

## 工作流程

### 1. 查詢近期招考時程、報名截止或面試日期

1. 呼叫 `GET https://bank-interview-advisor.com/api/calendar`。
2. 以 `events[].scheduleDetails` 為完整日期依據，不要只讀頂層摘要欄位（頂層只列該階段首日；報名則僅摘要最早 `signupStart` 與最晚 `signupEnd`）。
3. 依需求篩選 `scheduleDetails[].kind`：
   - 常見階段：`signup`、`upload`、`written`、`answerKey`、`writtenResult`、`stageResult`、`onlineTest`、`interview`、`interviewResult`、`interview2`、`final`。
   - 查全部一面日請讀取所有 `kind === "interview"`；查二面請讀 `kind === "interview2"`。
   - 同一 `kind` 可能因類組（`label`）或場次有多筆明細，務必保留每一筆的日期、`period`（上午／中午／下午／晚上／全日或空字串）與 `label`。
4. 日期採 ISO 8601。只有日期（`YYYY-MM-DD`）或只標 `period` 而無明確鐘點時，**不要推定為午夜 `00:00`**。
5. 回覆時附上該筆招考的 `link`（官方簡章或公告網址），並註明資料 `updatedAt` 非最後檢查時間。

### 2. 查詢歷年筆試門檻與考區落點

1. 優先呼叫 `GET https://bank-interview-advisor.com/data/scores.v1.json`（僅約 35 KB；除非需要台灣縣市 SVG 繪圖幾何，否則不要抓 `/banks-data.json`）。
2. 收錄八大行庫：`臺灣銀行`、`土地銀行`、`合作金庫`、`第一銀行`、`華南銀行`、`彰化銀行`、`兆豐銀行`、`台灣企銀`。
3. 對照分數時，**同一家銀行內的索引才共用**：`regions[].vals[i]` 對應同一銀行的 `rounds[i]`；不同銀行的陣列索引不可混用。
4. 查詢合併考區時，檢查同銀行的 `districts[i]`（該梯次共用門檻的考區分組）。
5. **`vals[i] === null` 表示無可用分數（未開缺或未收錄），禁止當作 `0`、取平均或用鄰近考區／其他年份補值。**
6. 比較分數時保留「銀行、梯次、考區／類組」，並提醒不同職組、考科或加權方式不可直接比較。

### 3. 查詢考場位置、最近捷運站與試場缺考／面試回報

1. 查考場地址、捷運距離、缺考統計或考官配置等試場備註：呼叫 `GET https://bank-interview-advisor.com/data/venues.v1.json`。
   - 考場在 `examVenues[]`（`mrt.meters` 為直線公尺距離，路線中文名稱查 `mrtLines`），回覆時附上 `googleMapsUrl` 並提醒正式試場以准考證為準。
   - 缺考與試場備註在 `reports[]`；`reportedAbsentTotal === null` 表示無缺考回報，**禁止當作 0 人缺考**。
2. 查具體面試考題與考生回報：呼叫 `GET https://bank-interview-advisor.com/data/interviews.v1.json`，以 `bank`、`date` 或 `reportId`（可與 `venues.v1.json` 互相對應）篩選 `reports[]`。
3. 讀取該場次下所有 `rooms[]`（`room`、`grade`、`items[]`）**以及** `extras[]`（未標示試場的補充回報）；即使 `rooms` 為空仍要讀 `extras`。
4. 嚴格區分資料性質：
   - `reports[]`：考生原始回報（含考題、流程與個別觀察，未必是逐字原題，只代表個別場次）。
   - `sessions[]`：依 `reportId` 改寫的練習題組（附 `theme`、`followUp`、`keyPoints`）。
   - 引用時須明講哪部分來自考生回報、哪部分為延伸練習題，不可混稱。

### 4. 協助考生準備口試或進行模擬面試

1. 先確認考生背景（應屆／轉職、有無銀行或銷售經驗、目標銀行與職等）與想強化的主題。
2. 呼叫 `GET https://bank-interview-advisor.com/data/interviews.v1.json`，依需求挑題：
   - 從 `questions[]`（123 題）篩選 `category`、`difficulty`（`核心必練`、`基礎`、`情境題`、`進階`）與 `tags`（`top10`、`motivation`、`freshGraduate`、`experienced`、`noBankExperience`、`bankExperience`、`sales`、`customerService`、`compliance`、`fintech`、`marketNews`、`scenario`、`manager`、`teamwork`、`pressure`）。
   - 若指定特定銀行近期場次，可搭配對應 `sessions[]`；若做通用壓力／情境追問，可搭配 `core[]`。
3. 模擬面試時逐題提問，依該題 `keyPoints` 與 `followUp` 檢視回答盲點並追問細節。
4. **不要替考生虛構不存在的學經歷**；所有範例應引導考生改寫為自己真實可被追問的經驗。

## 回覆引用與深層連結（Deep Links）

回覆使用者或建立追蹤看板（例如 Muse Space）時，可附上精準直達連結，讓使用者一鍵回原站看完整明細、評分或網友留言：

- 單一題目（自動展開答案與留言板）：`https://bank-interview-advisor.com/selector?q=<questions[].id>`
- 指定面試／試場回報：`https://bank-interview-advisor.com/venues#<reportId>`
- 指定銀行／梯次／考區筆試門檻：`https://bank-interview-advisor.com/scores-map?bank=<銀行名>&round=<梯次或latest>&region=<考區>`
- 指定招考行事曆事件或銀行：`https://bank-interview-advisor.com/calendar?event=<events[].id>`、`https://bank-interview-advisor.com/calendar?bank=<銀行名>`

## 禁止事項

- 不要將 `null` 筆試分數或 `reportedAbsentTotal === null` 詮釋為 0 或自行補值。
- 不要對缺少時間的招考日期自行加上午夜 `00:00`。
- 不要只回報頂層摘要日期而遺漏 `scheduleDetails` 中的其他類組或場次。
- 不要將 `sessions[]` 改寫題宣稱為考場逐字原題，或將單一試場回報推論為全行慣例。
- 不要猜測本站未開放或停用的路徑與端點。
