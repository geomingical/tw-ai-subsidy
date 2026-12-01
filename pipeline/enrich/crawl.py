import json, re, sys, hashlib, pathlib, subprocess, time, urllib.parse, traceback, warnings
from concurrent.futures import ThreadPoolExecutor
import requests
from bs4 import BeautifulSoup
from curl_cffi import requests as creq
warnings.filterwarnings("ignore")
ROOT = pathlib.Path("/workspace/ai-subsidy/enrich")
CACHE = ROOT / "cache"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
H = {"User-Agent": UA, "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.6", "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"}
DOC_EXT = (".pdf", ".docx", ".doc", ".odt", ".xlsx", ".xls", ".ods", ".pptx", ".zip")
KW = re.compile(r"須知|簡章|辦法|規範|申請|作業|計畫書|要點|公告|徵件|附件|說明|手冊|表單|格式")
DLHINT = re.compile(r"download|getfile|get-file|file\.download|filedownload|File_Download|Download\.ashx|DownloadFile|attach|/files?/|uploads|RelFile|eguploadpub", re.I)

def sha(b): return hashlib.sha256(b).hexdigest()

def fetch(url, log):
    """tiered: requests -> requests(verify=False) -> curl_cffi chrome. returns (status, content, ctype, tier)"""
    last = None
    for tier in ("requests", "requests_noverify", "curl_cffi"):
        try:
            if tier == "requests":
                r = requests.get(url, headers=H, timeout=40, allow_redirects=True)
            elif tier == "requests_noverify":
                r = requests.get(url, headers=H, timeout=40, allow_redirects=True, verify=False)
            else:
                r = creq.get(url, headers={"Accept-Language": H["Accept-Language"]}, impersonate="chrome", timeout=40, allow_redirects=True, verify=False)
            last = (r.status_code, r.content, r.headers.get("content-type", ""), tier, str(r.url))
            if r.status_code == 200 and len(r.content) > 200:
                return last
            log.append(f"{tier}:{r.status_code}:{len(r.content)}b")
        except Exception as e:
            log.append(f"{tier}:ERR:{type(e).__name__}:{str(e)[:120]}")
    return last or (None, b"", "", "failed", url)

def pw_render(url, log):
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(user_agent=UA, locale="zh-TW", ignore_https_errors=True)
            pg.goto(url, wait_until="networkidle", timeout=60000)
            pg.wait_for_timeout(2500)
            html = pg.content()
            b.close()
            return html
    except Exception as e:
        log.append(f"playwright:ERR:{str(e)[:150]}")
        return None

def html_text(html):
    s = BeautifulSoup(html, "lxml")
    for t in s(["script", "style", "noscript", "svg"]): t.decompose()
    main = s.find("main") or s.find(id=re.compile("content|main", re.I)) or s.body or s
    txt = main.get_text("\n", strip=True)
    full = (s.body or s).get_text("\n", strip=True)
    return full if len(full) > len(txt) * 1.0 and len(txt) < 300 else txt, s

def links(soup, base):
    out = []
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if href.startswith(("javascript", "mailto", "#", "tel:")): continue
        u = urllib.parse.urljoin(base, href)
        label = (a.get_text(" ", strip=True) or a.get("title") or "").strip()
        out.append((u, label))
    return out

def is_doc(u, label):
    path = urllib.parse.urlparse(u).path.lower()
    ql = urllib.parse.unquote(u).lower()
    if path.endswith(DOC_EXT) or any(ql.endswith(e) for e in DOC_EXT): return True
    if re.search(r"\.(pdf|docx?|odt|xlsx?|ods)\b", label.lower()): return True
    if re.search(r"/download/file/\d+|/get-file", u, re.I): return True
    if DLHINT.search(u) and (KW.search(label) or re.search(r"pdf|doc|odt|下載", label, re.I)): return True
    return False

