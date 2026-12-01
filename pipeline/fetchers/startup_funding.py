"""新創圓夢網「找資金」開放資料 JSON（data.gov.tw 103807）。跨部會＋縣市的資金目錄。
欄位多為 HTML 片段；**沒有獨立的截止日欄位**，期限藏在「申請方式」HTML 裡。
有「修改時間」可做增量。
"""
import json
from .common import get, raw_item, html_text

URL = "https://startup.sme.gov.tw/home/upload/opendata/gov_funding_opendata.json"

def fetch():
    r = get(URL); r.raise_for_status()
    data = json.loads(r.content.decode("utf-8-sig"))
    out = []
    for x in data:
        h = lambda k: html_text(x.get(k) or "") if x.get(k) else None
        body = "\n".join(f"【{k}】{h(k)}" for k in ["資金額度", "對象", "申請方式", "諮詢窗口"] if x.get(k))
        out.append(raw_item(
            source_id="startup_funding", external_id=f"{x.get('主辦單位')}|{x.get('資金名稱')}",
            title=x.get("資金名稱", ""), url=x.get("網站") or None, published=x.get("建立時間"),
            agency=x.get("主辦單位"), body=body,
            fields={k: x.get(k) for k in ["資金類型", "資金情境", "創業階段", "縣市區域", "身分別", "機關類型", "機關別", "建立時間", "修改時間"]}
                   | {"amount_text": h("資金額度"), "target_text": h("對象"), "how_text": h("申請方式"), "contact_text": h("諮詢窗口")}))
    return out
