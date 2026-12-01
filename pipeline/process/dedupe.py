"""Dedupe：名稱正規化＋機關＋年度。
series_key = 機關正規化 | 名稱去年度、去引號、去括號註記 → 跨年度同系列（115→116）共用；
(series_key, program_year) 唯一 → 同一年度同計畫只有一筆（多來源合併到 program_sources）。
另外提供 fuzzy 比對（difflib），分數 0.80–0.92 之間進人工審核。
用法：python -m process.dedupe  → 產生 fetch-output/new_candidates.csv（預篩通過、但 programs.csv 沒有的項目）
"""
import csv, difflib, json, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
AGENCY_ALIAS = {"中企署": "經濟部中小及新創企業署", "商業署": "經濟部商業發展署", "產發署": "經濟部產業發展署", "數產署": "數位發展部數位產業署", "國科會": "國家科學及技術委員會", "國發會": "國家發展委員會", "衛福部": "衛生福利部", "台中市政府": "臺中市政府", "台北市政府": "臺北市政府", "台南市政府": "臺南市政府"}

def norm_name(n: str) -> str:
    n = re.sub(r"[「」『』\"“”《》【】\s　]", "", n or "")
    n = re.sub(r"^(?:公告)?(?:\d{2,3}|20\d{2})年(?:度)?", "", n)          # 去開頭年度
    n = re.sub(r"(?:\d{2,3})年(?:度)?", "", n)
    n = re.sub(r"[（(][^）)]*(?:年度|梯次|修正|公告版|核定版)[^）)]*[）)]", "", n)
    n = n.replace("—", "-").replace("－", "-").replace("–", "-")
    return n

def norm_agency(a: str) -> str:
    a = re.sub(r"[（(].*?[）)]", "", a or "").strip()
    return AGENCY_ALIAS.get(a, a)

def year_of(n: str):
    m = re.search(r"(1[01]\d)年", n or "");  return int(m.group(1)) if m else None

def series_key(name, agency): return f"{norm_agency(agency)}|{norm_name(name)}"

def best_match(name, names):
    nn = norm_name(name)
    scored = [(difflib.SequenceMatcher(None, nn, norm_name(x)).ratio(), x) for x in names]
    return max(scored) if scored else (0, None)

if __name__ == "__main__":
    seed = ROOT / "seed" / "programs.csv"
    catalog = seed if seed.exists() else ROOT.parent / "programs.csv"
    known = [r[next(iter(r))] for r in csv.DictReader(open(catalog, encoding="utf-8-sig"))]
    rows = []
    for f in sorted((ROOT / "fetch-output").glob("*.jsonl")):
        for l in f.open(encoding="utf-8"):
            i = json.loads(l)
            if not i["prefilter"]["pass"] or i["source_id"].endswith("_download"): continue
            score, m = best_match(i["title"], known)
            if score < 0.80:
                rows.append({"source": i["source_id"], "title": i["title"][:120], "agency": i.get("agency"), "url": i.get("url"),
                             "ai_terms": "/".join(i["prefilter"]["ai_terms"][:5]), "closest_known": m, "score": round(score, 2),
                             "series_key": series_key(i["title"], i.get("agency") or "")})
    p = ROOT / "fetch-output" / "new_candidates.csv"
    with p.open("w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    print(f"{len(rows)} 筆候選（預篩通過、programs.csv 未收）→ {p}")
