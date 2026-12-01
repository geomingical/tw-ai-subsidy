# 全自動更新 Pipeline 設計

## 1. 流程總覽

```
[排程] ─► ① Fetch（19 個 fetcher，統一輸出 RawItem）
          │  content_hash 沒變 → 停（不花錢）
          ▼
        ② 預篩：關鍵字（AI × 補助）  ← 免費，高召回、低精準（實測找資金 172 筆中 17 筆過篩，其中有「參展補助」等誤判）
          ▼
        ③ LLM 相關性判斷（標題＋前 1,500 字，約 1k token）→ relevant / irrelevant / needs_review
          ▼
        ④ 附件下載＋轉文字（pdf→pdftotext；docx→python-docx 含表格；odt/doc→soffice 轉檔）＋ sha256／text_sha256
          ▼
        ⑤ 細節抽取：規則（extract/rules.py：日期、金額、%、Email、電話、URL、附件代號）
                   ＋ LLM（extract/prompt.md＋program_schema.json，每欄附逐字引文）
          ▼
        ⑥ 引文驗證（extract/verify_quotes.py）：引文不在原文 → 該欄 low、進審核佇列
          ▼
        ⑦ Dedupe（process/dedupe.py）：series_key（機關正規化｜名稱去年度去括號）＋program_year
          │  分數 0.80–0.92 → 人工確認是否同一計畫
          ▼
        ⑧ Diff 與版本（process/diff.py）：新 extracted vs current_version → program_events
          │  （deadline_extended / amount_changed / eligibility_changed / document_updated…）
          ▼
        ⑨ 人工審核佇列：新計畫首次上架、confidence=low、引文不符、欄位矛盾（review_flags）
          ▼
        ⑩ 發布：publish_state='published' → 觸發 Vercel on-demand revalidate（ISR）
          ▼
        ⑪ 通知：新開放、截止延長、14 天內截止（每日 08:00 彙整一封）
        ⑫ 每週：link-rot 檢查（HEAD/GET 官方頁與附件，404/403/hash 改變 → link_broken / document_updated）
```

## 2. 排程器比較

| 選項 | 優點 | 限制（官方文件，2026-11 查） | 適合做什麼 |
|---|---|---|---|
| **GitHub Actions cron** | 完整 Linux 環境：可 `apt install poppler-utils libreoffice`；單一 job 最多 6 小時；程式碼與排程放在同一個 repo；log 有歷史紀錄 | 排程可能延遲幾分鐘到數十分鐘；公開 repo 60 天沒有活動會自動停用排程；私有 repo 有免費分鐘數上限 | **主力：fetch、附件、LLM 抽取、寫入 Supabase** |
| Supabase Cron（pg_cron＋Edge Functions） | 跟資料庫同一處，最適合跑 SQL；可以用 pg_net 呼叫 HTTP | Edge Function 牆鐘時間 Free 150 秒、付費 400 秒，CPU 2 秒；Deno 環境**沒有 pdftotext/LibreOffice**；每個 job 建議 ≤10 分鐘 | 每日重算狀態、產生「14 天內截止」事件、寄通知、清理資料 |
| Vercel Cron / Schedules | 跟網站同一處 | Hobby 方案的 Cron 最多每天 1 次、可能晚到 59 分鐘（Schedules 則是最多每 15 分鐘一次）；受 Function 時長限制；沒有 LibreOffice | 只用來做網站 revalidate，**不適合當爬蟲** |
| Grok Bot routine | 可以開瀏覽器處理 403 或需要人工判讀的站（國發會）；能做探索型搜尋、判讀審核佇列、用自然語言通知你 | 每次執行成本較高、結果不完全可重現；不適合高頻、大量的 deterministic 工作 | **每週一次：發現新來源（site: 搜尋）、巡 403 站、整理審核佇列摘要給你** |

**建議**：GitHub Actions（每 3–6 小時）＋ Supabase（DB、Storage、pg_cron 跑狀態與通知）＋ Vercel（Next.js ISR）＋ Grok Bot 每週 routine。範例 workflow 在 `deploy/github-actions-ingest.yml`。

## 3. 各來源輪詢表（Asia/Taipei）

| 時段 | 來源 |
|---|---|
| 工作日 08、11、14、17、20 點 | gazette_rss、sme_api_news、startup_funding |
| 工作日 19:10 | gazette_daily（18:30 更新後） |
| 工作日 09、15 點 | mohw_notice、ty_edb、taipei_siti、moa_news、nstc_rfp |
| 每日 06 點 | sme_api_resources、datagov_meta、ntpc_edb、moe_news、各下載專區（看附件 hash） |
| 每週一 | datagov_catalog（69MB）、digiplus、link-rot、Grok Bot 探索 |

