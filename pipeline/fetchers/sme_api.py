"""中企署 Open API（JSON）。
GET https://www.sme.gov.tw/api/v1/rest/datastore/{node}
  0800056476 輔導資源（69 筆，含資格 ctx3、窗口 c4_*）
  2275 業務消息（含全文 content、附件 file 逗號分隔；deadline 欄位實測皆空）
"""
import json
from .common import get, raw_item, roc_to_iso

BASE = "https://www.sme.gov.tw/api/v1/rest/datastore/"

def _load(node):
    r = get(BASE + node); r.raise_for_status()
    return json.loads(r.content.decode("utf-8-sig"))

def fetch_resources():
    out = []
    for x in _load("0800056476"):
        contacts = [c for c in [
            {"org": x.get("c4_organ"), "name": x.get("c4_name"), "tel": x.get("c4_tel"), "email": x.get("c4_email")},
            {"org": x.get("c4_organ2"), "name": x.get("c4_name2"), "tel": x.get("c4_tel2"), "email": x.get("c4_email2")},
        ] if any(c.values())]
        out.append(raw_item(
            source_id="sme_api_resources", external_id=x.get("nSeqNo") or x.get("SeqNo"),
            title=x.get("ctitle", ""), url=x.get("url") or None, published=roc_to_iso(x.get("fdate", "")),
            agency=x.get("c4_organ"),
            body="\n".join(filter(None, [x.get("ctx1"), x.get("ctx2"), "【資格】" + (x.get("ctx3") or "")])),
            fields={"type": x.get("etype"), "eligibility_text": x.get("ctx3"), "contacts": contacts}))
    return out

def fetch_news():
    out = []
    for x in _load("2275"):
        files = [u for u in (x.get("file") or "").split(",") if u.strip()]
        out.append(raw_item(
            source_id="sme_api_news", external_id=f"{x.get('postdate')}-{x.get('title')}",
            title=x.get("title", ""), url=x.get("link") or None, published=roc_to_iso(x.get("postdate", "")),
            agency="經濟部中小及新創企業署", body=x.get("content"),
            attachments=[{"name": None, "url": u} for u in files],
            fields={"type": x.get("type"), "deadline_field": x.get("deadline")}))
    return out