def sniff(content, ctype, url):
    if content[:4] == b"%PDF": return "pdf"
    if content[:4] == b"PK\x03\x04":
        if b"word/" in content[:4000] or url.lower().endswith(".docx"): return "docx"
        if b"opendocument.text" in content[:200]: return "odt"
        if b"xl/" in content[:4000]: return "xlsx"
        if b"opendocument.spreadsheet" in content[:200]: return "ods"
        if b"ppt/" in content[:4000]: return "pptx"
        return "zip"
    if content[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        return "xls" if re.search(r"\.xls", url, re.I) else "doc"
    if "html" in ctype or content.lstrip()[:15].lower().startswith((b"<!doctype", b"<html")): return "html"
    return "bin"

def extract(path, kind, log):
    tmp = ROOT / "tmp"
    try:
        if kind == "pdf":
            t = subprocess.run(["pdftotext", "-layout", str(path), "-"], capture_output=True, timeout=120).stdout.decode("utf-8", "ignore")
            if len(re.sub(r"\s", "", t)) < 200:
                log.append(f"scanned_pdf:{path.name}")
                d = tmp / (path.stem + "_png"); d.mkdir(exist_ok=True)
                subprocess.run(["pdftoppm", "-png", "-r", "150", "-l", "15", str(path), str(d / "p")], timeout=300)
                parts = []
                for png in sorted(d.glob("*.png")):
                    o = subprocess.run(["tesseract", str(png), "-", "-l", "chi_tra+eng"], capture_output=True, timeout=180).stdout.decode("utf-8", "ignore")
                    parts.append(o)
                t = "[OCR]\n" + "\n".join(parts)
            return t
        if kind in ("docx", "pptx", "xlsx"):
            r = subprocess.run(["markitdown", str(path)], capture_output=True, timeout=120)
            if r.returncode == 0 and r.stdout.strip(): return r.stdout.decode("utf-8", "ignore")
            if kind == "docx":
                import docx
                d = docx.Document(str(path))
                parts = [p.text for p in d.paragraphs]
                for tb in d.tables:
                    for row in tb.rows: parts.append(" | ".join(c.text for c in row.cells))
                return "\n".join(parts)
        if kind in ("odt", "doc", "ods", "xls"):
            outd = tmp / ("so_" + path.stem); outd.mkdir(exist_ok=True)
            fmt = "txt:Text (encoded):UTF8" if kind in ("odt", "doc") else "csv"
            subprocess.run(["soffice", "--headless", f"-env:UserInstallation=file:///tmp/lo_{path.stem}", "--convert-to", fmt, "--outdir", str(outd), str(path)], capture_output=True, timeout=180)
            fs = list(outd.glob("*"))
            return fs[0].read_text("utf-8", "ignore") if fs else ""
    except Exception as e:
        log.append(f"extract:ERR:{path.name}:{e}")
    return ""

def crawl_program(p, extra_urls=()):
    pid = p["id"]; d = CACHE / pid; d.mkdir(parents=True, exist_ok=True)
    rep = {"id": pid, "title": p["title"], "status": p["status"], "pages": [], "docs": [], "log": []}
    seeds = []
    for u in [p.get("official_url"), p.get("apply_url"), *p.get("source_urls", []), *extra_urls]:
        if u and u not in seeds: seeds.append(u)
    docs_seen, n = set(), 0
    queue = [(u, 0) for u in seeds]
    pages_seen = set()
    while queue:
        url, depth = queue.pop(0)
        if url in pages_seen or url in docs_seen: continue
        pages_seen.add(url)
        log = []
        st, content, ctype, tier, final = fetch(url, log)
        kind = sniff(content, ctype or "", url) if content else None
        entry = {"url": url, "final_url": final, "status": st, "tier": tier, "kind": kind, "log": log, "depth": depth}
        if kind and kind != "html" and st == 200:
            # seed itself is a document
            docs_seen.add(url)
            n += 1; fn = d / f"D{n}.{kind}"; fn.write_bytes(content)
            txt = extract(fn, kind, log)
            (d / f"D{n}.txt").write_text(txt, "utf-8")
            rep["docs"].append({"doc": f"D{n}", "url": url, "label": "(seed)", "kind": kind, "sha256": sha(content), "chars": len(txt), "ocr": txt.startswith("[OCR]"), "log": log})
            continue
        html = content.decode("utf-8", "ignore") if content else ""
        if st == 200 and content:
            # charset fix
            try:
                enc = requests.utils.get_encodings_from_content(html[:3000])
                if enc and enc[0].lower() not in ("utf-8", "utf8"): html = content.decode(enc[0], "ignore")
            except Exception: pass
        txt, soup = html_text(html) if html else ("", None)
        if (not st or st != 200 or len(re.sub(r"\s", "", txt)) < 600 or "{{" in txt):
            r = pw_render(url, log)
            if r:
                t2, s2 = html_text(r)
                if len(t2) > len(txt): txt, soup, html = t2, s2, r; entry["tier"] = "playwright"
        n += 1; pg = f"D{n}"
        (d / f"{pg}.html").write_text(html, "utf-8"); (d / f"{pg}.txt").write_text(txt, "utf-8")
        entry.update({"doc": pg, "chars": len(txt)})
        rep["pages"].append(entry)
        if not soup: continue
        for u, label in links(soup, final or url):
            if is_doc(u, label):
                if u in docs_seen or len(docs_seen) >= 14: continue
                docs_seen.add(u)
                l2 = []
                st2, c2, ct2, t2, f2 = fetch(u, l2)
                if st2 != 200 or not c2:
                    rep["docs"].append({"url": u, "label": label, "status": st2, "log": l2, "failed": True}); continue
                k2 = sniff(c2, ct2 or "", u)
                if k2 == "html":
                    if depth == 0: queue.append((u, 1))
                    continue
                if len(c2) > 40_000_000: continue
                n += 1; fn = d / f"D{n}.{k2}"; fn.write_bytes(c2)
                t = extract(fn, k2, l2) if k2 not in ("zip", "bin") else ""
                (d / f"D{n}.txt").write_text(t, "utf-8")
                rep["docs"].append({"doc": f"D{n}", "url": u, "label": label, "kind": k2, "sha256": sha(c2), "chars": len(t), "ocr": t.startswith("[OCR]"), "log": l2, "from": pg})
            elif depth == 0 and KW.search(label) and len(label) < 60 and urllib.parse.urlparse(u).netloc == urllib.parse.urlparse(final or url).netloc and len(pages_seen) + len(queue) < 6 and re.search(r"須知|簡章|辦法|要點|申請|徵件|下載|附件|公告", label):
                queue.append((u, 1))
    (d / "report.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1), "utf-8")
    return rep

if __name__ == "__main__":
    progs = json.load(open("/workspace/tw-ai-subsidy-redesign/data/programs.json"))
    only = set(sys.argv[1:])
    todo = [p for p in progs if not only or p["id"] in only]
    def run(p):
        extra = [x["url"] for x in ((p.get("detail") or {}).get("documents") or [])]
        extra = json.load(open(ROOT / "extra_seeds.json")).get(p["id"], []) + extra
        try:
            r = crawl_program(p, extra)
            print(p["id"], "pages", len(r["pages"]), "docs", len([x for x in r["docs"] if not x.get("failed")]), flush=True)
        except Exception:
            print(p["id"], "CRASH", traceback.format_exc()[-300:], flush=True)
    with ThreadPoolExecutor(6) as ex: list(ex.map(run, todo))
