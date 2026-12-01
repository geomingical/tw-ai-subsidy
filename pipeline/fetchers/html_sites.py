"""設定驅動的 HTML 列表爬蟲（部會/縣市官網大多只有 HTML）。

每個站只要設定：列表頁 URL、詳細頁連結 regex。流程：
  列表頁 → 取標題+連結 → 標題先過 AI×補助 預篩 → 只對通過者抓詳細頁 → 取本文與附件連結
這樣每站每輪只多打幾個請求，對官網友善。
"""
import re
from urllib.parse import urljoin
from bs4 import BeautifulSoup
from .common import get, raw_item, ai_score, html_text, roc_to_iso

ATTACH_PAT = re.compile(r"\.(pdf|docx?|odt|ods|xlsx?|zip)(\?|$)|redirect_files\.php|Download\.ashx|/dl-\d+|getfile\.php|/download/\d+|/files/\d+/|/attachments/[0-9a-f-]{20,}", re.I)

SITES = {
    "nstc_rfp":   {"agency": "國家科學及技術委員會", "list": "https://www.nstc.gov.tw/folksonomy/rfpList", "link": r"/folksonomy/rfpDetail/", "main": "div.plan_content"},
    "digiplus":   {"agency": "數位發展部數位產業署", "list": "https://digiplus.adi.gov.tw/plan_table.html", "link": r"plan_detail_\d+\.html"},
    "moa_news":   {"agency": "農業部", "list": "https://www.moa.gov.tw/theme_list.php?theme=news&sub_theme=hot", "link": r"theme_data\.php\?.*id=\d+"},
    "mohw_notice":{"agency": "衛生福利部", "list": "https://www.mohw.gov.tw/lp-7407-1.html", "link": r"/cp-7407-\d+-1\.html"},
    "moe_news":   {"agency": "教育部", "list": "https://www.moe.gov.tw/News.aspx?n=4F8ED5441E33EA7B", "link": r"News_Content\.aspx\?n=4F8ED5441E33EA7B"},
    "ty_edb":     {"agency": "桃園市政府經濟發展局", "list": "https://edb.tycg.gov.tw/News.aspx?n=3749", "link": r"News_Content\.aspx\?n=3749&s=\d+"},
    "ntpc_edb":   {"agency": "新北市政府經濟發展局", "list": "https://www.economic.ntpc.gov.tw/", "link": r"/Api/News/Page\?id=\d+"},
    "taipei_siti":{"agency": "臺北市政府產業發展局", "list": "https://industry-incentive.taipei/news", "link": r"/news_detail/\d+$"},
    "ndc_news":   {"agency": "國家發展委員會", "list": "https://www.ndc.gov.tw/", "link": r"nc_\d+_\d+"},
}
# 只有附件清單、沒有逐則公告的「下載專區」：直接把附件當成一個 item，hash 變了就代表須知改版
DOWNLOAD_PAGES = {
    "sbir_cross_download": {"agency": "經濟部中小及新創企業署", "url": "https://sbir.sme.gov.tw/cross/download"},
    "smebiz_download":     {"agency": "經濟部商業發展署", "url": "https://www.smebiz.org.tw/download.php"},
    "siti_download_7":     {"agency": "臺北市政府產業發展局", "url": "https://www.industry-incentive.taipei/download/7"},
}

def _main_text(soup, main=None):
    for x in soup(["script", "style", "nav", "header", "footer", "noscript"]): x.decompose()
    for sel in ([main] if main else []) + ["div.area-essay", "div.cp", "div.news-content", "article", "main", "div.content", "#main_content"]:
        el = soup.select_one(sel)
        if el and len(el.get_text(strip=True)) > 150:
            return re.sub(r"\s+", " ", el.get_text(" ", strip=True)), el
    return re.sub(r"\s+", " ", soup.body.get_text(" ", strip=True)) if soup.body else "", soup

