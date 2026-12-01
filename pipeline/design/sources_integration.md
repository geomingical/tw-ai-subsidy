# 各來源串接規格（2026-11-30 實測，Asia/Taipei）

> 每一列都是本次用 `run_all.py` 或 curl 實際打過的結果。筆數是當天的數字，會變。
> 「細節在哪」是指申請資格、申請方式、應備文件這些網站要用的細節，是在 feed 裡，還是要點進 HTML 或 PDF 須知才有。

| # | 來源 (source_id) | 端點 / 方法 | 格式 | 實測 | 更新頻率（觀察） | 可用欄位 | 細節在哪 | 反爬 / 問題 | 建議輪詢 | 判定 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 中企署 輔導資源 `sme_api_resources` | GET `https://www.sme.gov.tw/api/v1/rest/datastore/0800056476` | JSON 陣列 (UTF-8 BOM) | 200，69 筆 | `fdate` 介於 2025-04-21 和 2026-09-15，屬不定期維護 | ctitle、etype（補助類/輔導類/融資類…）、ctx1–3（ctx3＝資格）、c4_* 主辦與執行單位窗口（姓名、電話、Email）、url（69 筆中有 48 筆有值）、fdate | 有資格摘要（ctx3）和窗口；**沒有截止日、沒有金額**，要看連結頁 | 無 | 每日 1 次 | ✅ API 直接串（計畫目錄＋窗口） |
| 2 | 中企署 業務消息 `sme_api_news` | GET `.../datastore/2275` | JSON | 200，26 筆（2026-06 到 11 月） | 每月約 4–5 則 | title、content（**公告全文**，含資格、受理時間、補助上限）、postdate、file（附件 URL，以逗號分隔，**沒有副檔名**） | **content 本身就有大部分細節**；附件就是須知 PDF 和 ODT 表單 | `deadline` 欄位 26 筆**全空**，截止日要從 content 抽 | 工作日每 6 小時 | ✅ 最佳官方來源之一 |
| 3 | 新創圓夢網 找資金 `startup_funding` | GET `https://startup.sme.gov.tw/home/upload/opendata/gov_funding_opendata.json` | JSON（欄位值是 HTML 片段） | 200，172 筆。部會 58 筆、縣市政府 102 筆、法人 5 筆、空值 7 筆 | 有修改時間，當天最新為 18:10；11 月內有 8 筆修改、2 筆新增 | 資金名稱、類型、縣市區域、身分別、資金額度、對象、申請方式、諮詢窗口、網站、主辦單位、機關別、建立時間、修改時間 | 額度、對象、申請方式都是 **HTML 片段，可直接拿來抽**；**沒有獨立的截止日欄位**（寫在「申請方式」裡） | 無。用「修改時間」做增量 | 每 6 小時 | ✅ 跨部會與縣市最好的目錄，也是**發現新計畫**的主力 |
| 4 | 行政院公報 RSS `gazette_rss` | GET `https://gazette.nat.gov.tw/egFront/mRss.do?action=volRss&termType=2` | RSS 2.0 | 200，26 則（最新一期） | 每工作日 | title、description、link（detail.do?metaid=）、pubDate | 只有摘要 | 無 | 工作日每 3 小時 | ✅ 正式公告的早期訊號 |
| 5 | 行政院公報 每日 XML `gazette_daily` | GET `https://gazette.nat.gov.tw/egFront/OpenData/downloadXML.jsp`（**302 轉到** `/old/OpenData/downloadXML.jsp`） | XML | 200，當日 11 筆 | 每工作日 18:30 | MetaId、Doc_Style（法規/行政規則/公告）、PubGovName、UndertakeGov、Title、Keyword、**HTMLContent（全文）**、GazetteHTML | **全文都在 XML 裡**，補助要點和徵件公告可以直接抽 | 要跟隨 redirect。沒找到可帶歷史日期的參數，漏抓的日子要用 RSS 或 detail.do 補 | 工作日 19:00 | ✅ 必接 |
| 6 | data.gov.tw 詮釋資料 `datagov_meta` | GET `https://data.gov.tw/api/v2/rest/dataset/{id}` | JSON | 200（5 個監看 id） | — | title、modifiedDate、distribution[下載網址、欄位] | 不含細節 | v1 路徑 404；`?q=` 搜尋 405 | 每日 | ✅ 用來監看「資料集有沒有改版」 |
| 7 | data.gov.tw 全目錄 `datagov_catalog` | GET `https://data.gov.tw/datasets/export/csv` | CSV 約 69 MB | 200；「補助/獎勵 × AI/智慧/數位」命中 14 個資料集 | — | 名稱、機關、下載網址、更新頻率 | 多為**歷年核定名單**，不是徵件 | 檔案大 | 每週 | 🟡 用來發現新資料集、補「歷年核定名單」 |
| 8 | 國科會 計畫徵求 `nstc_rfp` | HTML `https://www.nstc.gov.tw/folksonomy/rfpList` → `rfpDetail/{uuid}` | HTML | 200，列表 18 則 | 每週數則 | 標題（**常含截止日**）、本文（`div.plan_content`）、附件 `/nstc/attachments/{uuid}` | 本文是摘要；**細節在附件 PDF/DOCX** | 不指定 `div.plan_content` 會吃到選單文字（選單有「人工智慧基本法」，造成 AI 誤判） | 每日 | ✅ HTML 爬（站方有 RSS 字樣，未驗證） |
| 9 | DIGITAL+ `digiplus` | HTML `https://digiplus.adi.gov.tw/plan_table.html` → `plan_detail_N.html` | 靜態 HTML | 200，11 個計畫 | **內容停在 112 年** | 計畫名、類型、附件 | 附件 | — | 每週（只看有沒有改版） | 🟡 過期，115/116 年新案改從**公報、數產署新聞**抓 |
| 10 | 商業署 smebiz 計畫頁 + 下載專區 `smebiz_download` | HTML `https://www.smebiz.org.tw/project-tenacity_shop.php`、`download.php` → `getfile.php?k=download&f=&c=&nid=` | HTML + PDF | 200，下載專區 39 個附件 | 不定期改版（單店導入須知有 115/5、115/10 兩版） | 附件標題、檔案（Content-Disposition 有檔名） | 計畫頁 HTML 已含資格與流程；**須知 PDF 最完整** | 附件連結沒有文字，標題要往前找 | 每日（看附件 hash） | ✅ HTML＋附件 hash 監看 |
| 11 | SBIR 跨域 下載專區 `sbir_cross_download` | HTML `https://sbir.sme.gov.tw/cross/download` | HTML（直接連到 pdf/docx/odt/pptx） | 200，71 個附件 | 改版時才變 | 須知、附件 A–L、FAQ | 須知 PDF＋**自我檢查表 DOCX（應備文件清單）** | — | 每日 | ✅ |
| 12 | 臺北 SITI `taipei_siti` | HTML `https://industry-incentive.taipei/news` → `news_detail/{n}`；`download/{n}` | HTML | 200，首頁列表只有 5 則 | 每週數則 | 標題、日期、本文 | 本文＋下載區 | 列表要翻頁才看得到舊的；標題常不寫 AI（例如「主題式研發補助截止日…」），**只用標題預篩會漏** | 工作日每日 2 次 | ✅ |
| 13 | 桃園經發局 `ty_edb` | HTML `https://edb.tycg.gov.tw/News.aspx?n=3749` → `News_Content.aspx?n=3749&s=` | HTML（本文在 `div.area-essay`） | 200，20 則 | 每日 | 標題、上版日期、本文（**須知直接寫在 HTML 裡**）、附件 `ws.tycg.gov.tw/Download.ashx`（同一份附件有 docx/pdf/odt 三種格式） | **HTML 本文就有完整須知** | 頁尾也有 PDF（資訊安全政策），要排除 | 工作日每日 2 次 | ✅ |
| 14 | 新北經發局 `ntpc_edb` | HTML `https://www.economic.ntpc.gov.tw/` → `/Api/News/Page?id=` | HTML（路徑叫 Api，但回的是 HTML） | 首頁 200，22 則；`/Api/News/Type?type=` 轉到錯誤頁 | 每日 | 標題、本文 | 本文；找資金 JSON 有收新北的計畫（7 筆） | 路徑名有 Api，但**不是 JSON API** | 每日 | 🟡 以找資金 JSON 為主，官網為輔 |
| 15 | 農業部 `moa_news` | HTML `https://www.moa.gov.tw/theme_list.php?theme=news&sub_theme=hot` → `theme_data.php?id=` | HTML | 200，9 則 | 每週數則 | 標題（常含截止日）、發布日期、附件 `redirect_files.php?id=`（作業手冊 **pdf＋docx**） | 手冊；**表格請用 DOCX 解析** | 附件檔名是 **Big5 編碼**；回應偏慢（一輪 20–46 秒） | 每日 | ✅ |
| 16 | 衛福部 公告 `mohw_notice` | HTML `https://www.mohw.gov.tw/lp-7407-1.html` → `cp-7407-{id}-1.html` | HTML | 200，19 則 | 每日 | 標題＋日期、本文（截止日、送件方式）、附件 `dl-{id}-{uuid}.html`（實為 PDF） | **截止日寫在 HTML**；PDF 只寫「公告日起 7 日」 | 列表混有大量採購招標，需要 LLM 過濾 | 工作日每日 2 次 | ✅ |
| 17 | 教育部 `moe_news` | HTML `https://www.moe.gov.tw/News.aspx?n=4F8ED5441E33EA7B` | HTML | 200，列表 8 則 | 每日 | 標題 | 各司另有子站（depart.moe.edu.tw） | 主站新聞多是政令宣導，補助公告分散在各司 | 每日 | 🟡 要再補各司（資科司等）的列表頁 |
| 18 | 國發會 `ndc_news` | HTML `https://www.ndc.gov.tw/` | — | **403** | — | — | — | 防爬（一般 UA 也一樣 403） | — | ❌ 不要硬爬，改走**找資金 JSON**（有 5 筆國發會計畫）和**公報**；必要時每週由 Grok Bot 用瀏覽器人工巡一次 |
| 19 | smepass 企業得來速 | `https://smepass.adi.gov.tw/` | — | **TLS 連線失敗（HTTP 000）** | — | — | — | TLS | — | ❌ 屬會員服務，不串 |

