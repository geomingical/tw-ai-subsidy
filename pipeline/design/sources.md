# 台灣政府 AI 補助／獎勵資料來源盤點

> 查核日期：2026-11-30（Asia/Taipei）。下列「已驗證」項目均以實際 HTTP 請求（curl）或官方頁／公報 PDF 本文為準，不依二手整理站推斷。無法連線或被擋的來源會明白標示。

結論先講：**有可用的官方 API／開放資料／RSS，但沒有一個能一次涵蓋「全部部會、正在開放申請的 AI 補助」的即時 API。** 動態追蹤一定要「API／RSS／開放資料優先，官網 HTML（必要時再解析 PDF）補洞」。

---

## 1. 政府資料開放平臺 data.gov.tw

| 項目 | 結果（已驗證） |
|---|---|
| 資料集總清單 | `GET https://data.gov.tw/datasets/export/csv` 回傳 UTF-8 BOM CSV，約 **52,868** 列（2026-11-30）。欄位含資料集識別碼、名稱、下載網址、提供機關、更新頻率等。 |
| 單筆詮釋資料 API | `GET https://data.gov.tw/api/v2/rest/dataset/{id}` 回傳 JSON（`success: true`）。已測 id `172177`、`5959`。 |
| 舊版路徑 | `GET https://data.gov.tw/api/v1/rest/dataset/172177` → **404**。帶查詢的 `GET .../api/v2/rest/dataset?q=...` → **405**。這不是 CKAN `api/1.1` 風格。 |
| 最新消息匯出 | `POST https://data.gov.tw/api/front/news/export`，參數 `format=json`，**200**，內容為平臺本身的資料集上架公告，不是補助徵件公告。 |
| 說明文件 | [M2M 專區](https://data.gov.tw/m2m) 另列統計、最新消息、意見等 API（多為 POST）。 |

**與 AI 補助直接相關的資料集：**

| ID | 名稱 | 機關 | 取用方式 | 查核備註 |
|---|---|---|---|---|
| [172177](https://data.gov.tw/dataset/172177) | AI補助資料查詢服務集 | 國科會 | 檔案 CSV：`https://mas.nstc.gov.tw/OPENDATA/GetFile?format=csv&serialno=534&fileodr=1`；詮釋資料 API 可用 | 欄位含補助計畫、發布日期、主辦單位、補助範疇、對象、電話。詮釋資料更新 2026-06-22；`resourceAmount` 僅 **3** 筆。2026-11-30 下載該 CSV 時，`mas.nstc.gov.tw` 回「Unreachable Server」。相關網址 `https://digi.nstc.gov.tw/Page/C7EB5DEA283D7E6E` 會重導向網站首頁。**資料集存在，但檔案主機當天不可用，且筆數很少，不能當成完整目錄。** |
| [133798](https://data.gov.tw/dataset/133798) | 中小企業輔導資源 | 經濟部中小及新創企業署 | **真正的 JSON API**（見下一節） | 不限 AI，但清單裡已有多項 AI／智慧化／數位轉型計畫。 |
| [103807](https://data.gov.tw/dataset/103807) | 新創圓夢網-找資金 | 中企署 | JSON 檔：`https://startup.sme.gov.tw/home/upload/opendata/gov_funding_opendata.json` | 2026-11-30 下載成功，**172** 筆。欄位含資金名稱、類型、額度、申請方式、對象、網站、主辦單位、建立／修改時間。當日最新修改時間可到 **2026-11-30 18:10**。這是目前最好用的「跨機關資金目錄」檔案之一，但仍是不定期匯出，不是完整即時 API，且不少欄位是 HTML 片段。 |
| [5959](https://data.gov.tw/dataset/5959) | 行政院公報 | 國發會 | 每日 XML／XML+PDF ZIP（每工作日下午 6:30 更新）；詮釋資料 API 可用 | 見第 3 節。 |
| [172657](https://data.gov.tw/dataset/172657) | 國家發展委員會強化創新創業國際鏈結補助作業要點 | 國發會 | 檔案下載 | 是「要點」文本，不是動態徵件清單。 |
| [172020](https://data.gov.tw/dataset/172020) | 近半年GPA招標資料集 | 工程會／採購網 | 檔案 JSON（頁面所見檔名例：`GPAtender_20241201.json`）；列表頁 `https://web.pcc.gov.tw/tps/tp/OpenData/showGPAList` | **標案／採購**，不是補助徵件；可作周邊監測。 |
| [177253](https://data.gov.tw/dataset/177253) | 經濟部商業發展署獎補助經費季報表 | 商業發展署 | 檔案／機關下載 | 是已支出季報，不是開放申請目錄。 |

另外，目錄裡大量「補助」資料集其實是各縣市福利津貼、已核定名單或統計表，**不能**當成企業 AI 補助目錄。經濟部也有[主題式開放資料（補助計畫成果／要點）](https://service.moea.gov.tw/EE501/theme?pid=a3f784691a53428e913e99ab2d39596b)，偏成果與法規，不是即時徵件 API。

---

## 2. 經濟部中小及新創企業署 Open API（已驗證可串）

OpenAPI 文件：`https://www.sme.gov.tw/v2/api-docs`（Swagger 2.0，2026-11-30 取得）。

端點：

```
GET https://www.sme.gov.tw/api/v1/rest/datastore/{node}
```

官方文件寫明的 node：

| node | 內容 |
|---|---|
| `0800056476` | 輔導資源 |
| `2275` | 業務消息 |
| `2276` | 新聞稿 |
| `2278` | 活動訊息 |
| `2382` | 廣宣影音 |

**實測：**

- `.../datastore/0800056476` → **200 JSON 陣列，69 筆**。欄位含 `ctitle`、`etype`（補助類／輔導類／融資類等）、`ctx1`–`ctx3`（簡介、內容、資格）、機關與聯絡窗口、`url`、`fdate`。清單中可見「中小微企業AI創新應用輔導計畫」「提升中小企業智慧化經營效能計畫」「中小微企業數位轉型計畫」等。注意：`fdate` 較像資料更新日期，**不是申請截止日**；部分 `url` 為空。
- `.../datastore/2275`（業務消息）可用。例如 2026-10-14 有「116年度…深科技驅動中小企業跨域創新計畫…申請須知」，2026 年 6–9 月有多則 AI 輔導計畫國際鏈結與核定名單。

這是目前**最值得優先串接**的官方 API 之一，但範圍主要是中企署業務，不是全部部會。

---

## 3. 行政院公報資訊網（RSS + 每日開放資料，已驗證）

| 管道 | 狀態 |
|---|---|
| 網站 | https://gazette.nat.gov.tw/ |
| RSS | `https://gazette.nat.gov.tw/egFront/mRss.do?action=volRss&termType=2` → **200 `application/xml`**。2026-11-30 當日 feed 正常（含當日刊登條目）。 |
| 每日開放資料 | data.gov.tw 資料集 5959：每工作日 18:30 更新當日 XML，另有 XML+PDF ZIP。官網 OpenData 下載亦可取得壓縮檔。 |
| REST 查詢 API | **未發現**公報全文檢索 REST API；應用方式是訂閱 RSS + 拉每日 XML，再做關鍵字過濾。 |

這是抓「部會正式公告補助申請事項」的最佳來源之一。本次已直接下載並用 `pdftotext` 核對數份數位產業署補助公報 PDF（例如 115 年「AI創新服務研發補助計畫」「AI領航智慧服務代理人推動計畫」等）。

---

## 4. 全國法規資料庫（官方整包 API，已驗證）

| 端點 | 實測 |
|---|---|
| `GET https://law.moj.gov.tw/api/ch/law/json` | **200**，`Content-Disposition: attachment; filename=ChLaw.json.zip`，約 6.1 MB。ZIP 內含 `ChLaw.json`、`schema.csv`、`manifest.csv`。檔案時間戳 2026-11-30。 |
| `HEAD` 同一支 API | **405 Method Not Allowed**（只允許 GET），反證端點存在。 |
| 另有 | `.../api/ch/order/json`（命令）、英文 `.../api/en/...`（本次未整包重下載）。 |

限制：是**整包 ZIP**，不能單條查詢或關鍵字搜尋。適合定期同步「補助辦法／作業要點」這類法源（例如《數位發展部協助產業創新活動補助獎勵及輔導辦法》《國家發展委員會促進 5G 及人工智慧導入智慧城鄉物聯網創新應用補助辦法》），不能取代徵件公告追蹤。

---

## 5. 政府電子採購網與民間標案 API

| 來源 | 狀態 |
|---|---|
| 官方採購網 | https://web.pcc.gov.tw/ 可瀏覽。官方開放資料以**檔案下載**為主（如「近半年 GPA 招標資料集」），**未找到完整的官方即時標案查詢 API**。 |
| 民間 g0v／OpenFun | `GET https://pcc-api.openfun.app/api/getinfo` 於 2026-11-30 回 **200 JSON**：最新資料時間 `2026-11-30T00:00:00+08:00`，公告數約 1,470 萬。`https://pcc.g0v.ronny.tw/api/getinfo` 則被導向展示首頁。社群文件另列 `/api/listbydate`、`/api/searchbytitle` 等；請遵守其頻率限制（文件記載約每 10 秒 10 次）。2025-07 曾因 AI 爬蟲過載加過機器人防護，穩定性需自行監控。 |

標案資料可輔助發現「委辦計畫、系統建置、研究案」，**不是**企業補助徵件本身。

---

## 6. 各彙整入口與部會官網（多數是 HTML）

| 入口 | 網址 | API／RSS／開放資料 | 備註 |
|---|---|---|---|
| DIGITAL+ 數位創新補助平臺 | https://digiplus.adi.gov.tw/ 、[計畫列表](https://digiplus.adi.gov.tw/plan_table.html) | **未發現公開 API／RSS**。列表頁為靜態 HTML。 | 2026-11-30 所見列表仍多為 **112 年**計畫（如 AI領航推動計畫II），**已過期，不能當現況**。115 年新案要以數產署新聞、電子公布欄與**行政院公報**為準。申請通常需工商憑證走該平臺。 |
| 產業升級創新平臺 TIIP | https://eii.nat.gov.tw/tiip/index.php | HTML | 產發署主題式／創新優化等研發補助入口。 |
| 雲世代數位轉型／雲市集 | https://keid.nat.gov.tw/cloud/Web/home.aspx | HTML | 「找補助」區塊可見接班傳承 AI、智慧機械＋AI、雲端解方 & AI 工具庫。 |
| CITD | https://keid.nat.gov.tw/citdweb/Web/CITD_index.aspx 、[消息](https://keid.nat.gov.tw/citdweb/Web/CITD_News.aspx) | HTML | 2026-11-30 首頁／消息可見「116年度 CITD 研發補助開跑…即將開放申請…12 月初說明會」。 |
| A+ 企業創新研發淬鍊 | https://service.moea.gov.tw/EE514/tw/aiip/50.html | HTML | 「AI應用躍昇」114 年案有公告頁；首頁最新消息在查核當日未見 115／116 年該案新公告。 |
| SBIR | https://sbir.sme.gov.tw/ 、跨域 https://sbir.sme.gov.tw/cross/info | HTML（中企署消息 API 可補公告） | 115 年仍按月公布決審名單，屬循環型計畫。 |
| 新創圓夢網 | https://startup.sme.gov.tw/home/ 、[找資金](https://startup.sme.gov.tw/home/modules/funding/) | **有開放資料 JSON**（資料集 103807），網站本身是 HTML | 找資金頁可人工瀏覽；自動化請用 JSON。 |
| smepass 企業得來速 | https://smepass.adi.gov.tw/SMEAExtranet/index | 未測得公開 API | 本次 curl 對該主機 **TLS 失敗**。網頁強調登入後依統編推薦補助，屬會員服務，不是開放 API。 |
| 政府輔導資源平臺 IRIX | 舊址 http://www.irix.tw （2021 年新聞曾提到將擴 API） | 本次 `https://www.irix.tw/` **TLS 連線失敗** | 不宜再依賴，除非後續確認新網址。 |
| 產業競爭力發展中心 輔導資源查詢 | https://assist.nat.gov.tw/ | HTML | 可查智慧機械等計畫說明。 |
| 文化部獎補助資訊網 | https://grants.moc.gov.tw/Web/index.jsp | **HTML 搜尋入口**，未發現公開 API | 有「找獎補助」介面（文化部列有大量案號）。本次未在該站找到仍在收件、且明確以 AI 為標的的單一計畫頁。 |
| 勞動部在職訓練網 | https://ojt.wda.gov.tw/ | HTML 查詢報名 | 產業人才投資方案課程（含 AI）入口。 |
| 國發會新聞／補助頁 | 例 https://www.ndc.gov.tw/nc_9469_39707 、https://www.ndc.gov.tw/nc_9469_39282 | 本次直接抓取回 **403**（疑有防爬） | URL 本身出現在新創圓夢網開放資料中，可當官方連結；自動化抓取需換 pipeline 或改走開放資料／公報。 |
| 國科會數位／晶創辦公室 | https://digi.nstc.gov.tw/ 、https://cbi.nstc.gov.tw/ | HTML | 指定深頁可能重導向首頁；IC 設計攻頂等公告在晶創辦公室頁。 |
| 農業部全球資訊網 | https://www.moa.gov.tw/ | HTML 新聞／公告 | 本次成功抓到 116 年智慧農業 2.0、115 年農業 AI 賦能計畫頁。申請另有農業雲市集上傳。 |
| 衛福部 | https://www.mohw.gov.tw/cp-7284-87900-1.html | HTML（附件 PDF） | 「次世代數位醫療平臺第二、三類 AI 中心」補助公告頁存在；截止日需看徵求說明書 PDF，本次未從 HTML 本文讀出。 |

部分機關（例如產發署頁面導覽）有「RSS／電子報」字樣，但常見路徑如 `https://www.sme.gov.tw/rss` 回 404；**不要假設部會都有可用 RSS**，要逐站確認 feed URL。

---

## 7. 總表：能不能串 API？

| 來源類型 | 代表 | 建議用法 | 完整度 |
|---|---|---|---|
| 官方 JSON API | 中企署 datastore（輔導資源／業務消息） | 定期 GET、做 diff | 高（限中企署） |
| 官方開放資料檔 | 新創圓夢網找資金 JSON、data.gov.tw 目錄 CSV、國科會 AI 補助 CSV（主機不穩） | 每日／每週下載比對 | 中（更新頻率不一，欄位品質不一） |
| RSS + 每日 XML | 行政院公報 | 每日訂閱，關鍵字過濾後抓 PDF | 高（正式公告），需 NLP／PDF 解析 |
| 整包法規 API | 全國法規資料庫 | 定期更新法源 | 高（辦法），無徵件時程 |
| 民間 API | pcc-api.openfun.app | 標案監測，非補助 | 高（標案） |
| 純 HTML／PDF | DIGITAL+、TIIP、CITD、雲市集、國科會、農業部、衛福部、文化部、多數縣市 | 排程抓頁、解析附件；遵守 politeness | **這才是多數 AI 補助的實際來源** |

**沒有**「全政府 AI 補助即時 API」。數位部／資策會 114 年也曾採購「跨計畫查詢服務」，規格裡就寫：若無 API 就爬蟲或解析 PDF——這與本次實測一致。


---

## 8. 機關涵蓋範圍補記（2026-11-30 第二次查核）

第一次盤點以「找得到的AI補助入口」為主，**並未逐一勾選行政院全部二級機關與22縣市**。本次已依行政院全球資訊網「所屬中央二級機關」頁（https://www.ey.gov.tw/Page/62FF949B3DBDD531，2026-11-30抓取）對齊名錄：

- **15部**：內政、外交、國防、財政、教育、法務、經濟、交通、勞動、農業、衛福、環境、文化、數位發展、**運動部**（114年9月9日施行，第一次盤點遺漏）
- **9會**：國發會、國科會、陸委會、金管會、海委會、僑委會、退輔會、原民會、客委會
- **工程會、主計總處、人事總處、中央銀行、故宮**
- **3個二級獨立機關**：中選會、公平會、通傳會
- 另登錄相當三級獨立機關**核安會**，以及非屬行政院的**中央研究院**
- **22個地方自治團體**（6直轄市＋3市＋13縣）
- 常見執行單位：資策會、工研院、中衛／產業競爭力發展中心、文策院、國發基金、生策會

逐機關結論見 `coverage.csv`（`has_ai_program` 為 yes／no／unclear）。**no 表示「依本次搜尋未找到115-116年對外AI補助徵件」**，不是證明該機關永遠不會辦。

### 新找到或補登記的資料頻道

| 頻道 | 類型 | 備註 |
|---|---|---|
| 教育部 AI人才方舟 https://pads.moe.edu.tw/ 、AI前瞻教學 https://proj.moe.edu.tw/ai-teaching/ | HTML | 教育體系AI徵件入口 |
| 文化部獎補助資訊網 https://grants.moc.gov.tw/Web/ | HTML搜尋（查核日顯示數十項開放中） | 無公開API；需關鍵字搜AI／生成式／科技藝術 |
| 國科會計畫徵求專區（folksonomy/rfpDetail） | HTML | 學術主題式計畫 |
| 商業服務業智慧轉型專區 https://www.smebiz.org.tw/ 、店家系統 https://aishop.smebiz.org.tw | HTML＋申請系統 | 單店導入至116/10/20或經費用罄 |
| 桃園經發局最新消息（頁面有RSS字樣） | HTML（可能有RSS） | 智慧製造補助官方公告 |
| 新北經發局 https://www.economic.ntpc.gov.tw/Custom/AITransformation | HTML | 產業AI化輔導 |
| 臺北SITI https://www.industry-incentive.taipei/ | HTML＋線上申請 | 主題式AI研發 |
| 產業競爭力發展中心申請快訊 https://assist.nat.gov.tw/ | HTML彙整 | 常轉知產發署須知 |
| 衛福部補助公告專區 | HTML＋PDF | 長照智慧科技研究案 |
| 環境部新聞專區 enews.moenv.gov.tw | HTML | 土水科研模場 |
| 客委會最新消息 | HTML | 客語資訊系統類需再核對附件是否含AI |
| 運動部補助公告區 https://www.sports.gov.tw/CL/7888 | HTML（本次抓取內容很薄，可能動態） | 未見AI |

地方型SBIR幾乎各縣市都有（見新創圓夢網找資金JSON），但是**一般研發補助**，不能自動算成AI計畫；要等下載該年須知、確認是否把AI列為主題後，才能把該縣從 `unclear` 改成 `yes`。
