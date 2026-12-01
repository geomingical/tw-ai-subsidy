# 逐筆官方頁面＋附件補強（2026-12-01）

1. `crawl.py`：分層抓取 official_url／source_urls（requests → requests 略過不完整憑證鏈 → curl_cffi 模擬 Chrome TLS → Playwright 渲染），並下載公告頁上的 PDF／DOCX／ODT／DOC 附件；PDF 用 `pdftotext -layout`，掃描檔改 `pdftoppm` + `tesseract chi_tra` OCR；DOCX 用 markitdown／python-docx；ODT／DOC 用 `soffice --headless`。
2. `extract.py`：把原文交給 LLM 依 `prompt_template.md` 抽成結構化欄位，每個欄位群組都要附逐字引文。
3. `verify.py`：逐字比對引文（找不到就整組刪除），電話、Email、網址、金額、日期再各自做原文字面比對；通過的結果寫到 `pipeline/samples/enriched/<id>.json`，由 `publish_json.py` 依 id 疊加。
4. `coverage.py`：計算補強前後欄位覆蓋率。

原始快取與稽核紀錄（`enrichment_report.json`）放在儲存庫外的 `/workspace/ai-subsidy/enrich/`。
