# 台灣政府 AI 補助

非官方的 AI 補助目錄。資料查核到 **2026-11-30**。金額、資格、截止日與網址只收錄已核對過的內容；沒查到的欄位留空，不估算。

網站用 Next.js（App Router）與 Tailwind CSS，可以直接部署到 Vercel。清單放在 Git 的 JSON，不需要 Supabase。

## 頁面

- `/`：搜尋、篩選、統計。狀態依台北時間計算（開放中、即將截止、常態受理、已截止、待公告）。
- `/programs/[id]`：金額、截止、資格、申請步驟、文件、窗口、官方連結。五筆已解析須知會附上原文引文；其餘標明 PDF 解析還在排隊。
- `/coverage`：32 個中央二級機關、所屬機關、22 個縣市、360 列局處盤點，以及會監看的 API／RSS／網頁。
- 右下角「問補助」：依 `data/programs.json` 對照訪客描述的情況。沒有模型金鑰時會顯示設定說明，目錄仍可使用。

## 資料從哪來

| 檔案 | 內容 |
|---|---|
| `pipeline/seed/programs.csv` | 44 筆中央與地方計畫 |
| `pipeline/seed/local_bureaus_all.csv` | 22 縣市局處，360 列；`has_ai_program=yes` 且未與上一份重複的才併入 |
| `pipeline/samples/extracted/` | 5 筆已核對引文的須知 |
| `data/programs.json` | 網站讀的清單（目前 71 筆） |
| `data/coverage.json` | 涵蓋範圍 |
| `data/meta.json` | 筆數與狀態快照 |

已寫入的修正：

- 衛福部住宿式長照研究案：只限衛生福利部所屬醫療機構，一般公司不能申請。
- 農業部 AI 增能共創智慧農業 2.0：每場域上限 5 萬／50 萬／100 萬元；補助不超過總經費 50%，且須小於自籌款。
- 商業署單店導入：採用 115 年 10 月修正版須知（已移除扣繳憑單條款）。

重新產生 JSON：

```bash
python3 pipeline/publish_json.py
```

## 本地開發

```bash
npm install
npm run dev
```

問答要在專案根目錄放 `.env.local`（範例見 `.env.example`）。

## 部署到 Vercel

1. 在 Vercel 匯入這個 GitHub 儲存庫，Framework 選 Next.js，根目錄不用改。
2. 不需要設定資料庫。`npm run build` 會直接讀 `data/`。
3. 若要開啟問答，在 Vercel 的 Environment Variables 加上下面其中一把金鑰後重新部署。

| 變數 | 說明 |
|---|---|
| `GROQ_API_KEY` | Groq 金鑰。預設模型 `llama-3.3-70b-versatile` |
| `GROQ_MODEL` | 選填，覆寫 Groq 模型 |
| `OPENROUTER_API_KEY` | OpenRouter 金鑰 |
| `OPENROUTER_MODEL` | 選填，預設 `meta-llama/llama-3.3-70b-instruct:free` |
| `LLM_PROVIDER` | 選填。設 `groq` 或 `openrouter` 指定要用哪一家。沒設時，有 Groq 金鑰就用 Groq，否則用 OpenRouter |

問答只會推薦清單裡的計畫，並附上 `/programs/[id]` 與官方網址。每分鐘每個 IP 最多 15 則，單則最多 1200 字。這是各執行個體記憶體裡的限制，用來避免免費額度被打滿。

## 自動更新

`.github/workflows/ingest.yml`：

- 週一到週五每 3 小時（UTC 整點）
- 另加週一到週五 19:10（台北時間），對應行政院公報在 18:30 更新之後
- 可手動 `workflow_dispatch`
- 安裝 `poppler-utils` 與 `pipeline/requirements.txt`，執行抓取與 `publish_json.py`
- `data/` 有變化才提交，Vercel 若已連接這個分支就會重新部署

LLM 抽取是選用的。沒有金鑰時工作流程仍會成功，並保留目前的清單。

到 GitHub 儲存庫的 Settings → Secrets and variables → Actions，新增：

| Secret | 用途 |
|---|---|
| `OPENAI_API_KEY` | 抽取須知（OpenAI 相容 Chat Completions） |
| `ANTHROPIC_API_KEY` | 抽取須知（Anthropic Messages API） |

兩把都沒有時，`pipeline/extract/run_optional.py` 會略過抽取。要把一份須知送去抽取，把純文字放到 `pipeline/inbox/某個名字.txt` 再跑工作流程。引文對不上原文的結果只會留在 `pipeline/review/`，不會蓋過已驗證的五筆樣本。

抓取程式在 `pipeline/fetchers/`，設計說明在 `pipeline/design/`。

## 請注意

本站不是政府網站，不代收申請。承辦人電話與信箱來自機關已公開的公告，只在該計畫頁顯示。
