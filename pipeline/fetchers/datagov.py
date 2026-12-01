"""data.gov.tw：
- 目錄 CSV（~69MB，5 萬多筆）：https://data.gov.tw/datasets/export/csv → 用來「發現」新的補助相關資料集（多為歷年核定名單）。
- 單筆詮釋資料：GET https://data.gov.tw/api/v2/rest/dataset/{id}（JSON）→ 監看 modifiedDate、下載網址。
"""
import csv, io, re
from .common import get, raw_item

CATALOG = "https://data.gov.tw/datasets/export/csv"
META = "https://data.gov.tw/api/v2/rest/dataset/{}"
WATCH = ["172177", "133798", "103807", "5959", "172657"]

def fetch_watchlist():
    out = []
    for i in WATCH:
        r = get(META.format(i)); r.raise_for_status()
        res = r.json().get("result", {})
        out.append(raw_item(source_id="datagov_meta", external_id=i, title=res.get("title", ""),
                            url=f"https://data.gov.tw/dataset/{i}", published=res.get("modifiedDate"),
                            agency=res.get("publisherOrgName") or res.get("publisher"),
                            body=res.get("description"),
                            attachments=[{"name": d.get("resourceDescription"), "url": d.get("resourceDownloadUrl")} for d in res.get("distribution", [])],
                            fields={"updateFrequency": res.get("updateFrequency"), "modifiedDate": res.get("modifiedDate")}))
    return out

def discover(path=None):
    """掃目錄找『補助/獎勵 × AI/智慧/數位』資料集。path 可給本機快取避免重抓 69MB。"""
    text = open(path, encoding="utf-8-sig").read() if path else get(CATALOG, timeout=180).content.decode("utf-8-sig")
    rows = csv.DictReader(io.StringIO(text))
    out = []
    for row in rows:
        name = row.get("資料集名稱", "")
        if re.search(r"補助|獎勵|獎補助", name) and re.search(r"AI|人工智慧|智慧|數位", name):
            out.append(raw_item(source_id="datagov_catalog", external_id=row["資料集識別碼"], title=name,
                                url=f"https://data.gov.tw/dataset/{row['資料集識別碼']}", published=row.get("詮釋資料更新時間"),
                                agency=row.get("提供機關"), body=row.get("資料集描述"),
                                fields={"更新頻率": row.get("更新頻率"), "下載": row.get("資料下載網址")}))
    return out
