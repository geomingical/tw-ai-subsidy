import json, re, sys, pathlib, subprocess, traceback
from concurrent.futures import ThreadPoolExecutor
ROOT = pathlib.Path("/workspace/ai-subsidy/enrich")
CACHE = ROOT / "cache"; OUT = ROOT / "extracted"; OUT.mkdir(exist_ok=True)
TPL = (ROOT / "scripts/prompt_template.md").read_text()
PRIO = re.compile(r"須知|簡章|要點|辦法|作業|公告|徵件|說明|計畫")
LOW = re.compile(r"同意書|切結|迴避|簡報格式|操作說明|teams|印領|收據|核定名單|結果|名單", re.I)
PER_DOC, TOTAL = 45000, 160000

def build_docs(pid):
    rep = json.loads((CACHE / pid / "report.json").read_text())
    items = []
    for p in rep["pages"]:
        if p.get("doc") and p.get("chars", 0) > 50:
            items.append((0 if p["depth"] == 0 else 1, p["doc"], "公告頁", p["url"]))
    for d in rep["docs"]:
        if d.get("failed") or not d.get("chars"): continue
        lab = d.get("label", "")
        score = 2 if PRIO.search(lab) and not LOW.search(lab) else (4 if LOW.search(lab) else 3)
        if d.get("label") == "(seed)": score = 0
        items.append((score, d["doc"], f"{d['kind']}附件：{lab}", d["url"]))
    items.sort(key=lambda x: (x[0], int(x[1][1:])))
    out, total, used = [], 0, []
    seen_text = set()
    for _, doc, typ, url in items:
        t = (CACHE / pid / f"{doc}.txt").read_text("utf-8", "ignore")
        t = re.sub(r"[ \t\u3000]{3,}", "  ", t); t = re.sub(r"\n{3,}", "\n\n", t)
        key = re.sub(r"\s", "", t)[:3000]
        if key in seen_text: continue
        seen_text.add(key)
        t = t[:PER_DOC]
        if total + len(t) > TOTAL:
            t = t[: max(0, TOTAL - total)]
            if len(t) < 2000: break
        total += len(t); used.append(doc)
        out.append(f'<doc id="{doc}" type="{typ}" url="{url}">\n{t}\n</doc>')
    return "\n".join(out), used, rep

def run(p):
    pid = p["id"]; dst = OUT / f"{pid}.json"
    if dst.exists(): return pid, "cached"
    docs, used, rep = build_docs(pid)
    if not docs.strip():
        dst.write_text(json.dumps({"relevant": False, "relevance_note": "無可用原文", "_no_source": True}, ensure_ascii=False)); return pid, "nosource"
    keep = {k: p.get(k) for k in ("id","title","agency","level","county","status","intake","official_url","amount_text","deadline_text","closes_on","notes")}
    prompt = TPL.replace("{{PROGRAM}}", json.dumps(keep, ensure_ascii=False, indent=1)).replace("{{DOCS}}", docs)
    (ROOT / "tmp" / f"prompt_{pid}.md").write_text(prompt)
    for attempt in range(2):
        r = subprocess.run(["claude", "-p", "--output-format", "text"], input=prompt, capture_output=True, text=True, timeout=900, cwd="/tmp")
        s = r.stdout.strip()
        m = re.search(r"\{.*\}", s, re.S)
        if m:
            try:
                obj = json.loads(m.group(0)); obj["_docs_sent"] = used
                dst.write_text(json.dumps(obj, ensure_ascii=False, indent=1)); return pid, "ok"
            except Exception as e:
                err = str(e)
        else: err = s[-300:] + r.stderr[-300:]
    (ROOT / "tmp" / f"fail_{pid}.txt").write_text(s + "\n---\n" + r.stderr)
    return pid, "FAIL " + err[:200]

if __name__ == "__main__":
    progs = json.load(open("/workspace/tw-ai-subsidy-redesign/data/programs.json"))
    only = set(sys.argv[2:]); par = int(sys.argv[1])
    todo = [p for p in progs if p["detail_level"] == "basic" and (not only or p["id"] in only)]
    with ThreadPoolExecutor(par) as ex:
        for pid, st in ex.map(lambda p: (lambda: run(p))() if True else None, todo):
            print(pid, st, flush=True)
