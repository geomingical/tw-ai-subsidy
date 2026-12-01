"""共用：HTTP、雜湊、RawItem 格式、AI 關鍵字預篩、輸出 JSONL。

每個 fetcher 都輸出同一種 RawItem（dict），之後的 relevance filter / extraction / dedupe
只吃這個格式，所以新增來源只要多寫一個 fetcher。
"""
from __future__ import annotations
import hashlib, json, re, time, datetime as dt, pathlib, warnings
from urllib.parse import urljoin
import requests

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36 tw-ai-subsidy-bot/0.1 (+contact: set-your-email)"
TZ = dt.timezone(dt.timedelta(hours=8))
OUT = pathlib.Path(__file__).resolve().parent.parent / "fetch-output"
_last_hit: dict[str, float] = {}

def now_iso() -> str:
    return dt.datetime.now(TZ).isoformat(timespec="seconds")

def sha256(b: bytes | str) -> str:
    if isinstance(b, str): b = b.encode("utf-8")
    return hashlib.sha256(b).hexdigest()

def get(url: str, *, method="GET", polite=1.5, timeout=40, retries=2, verify=True, **kw) -> requests.Response:
    """禮貌抓取：同主機間隔 polite 秒、重試、遇 TLS 錯誤可選擇降級（只對已知政府站且記錄在報告）。"""
    host = re.sub(r"^https?://([^/]+).*", r"\1", url)
    wait = polite - (time.time() - _last_hit.get(host, 0))
    if wait > 0: time.sleep(wait)
    headers = {"User-Agent": UA, "Accept-Language": "zh-TW,zh;q=0.9", **kw.pop("headers", {})}
    allow_insecure = kw.pop("allow_insecure", False)
    err = None
    for i in range(retries + 1):
        try:
            r = requests.request(method, url, headers=headers, timeout=timeout, verify=verify, **kw)
            _last_hit[host] = time.time()
            return r
        except requests.exceptions.SSLError as e:
            err = e
            if verify is True and allow_insecure:  # 預設不降級
                verify = False
        except requests.RequestException as e:
            err = e
        time.sleep(2 * (i + 1))
    raise err  # type: ignore

# 注意：AI 必須大小寫敏感且前後不是英文字母，否則會誤中 mail/Taiwan 等（實測踩過）
AI_PAT = re.compile(r"(?<![A-Za-z])AI(?![A-Za-z])|A\.I\.|人工智慧|智慧化|智慧製造|智慧農業|生成式|代理式|(?i:agentic)|機器學習|深度學習|大型語言模型|(?<![A-Za-z])LLM(?![A-Za-z])|數位轉型|智慧轉型|機器人|智慧科技|演算法|算力|資料中心|晶片")
SUBSIDY_PAT = re.compile(r"補助|補\(捐\)助|補（捐）助|獎勵|獎補助|徵求|徵件|徵案|申請須知|作業手冊|輔導計畫|受理|開放申請|招募")

def ai_score(text: str) -> dict:
    """第一層便宜的預篩（不花 LLM 錢）。命中 AI 詞且命中補助詞才送 LLM。"""
    ai = sorted(set(m.group(0) for m in AI_PAT.finditer(text or "")))
    sub = sorted(set(m.group(0) for m in SUBSIDY_PAT.finditer(text or "")))
    return {"ai_terms": ai, "subsidy_terms": sub, "pass": bool(ai) and bool(sub)}

def raw_item(*, source_id: str, external_id: str, title: str, url: str | None, published: str | None = None,
             agency: str | None = None, body: str | None = None, attachments: list | None = None,
             fields: dict | None = None) -> dict:
    """統一的原始項目。content_hash 用於判斷是否有變動（diff/versioning 的入口）。"""
    core = {"title": title, "body": body, "attachments": attachments or [], "fields": fields or {}}
    return {
        "source_id": source_id,
        "external_id": str(external_id),
        "title": (title or "").strip(),
        "url": url,
        "published": published,
        "agency": agency,
        "body": body,
        "attachments": attachments or [],   # [{"name":..., "url":...}]
        "fields": fields or {},              # 來源原生欄位（保留以便日後重抽）
        "content_hash": sha256(json.dumps(core, ensure_ascii=False, sort_keys=True)),
        "fetched_at": now_iso(),
        "prefilter": ai_score(f"{title}\n{body or ''}\n{json.dumps(fields or {}, ensure_ascii=False)}"),
    }

def write_jsonl(name: str, items: list[dict]) -> pathlib.Path:
    OUT.mkdir(exist_ok=True)
    p = OUT / f"{name}.jsonl"
    with p.open("w", encoding="utf-8") as f:
        for it in items: f.write(json.dumps(it, ensure_ascii=False) + "\n")
    return p

def html_text(html: str) -> str:
    from bs4 import BeautifulSoup
    s = BeautifulSoup(html, "lxml")
    for x in s(["script", "style", "noscript"]): x.decompose()
    return re.sub(r"\s+", " ", s.get_text(" ", strip=True))

ROC_DATE = re.compile(r"(\d{2,3})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})\s*日?")
def roc_to_iso(s: str) -> str | None:
    """'115年12月7日' / '115-11-12' / '115/12/15' → '2026-12-07'（民國+1911）。西元四位數直接回傳。"""
    if not s: return None
    m = re.search(r"(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})", s)
    if m: return f"{int(m[1]):04d}-{int(m[2]):02d}-{int(m[3]):02d}"
    m = ROC_DATE.search(s)
    if m and 90 <= int(m[1]) <= 200: return f"{int(m[1])+1911:04d}-{int(m[2]):02d}-{int(m[3]):02d}"
    m = re.fullmatch(r"(20\d{2})(\d{2})(\d{2})", s.strip())
    if m: return f"{m[1]}-{m[2]}-{m[3]}"
    return None