禮貌原則：同一主機間隔 ≥1.5 秒（`common.get` 內建）、UA 標明聯絡方式、HTML 站只抓「新出現或標題變了」的詳細頁（`fetch-output/html_seen.json`）。實測一輪全跑約 3–5 分鐘。

## 4. 狀態判定
`v_programs_public.live_status` 是查詢時即時算出來的：upcoming → open → closing_soon（14 天內截止）→ closed；如果是「經費用罄止」，就是 rolling。這樣不需要每天跑 job 改 status，也不會因為 job 失敗而顯示錯誤狀態。

## 5. 通知規則
- `opened`：新計畫第一次發布，或去年系列（同一個 series_key）開了新年度
- `deadline_extended`：closes_at 往後延（公報和官網常出現「延長受理」）
- `closing_soon`：剩 14 天、3 天各提醒一次
- `document_updated`：須知 text_sha256 變了，附上 sentence_diff 摘要（實測：商業署單店導入 115/5 版改成 115/10 版，刪掉了扣繳憑單條款和「（暫定）」字樣）
- 管道：Email（Supabase＋Resend 等）或 LINE Messaging API（LINE Notify 已於 2025 年停止服務），也可以由 Grok Bot 傳給你

## 6. 怎麼讓涵蓋率保持完整（發現新來源）
1. **找資金 JSON**：每次 diff 出新的「主辦單位／機關別」，就是新機關的訊號。如果該機關不在 `sources` 裡，自動開一張「新增來源」審核單。
2. **公報每日 XML**：`PubGovName` 出現新機關，加上標題命中「補助／作業要點／徵求」→ 同上。
3. **data.gov.tw 目錄**：每週掃「補助|獎勵 × AI|智慧|數位」，新的資料集多半是核定名單，可以反推出計畫（例如數產署「中小企業行動智慧應用計畫-補助名單」）。
4. **Google `site:` 搜尋**（Grok Bot 每週跑）：`site:gov.tw (AI OR 人工智慧) (補助 OR 徵件 OR 申請須知) after:<上週>`，再針對 22 縣市的網域各跑一次（`site:tycg.gov.tw`、`site:gov.taipei`、`site:ntpc.gov.tw`、`site:taichung.gov.tw`…）。結果和 sources、programs 比對，沒收錄的進審核。
5. **coverage.csv 的機關清單**當作 checklist：每個機關都要有 ≥1 個 source，或標成「確認無 AI 補助（最後查核日）」，每季重查一次。
6. 本次試跑已經能產出 `fetch-output/new_candidates.csv`（預篩通過、programs.csv 沒收的 56 筆，含誤判），例如花蓮地方型 SBIR（提到 AI）、國發會「AI+產業智慧共創實證計畫」、農業部「精準農業之關鍵晶片與系統開發」徵求、國科會多項徵求公告。

## 7. 成本與工作量估算（假設，請依實際模型牌價調整）
- **LLM**：相關性判斷約 1k token × 每日新項目約 50–200 筆 ≈ 每月 1.5–6M token。細節抽取每份須知 1.5–4 萬 token（深科技須知純文字約 1.8 萬字）× 每月新增或改版約 100–300 份 ≈ 每月 2–12M token。用 mini 等級的模型，每月大約幾到十幾美元；用頂級模型大約高 10 倍。建議：抽取用中階模型，只把審核佇列的案子交給高階模型或人工。
- **基礎設施**：GitHub Actions（公開 repo 免費；私有 repo 每 3 小時跑一次、每次約 5 分鐘，約 1,200 分鐘/月）。Supabase：資料庫很小（<100MB），但 PDF 封存一年可能超過 1GB → Free 方案的 Storage 可能不夠，要升級 Pro 或改放 R2/S3。Vercel：Hobby 只能非商業使用，商業網站要用 Pro。
- **開發工作量**（1 人）：fetcher 已經有原型，正式化（寫入 DB、重試、監控）約 1 週；LLM 抽取＋驗證＋審核後台約 1–2 週；網站 MVP（列表、篩選、詳情、訂閱）約 2 週；新增 22 縣市局處設定每縣市 0.5–1 天（約 2–3 週，可以分給多個 agent 平行做）。
- **人工維運**：審核佇列每週 1–2 小時（新計畫首次上架一定要人看）；HTML 改版造成 fetcher 壞掉時（`consecutive_failures≥3` 會告警）修一次約 0.5 小時。
