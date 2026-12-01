"""行政院公報：RSS（最新一期條目）＋每日 XML（每工作日 18:30 更新，含全文 HTMLContent）。
- RSS: https://gazette.nat.gov.tw/egFront/mRss.do?action=volRss&termType=2
- 每日 XML: https://gazette.nat.gov.tw/egFront/OpenData/downloadXML.jsp → 302 到 /old/OpenData/downloadXML.jsp
- 每日 XML+PDF ZIP: https://gazette.nat.gov.tw/egFront/OpenData/download.jsp
沒有歷史日期參數（本次未找到），漏抓的日子要靠 RSS 或 detail.do?metaid= 逐筆補。
"""
import re, xml.etree.ElementTree as ET
from .common import get, raw_item, roc_to_iso, html_text

RSS = "https://gazette.nat.gov.tw/egFront/mRss.do?action=volRss&termType=2"
DAILY = "https://gazette.nat.gov.tw/egFront/OpenData/downloadXML.jsp"

def fetch_rss():
    r = get(RSS); r.raise_for_status()
    root = ET.fromstring(r.content)
    out = []
    for it in root.iter("item"):
        link = (it.findtext("link") or "").strip()
        mid = re.search(r"metaid=(\d+)", link)
        out.append(raw_item(source_id="gazette_rss", external_id=mid.group(1) if mid else link,
                            title=(it.findtext("title") or "").strip(), url=link,
                            published=roc_to_iso((it.findtext("pubDate") or "").strip()),
                            body=(it.findtext("description") or "").strip()))
    return out

def fetch_daily():
    r = get(DAILY, allow_redirects=True); r.raise_for_status()
    root = ET.fromstring(r.content)
    out = []
    for rec in root.findall("Record"):
        f = {c.tag: (c.text or "").strip() for c in rec}
        mid = f.get("MetaId")
        out.append(raw_item(
            source_id="gazette_daily", external_id=mid, title=f.get("Title", ""),
            url=f"https://gazette.nat.gov.tw/egFront/detail.do?metaid={mid}",
            published=roc_to_iso(f.get("Date_Published", "")), agency=f.get("PubGovName"),
            body=html_text(f.get("HTMLContent", "")) if f.get("HTMLContent") else f.get("Explain"),
            attachments=[{"name": "公報HTML", "url": f.get("GazetteHTML")}] if f.get("GazetteHTML") else [],
            fields={k: f.get(k) for k in ["Doc_Style_LName", "Doc_Style_SName", "Chapter", "PubGov", "UndertakeGov", "GazetteId", "Category", "Keyword", "ThemeSubject"]}))
    return out
