# 台灣政府 AI 補助：全自動更新 Pipeline（原型）

網站不使用 Supabase。已查核清單由 `python pipeline/publish_json.py` 寫入儲存庫的 `data/programs.json`、`data/coverage.json`、`data/meta.json`。GitHub Actions（`.github/workflows/ingest.yml`）負責抓取；只有設定 `OPENAI_API_KEY` 或 `ANTHROPIC_API_KEY` 時才做 LLM 抽取。

> 2026-11-30（台北時間）實測。這裡所有的數字和結論，都是實際抓取、下載、解析的結果。沒有建立任何雲端資源（Supabase schema 只在本機臨時 Postgres 17 上驗證過）。

## 一句話結論
沒有「全政府 AI 補助 API」，但可以用 **5 個官方 API/開放資料**（中企署輔導資源、中企署業務消息、新創圓夢網找資金 JSON、行政院公報 RSS 和每日 XML、data.gov.tw）當骨幹，加上**設定驅動的 HTML 列表爬蟲**（部會與縣市局處，一站一行設定），再把**須知 PDF/DOCX 交給 LLM 抽取，每欄附逐字引文並由程式驗證**。這樣能做到大部分自動；人只需要審「新計畫首次上架」和「矛盾或低信心欄位」。

## 目錄
| 路徑 | 內容 |
|---|---|
| `fetchers/common.py` | HTTP（禮貌間隔、重試）、RawItem 統一格式、AI×補助預篩、民國日期轉換 |
| `fetchers/sme_api.py` | 中企署 Open API（輔導資源 0800056476、業務消息 2275） |
| `fetchers/startup_funding.py` | 新創圓夢網找資金 JSON（172 筆，跨部會＋縣市） |
| `fetchers/gazette.py` | 行政院公報 RSS ＋ 每日 XML（含全文） |
| `fetchers/datagov.py` | data.gov.tw 詮釋資料監看＋目錄 CSV 發現 |
| `fetchers/html_sites.py` | 國科會、DIGITAL+、農業部、衛福部、教育部、桃園、新北、臺北SITI、國發會（403）＋下載專區（SBIR、商業署、SITI） |
| `fetchers/attachments.py` | 附件下載、以檔頭判斷格式、pdf/docx/odt/doc 轉文字、sha256 |
| `run_all.py` | 跑全部來源 → `fetch-output/<source>.jsonl`、`fetch-output/fetch_report.json` |
| `extract/rules.py` | 規則抽取（截止日候選、金額、比例、Email、電話、URL、附件代號） |
| `extract/program_schema.json`、`extract/prompt.md`、`extract/llm_extract.py` | LLM 結構化抽取規格與呼叫程式（OpenAI 相容；沒有 key 時只做 dry-run） |
| `extract/verify_quotes.py` | **引文驗證**：引文去空白後必須是原文的子字串 |
| `process/dedupe.py` | series_key（機關正規化｜名稱去年度）＋ fuzzy；產生 `fetch-output/new_candidates.csv` |
| `process/diff.py` | 欄位 diff → events；須知逐句 diff |
| `samples/extracted/*.json` | 5 個計畫的完整結構化樣本（90 則引文全部驗證通過） |
| `samples/version_diff_smebiz.json` | 商業署單店導入須知 115/5 → 115/10 改版的逐句 diff |
| `docs/<program>/` | 實際下載的須知、手冊、附件原檔與轉出的文字 |
| `db/schema.sql`、`db/seed_example.sql` | 早期 Postgres 設計稿，本站不使用 |
| `design/sources_integration.md` | **每個來源的串接規格表**（端點、格式、欄位、細節在哪、反爬、輪詢頻率） |
| `design/pipeline.md` | 流程、排程器比較、輪詢表、通知、發現新來源、成本估算 |
| `design/website.md` | 網站頁面、篩選、詳情欄位的「自動、規則、LLM、人工」對照、SEO 與法律 |
| `publish_json.py` | 把種子 CSV 與已驗證樣本合併成 `data/*.json` |
| `../.github/workflows/ingest.yml` | 實際排程。`deploy/github-actions-ingest.yml` 是舊稿，不要複製過去 |