def _attachments(el, base):
    seen, out = set(), []
    for a in el.find_all("a", href=True):
        u = urljoin(base, a["href"])
        if ATTACH_PAT.search(u) and u not in seen:
            seen.add(u); out.append({"name": a.get_text(" ", strip=True) or a.get("title"), "url": u})
    return out

STATE = __import__("pathlib").Path(__file__).resolve().parent.parent / "fetch-output" / "html_seen.json"
FOOTER_NAMES = re.compile(r"資訊安全政策|隱私權|著作權|無障礙|政府網站資料開放宣告")

def _load_state():
    import json
    return json.loads(STATE.read_text()) if STATE.exists() else {}

def _save_state(st):
    import json
    STATE.parent.mkdir(exist_ok=True); STATE.write_text(json.dumps(st, ensure_ascii=False))

def fetch_site(key, max_detail=8, detail_all=False, incremental=True):
    """detail 規則：標題命中 AI 詞『或』補助詞就抓詳細頁（只看標題會漏掉『主題式研發補助截止…』這類不寫 AI 的公告）。
    incremental=True 時，已抓過且標題沒變的 URL 不再重抓（狀態存在 fetch-output/html_seen.json）。"""
    state = _load_state() if incremental else {}
    cfg = SITES[key]
    r = get(cfg["list"])
    status = {"site": key, "http": r.status_code, "list_url": r.url}
    if r.status_code != 200:
        return [], status
    soup = BeautifulSoup(r.content, "lxml")
    seen, cands = set(), []
    for a in soup.find_all("a", href=True):
        u = urljoin(r.url, a["href"])
        t = a.get_text(" ", strip=True)
        if re.search(cfg["link"], u) and t and u not in seen:
            seen.add(u); cands.append((t, u))
    status["list_links"] = len(cands)
    out, n = [], 0
    for t, u in cands:
        pf = ai_score(t)
        item = raw_item(source_id=key, external_id=u, title=t, url=u, agency=cfg["agency"])
        want = pf["ai_terms"] or pf["subsidy_terms"] or detail_all
        if state.get(u) == t:
            item["skipped_seen"] = True; want = False
        if want and n < max_detail:
            n += 1
            d = get(u)
            if d.status_code == 200:
                ds = BeautifulSoup(d.content, "lxml")
                body, el = _main_text(ds, cfg.get("main"))
                pub = re.search(r"(?:發布|上版|建檔|公告)日期[:：\s]*([0-9]{2,4}[-/.][0-9]{1,2}[-/.][0-9]{1,2})", body)
                item = raw_item(source_id=key, external_id=u, title=t, url=u, agency=cfg["agency"], body=body[:20000],
                                published=roc_to_iso(pub.group(1)) if pub else None,
                                attachments=[x for x in _attachments(ds, d.url) if not FOOTER_NAMES.search(x["name"] or "")])
                state[u] = t
            item["detail_http"] = d.status_code
        out.append(item)
    status["detail_fetched"] = n
    if incremental: _save_state(state)
    return out, status

def fetch_download_page(key):
    cfg = DOWNLOAD_PAGES[key]
    r = get(cfg["url"])
    status = {"site": key, "http": r.status_code}
    if r.status_code != 200: return [], status
    soup = BeautifulSoup(r.content, "lxml")
    atts = _attachments(soup, r.url)
    # smebiz 的連結沒文字：往前找最近的標題文字
    for a in atts:
        if not a["name"]:
            el = soup.find("a", href=lambda h: h and h in a["url"] or (h and a["url"].endswith(h.lstrip("./"))))
            prev = el.find_previous(string=lambda s: s and len(s.strip()) > 6) if el else None
            a["name"] = prev.strip() if prev else None
    status["attachments"] = len(atts)
    return [raw_item(source_id=key, external_id=cfg["url"], title=f"{key} 下載專區", url=cfg["url"], agency=cfg["agency"], attachments=atts)], status
