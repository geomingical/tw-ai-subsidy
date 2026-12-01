"""引文驗證：每個 evidence.quote（去空白後）必須是原文（去空白後）的子字串。
這是防 LLM 幻覺的硬關卡：對不上 → 欄位降為 low、進人工審核佇列。
用法：python -m extract.verify_quotes samples/extracted/*.json
"""
import json, pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent

def norm(t): return re.sub(r"[\s\u3000]+", "", t or "")

def verify(rec: dict, doc_texts: dict[str, str]) -> dict:
    cache = {k: norm(v) for k, v in doc_texts.items()}
    ok, missing = [], []
    for ev in rec.get("evidence", []):
        src = cache.get(ev["doc"])
        (ok if src is not None and norm(ev["quote"]) in src else missing).append(ev)
    return {"total": len(ok) + len(missing), "ok": len(ok), "missing": missing}

if __name__ == "__main__":
    allok = True
    for p in sys.argv[1:]:
        rec = json.loads(pathlib.Path(p).read_text(encoding="utf-8"))
        texts = {k: (ROOT / v).read_text(encoding="utf-8") for k, v in rec["_doc_files"].items()}
        rep = verify(rec, texts)
        allok &= not rep["missing"]
        print(f"{pathlib.Path(p).name}: {rep['ok']}/{rep['total']} 引文在原文中找到")
        for m in rep["missing"]: print("   ✗", m["field"], m["doc"], m["quote"][:60])
    sys.exit(0 if allok else 1)