## 怎麼跑
```bash
pip install -r requirements.txt        # 另需 poppler-utils、libreoffice
python run_all.py                       # 全部來源，約 3–5 分鐘
python run_all.py --only sme_api_news,gazette_daily
python -m extract.rules docs/deeptech/須知.raw.txt
python -m extract.verify_quotes samples/extracted/*.json
python -m extract.llm_extract --doc D1=docs/deeptech/須知.raw.txt --dry-run
python -m process.diff docs/smebiz_shop/nid36_f1.raw.txt docs/smebiz_shop/nid40_f1.raw.txt
python -m process.dedupe
```

## 各來源判定（細節見 design/sources_integration.md）
| 來源 | 方式 | 判定 |
|---|---|---|
| 中企署 輔導資源 API | JSON API | ✅ 有資格摘要和窗口，沒有截止日和金額 |
| 中企署 業務消息 API | JSON API | ✅ 公告全文＋附件；deadline 欄位全空，要從全文抽 |
| 新創圓夢網 找資金 | 開放資料 JSON | ✅ 跨部會加縣市 172 筆；欄位是 HTML 片段；沒有截止日欄位 |
| 行政院公報 | RSS ＋ 每日 XML（含全文） | ✅ 部會正式公告必接 |
| data.gov.tw | 詮釋資料 API ＋ 目錄 CSV | 🟡 用於監看與發現，多半是核定名單 |
| 國科會 計畫徵求 | HTML ＋ 附件 | ✅ |
| DIGITAL+ | HTML | 🟡 內容停在 112 年；新案改看公報和數產署 |
| 商業署 smebiz | HTML ＋ 下載專區 | ✅ 須知會改版，要看 hash |
| SBIR 跨域 下載專區 | HTML 直連檔案 | ✅ |
| 臺北 SITI | HTML | ✅ 標題常不寫 AI，詳細頁要全抓 |
| 桃園經發局 | HTML（須知寫在本文） | ✅ |
| 新北經發局 | HTML（路徑叫 /Api/ 但不是 API） | 🟡 以找資金 JSON 為主 |
| 農業部 | HTML ＋ pdf/docx 手冊 | ✅ 表格用 DOCX 解析；檔名是 Big5 |
| 衛福部 | HTML ＋ PDF | ✅ 截止日只在 HTML；列表混有採購案 |
| 教育部 | HTML | 🟡 要再補各司子站 |
| 國發會 | — | ❌ 403，改走找資金和公報 |
| smepass | — | ❌ TLS 失敗，屬會員服務 |

## 本次驗證結果
- `run_all.py` 共 19 個來源：18 個取得資料，國發會回 403；smepass（TLS 失敗）沒有放進排程。全跑約 2.7 分鐘，詳見 `fetch-output/fetch_report.json`。
- 5 個樣本（中企署深科技跨域、農業部智慧農業 2.0、桃園智慧製造、商業署單店導入、衛福部長照）：**90/90 則引文在原文中找到**。故意改錯的引文（30萬改成50萬）會被擋下（exit 1）。
- schema.sql ＋ seed 在本機 Postgres 17 套用成功；`v_programs_public` 正確算出桃園案「open、剩 51 天」。

## 發現值得回頭修正的資料（給 programs.csv）
1. **衛福部長照案**：申請機構限「**衛生福利部所屬醫療機構**」，一般企業不能申請。programs.csv 原本記為「可函送之申請單位」。
2. **農業部智慧農業 2.0**：手冊同時寫「前送達」和「以郵戳日期為憑」；技服業者身分基準日有 115/12/7 和 115/12/31 兩種寫法，需要人工確認。分級上限為每場域 5 萬、50 萬、100 萬元，輔導經費不超過 50%，且須小於自籌款。
3. **商業署單店導入**：已經有 115 年 10 月修正版須知（下載專區 nid=40）；條件是「訂閱 ≥6 個月、使用滿 3 個月後請款」。
4. `fetch-output/new_candidates.csv`：56 筆是關鍵字預篩通過、但 programs.csv 沒有收錄的項目（含誤判）。值得看的有：國發會「AI+產業智慧共創實證計畫」、花蓮地方型 SBIR（文中提到 AI）、農業部「精準農業之關鍵晶片與系統開發」徵求（115/12/8 截止），以及國科會多項 116 年徵求。

## 這一版怎麼接上網站
GitHub Actions 抓取後執行 `publish_json.py`，有變化才把 `data/*.json` 提交回儲存庫。Vercel 部署 Next.js，直接讀這些 JSON。沒有資料庫。LLM 抽取要有 `OPENAI_API_KEY` 或 `ANTHROPIC_API_KEY` 才會跑；沒有金鑰時工作流程仍成功，並保留目前清單。