## 結論分三級
- **API/開放資料直接串**（穩、零解析成本）：#1、#2、#3、#5（加 #4 RSS）、#6。這幾個加起來可以涵蓋中企署全部、部會正式公告（公報），以及 22 縣市大部分常態補助（找資金）。
- **HTML 列表＋附件**（設定驅動，一站一行設定）：#8、#10–#17。新增一個縣市局處，只要在 `fetchers/html_sites.py` 的 `SITES` 加一行（列表 URL、連結 regex，必要時加本文 selector）。
- **不硬爬**：#18、#19。改走替代來源，或由人或 Grok Bot 每週巡一次。

## 附件經驗（實測）
- 同一份須知會出現在多個地方，**位元組不同、文字相同**。例如中企署 API 附件 444,531 bytes，SBIR 站那份是 444,537 bytes。documents 表因此同時存 `sha256`（檔案）和 `text_sha256`（正規化文字）。
- PDF 表格（補助上限、應備文件表）用 pdftotext 會**欄位亂序**。農業部手冊的「類型 × 上限 × 場域數」表只有 DOCX 版解析得正確。**同一份附件有 DOCX/ODT 版本時，優先用它們。**
- ODT、DOC 用 `soffice --headless --convert-to docx` 轉檔後解析，已實測可用。ODP（簡報）先跳過。
- 附件 URL 常常沒有副檔名（中企署 `/files/15216/{uuid}`、衛福部 `dl-…html`），**要用檔頭魔術位元組判斷格式**（`attachments.sniff`）。
