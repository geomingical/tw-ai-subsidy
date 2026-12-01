"""跑全部 fetcher，輸出 fetch-output/<source>.jsonl 與 fetch-output/fetch_report.json。
用法：python run_all.py [--only sme_api_news,gazette_daily] [--catalog raw/dgt_catalog.csv]
"""
import argparse, json, time, traceback, pathlib
from fetchers import sme_api, startup_funding, gazette, datagov, html_sites
from fetchers.common import write_jsonl, now_iso, OUT

def jobs(catalog):
    yield "sme_api_resources", sme_api.fetch_resources
    yield "sme_api_news", sme_api.fetch_news
    yield "startup_funding", startup_funding.fetch
    yield "gazette_rss", gazette.fetch_rss
    yield "gazette_daily", gazette.fetch_daily
    yield "datagov_meta", datagov.fetch_watchlist
    yield "datagov_catalog", (lambda: datagov.discover(catalog))
    for k in html_sites.SITES: yield k, (lambda k=k: html_sites.fetch_site(k))
    for k in html_sites.DOWNLOAD_PAGES: yield k, (lambda k=k: html_sites.fetch_download_page(k))

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--only"); ap.add_argument("--catalog")
    a = ap.parse_args()
    only = set(a.only.split(",")) if a.only else None
    report = {"run_at": now_iso(), "sources": []}
    for name, fn in jobs(a.catalog):
        if only and name not in only: continue
        t = time.time(); st = {"source": name}
        try:
            res = fn()
            items, extra = (res if isinstance(res, tuple) else (res, {}))
            write_jsonl(name, items)
            st |= {"ok": True, "items": len(items), "prefilter_pass": sum(i["prefilter"]["pass"] for i in items),
                   "with_attachments": sum(bool(i["attachments"]) for i in items), **extra}
        except Exception as e:
            st |= {"ok": False, "error": f"{type(e).__name__}: {e}"[:300]}
        st["secs"] = round(time.time() - t, 1)
        print(json.dumps(st, ensure_ascii=False)); report["sources"].append(st)
    (OUT / "fetch_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
