你是台灣政府補助公告的資料整理員。以下是某一補助計畫的**官方原文**（公告頁 HTML 轉文字、申請須知/簡章 PDF/DOCX/ODT 轉文字）。查核日期為 2026-12-01（台北時間）。

目標計畫（目錄內既有資料，可能過時或不完整）：
```json
{{PROGRAM}}
```

請只輸出**一個 JSON 物件**（不要 markdown 圍欄、不要任何說明文字），格式如下：

{
  "relevant": true,                       // 原文確實在講這個計畫（或其同系列最新年度）時為 true；若原文只是入口首頁/無關內容，false
  "relevance_note": "一句話說明原文是什麼",
  "program": {
    "executing_org": null,                // 執行/受託單位
    "applicant_labels": [],               // 原文對申請對象的稱呼，短詞
    "themes": [],                         // 2-4 個主題短詞
    "summary": null,                      // 80-150 字中文摘要：誰可申請、補助什麼、多少錢、怎麼申請
    "eligibility_summary": null,          // 60-150 字：申請資格與主要排除條件
    "amount_text": null,                  // 例「每案最高新臺幣 100 萬元；補助不超過總經費 50%」
    "amount_max_ntd": null,               // 整數新臺幣，單案最高
    "amount_ratio_pct": null,             // 補助比例上限（%），數字
    "amount_unit": null,                  // 例「每案」「每家」「每校」
    "amount_payment": null,               // 撥款方式
    "amount_tiers": [],                   // [{label, max_ntd, unit, condition}]
    "self_funding_rule": null,            // 自籌款規定
    "opens_on": null,                     // YYYY-MM-DD
    "closes_on": null,                    // YYYY-MM-DD 收件截止日
    "closes_at": null,                    // 有明確時刻才填 YYYY-MM-DDTHH:MM:SS+08:00
    "deadline_text": null,                // 原文對截止的描述（含「以郵戳為憑」「經費用罄」等）
    "deadline_precision": null,           // "date" | "datetime" | null
    "until_budget_exhausted": false,
    "apply_url": null                     // 線上申請系統網址（必須是原文中出現的網址）
  },
  "detail": {
    "executing_org": null,
    "eligibility": {"applicant_types": [], "registration": null, "sme_definition": null, "establishment_age": null, "region": [], "industries": [], "consortium": null, "financial": null, "exclusions": [], "other": []},
    "how_to_apply": {"channel": null, "system_url": null, "submission_address": null, "steps": [], "requires_certificate": null},
    "required_documents": [{"name": "", "annex": null, "note": null}],
    "review": {"stages": [], "criteria": []},
    "timeline": {"execution_period": null, "briefings": []},
    "contacts": [{"org": null, "name": null, "tel": null, "email": null}],
    "documents_used": [{"doc": "D2", "title": "官方文件標題", "doc_version": null}],
    "evidence": [{"field": "funding", "quote": "逐字原文", "doc": "D2"}],
    "field_confidence": {"application_period": "high", "funding": "high", "eligibility": "high", "how_to_apply": "medium", "required_documents": "high", "contacts": "high"},
    "review_flags": [],
    "deadline_basis": null,               // 例「郵戳為憑」「系統送出時間」「送達為準」
    "period_note": null
  },
  "status_signal": {"intake": null, "reason": null}   // 依原文判斷截至 2026-12-01 的受理狀態：open/closed/rolling/pending；無法判斷填 null
}

硬性規則：
1. **只用原文**。原文沒寫的欄位填 null 或空陣列，絕不推測、不用常識補、不從目錄既有資料抄。電話、Email、金額、日期、文件名稱必須在原文中出現。
2. evidence 的 field 只能用這些群組名：executing_org、application_period、funding、eligibility、how_to_apply、required_documents、review、timeline、contacts、status。你填了哪個群組的任何欄位，就必須至少給該群組一段**逐字**引文（15–100 字，原樣複製，不可改字、不可加省略號、不可跨文件拼接）。系統會逐字比對，對不上的群組整組刪除。
3. 日期轉西元（民國年 +1911）。「計畫執行期間」不是截止日，放 timeline.execution_period。
4. 金額轉新臺幣整數（100萬元 → 1000000）。分級寫 amount_tiers。
5. 原文若是往年度（例如 114 年）而非 115/116 年度，仍可抽取，但在 review_flags 註明年度，status_signal 依原文判斷。
6. 有矛盾、範本留白（○月○日）、版本不同時，寫入 review_flags 並把相關 confidence 設 low。
7. 如原文多份文件，優先以最新版申請須知/簡章為準。
8. required_documents 只列申請時要繳交的文件；contacts 只列原文中出現的窗口。陣列內不要放空物件。
9. 文字用繁體中文，簡潔。

官方原文如下：
{{DOCS}}
