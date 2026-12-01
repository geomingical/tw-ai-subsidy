import json, re, pathlib, unicodedata, copy, datetime
ROOT = pathlib.Path("/workspace/ai-subsidy/enrich"); CACHE = ROOT / "cache"; EX = ROOT / "extracted"
REPO = pathlib.Path("/workspace/tw-ai-subsidy-redesign"); OV = REPO / "pipeline/samples/enriched"; OV.mkdir(parents=True, exist_ok=True)
NOW = "2026-12-01T" + datetime.datetime.now().strftime("%H:%M") + "+08:00"
GROUPS = ["executing_org","application_period","funding","eligibility","how_to_apply","required_documents","review","timeline","contacts","status"]

def N(t): return re.sub(r"[\s\u3000]+", "", unicodedata.normalize("NFKC", t or ""))
def NP(t): return re.sub(r"[\s\u3000()（）\-－–—~#、,.:：轉分機ext]+", "", unicodedata.normalize("NFKC", t or "").lower())

def load_texts(pid):
    rep = json.loads((CACHE / pid / "report.json").read_text())
    texts, raws = {}, ""
    for f in (CACHE / pid).glob("D*.txt"): texts[f.stem] = f.read_text("utf-8", "ignore")
    for f in (CACHE / pid).glob("D*.html"): raws += f.read_text("utf-8", "ignore")
    return rep, texts, raws

D = "零一二三四五六七八九"
def cn(n):
    """Chinese numeral variants for 0<n<100000."""
    if n <= 0 or n >= 100000: return []
    units = [(10000,"萬"),(1000,"千"),(100,"百"),(10,"十")]
    out, zero, started = "", False, False
    for u, ch in units:
        q = n // u; n %= u
        if q: 
            if zero: out += "零"
            out += D[q] + ch; started = True; zero = False
        elif started: zero = True
    if n:
        if zero: out += "零"
        out += D[n]
    v = {out}
    if out.startswith("一十"): v.add(out[1:])
    for x in list(v):
        if x.startswith("二百") or x.startswith("二千"): v.add("兩" + x[1:])
    return list(v)

def money_forms(n):
    if n is None: return []
    f = [str(n), f"{n:,}"]
    w = n / 10000
    if w == int(w):
        w = int(w); f += [f"{w}萬", f"{w:,}萬"]
        if w % 10000 == 0: f += [f"{w//10000}億"]
    else: f += [f"{w:g}萬"]
    if n % 1000 == 0: f += [f"{n//1000}千元", f"{n//1000:,}千元"]
    if w == int(w): f += [c + "萬" for c in cn(int(w))]
    if n < 100000: f += [c + "元" for c in cn(n)]
    return [N(x) for x in f]

def date_found(d, allN):
    try: y, m, dd = map(int, d[:10].split("-"))
    except Exception: return False
    r = y - 1911
    pats = [rf"{y}[-/.年]0?{m}[-/.月]0?{dd}(?!\d)", rf"(?<!\d){r}[-/.年]0?{m}[-/.月]0?{dd}(?!\d)", rf"(?<!\d){r}0?{m}0?{dd}(?!\d)" if False else "$^"]
    pats.append(rf"(?<!\d)0?{m}/0?{dd}(?!\d)")
    pats.append(rf"(?<!\d)0?{m}月0?{dd}日")  # month-day only (year elsewhere)
    for cm in cn(m):
        for cd in cn(dd): pats.append(f"(?<![一二三四五六七八九十]){cm}月{cd}日")
    return any(re.search(p, allN) for p in pats)

def verify(p):
    pid = p["id"]; f = EX / f"{pid}.json"
    res = {"id": pid, "title": p["title"], "status_before": p["status"]}
    if not f.exists(): res["result"] = "no_extraction"; return res, None
    ex = json.loads(f.read_text())
    rep, texts, raws = load_texts(pid)
    res["pages"] = [{"url": x["url"], "status": x["status"], "tier": x["tier"], "chars": x.get("chars")} for x in rep["pages"]]
    res["docs"] = [{"doc": d.get("doc"), "url": d["url"], "label": d.get("label"), "kind": d.get("kind"), "chars": d.get("chars"), "ocr": d.get("ocr"), "failed": d.get("failed", False)} for d in rep["docs"]]
    if not ex.get("relevant") or ex.get("_no_source"):
        res["result"] = "not_relevant"; res["note"] = ex.get("relevance_note"); return res, None
    nt = {k: N(v) for k, v in texts.items()}; allN = "".join(nt.values()); allP = NP("".join(texts.values()) + raws)
    det = ex.get("detail") or {}; pr = ex.get("program") or {}
    ok_groups, bad_ev, good_ev = set(), [], []
    for ev in det.get("evidence", []) or []:
        q = N(ev.get("quote")); g = (ev.get("field") or "").split(".")[0]
        if len(q) < 6: bad_ev.append(ev); continue
        doc = ev.get("doc")
        if doc in nt and q in nt[doc]: good_ev.append(ev); ok_groups.add(g)
        else:
            hit = next((k for k, v in nt.items() if q in v), None)
            if hit: ev = dict(ev, doc=hit); good_ev.append(ev); ok_groups.add(g)
            else: bad_ev.append(ev)
    flags = list(det.get("review_flags") or [])
    dropped = []
    def drop(group, keys_prog=(), keys_det=()):
        for k in keys_prog:
            if pr.get(k) not in (None, [], False, ""): dropped.append(f"{group}:{k}")
            pr[k] = [] if isinstance(pr.get(k), list) else (False if isinstance(pr.get(k), bool) else None)
        for k in keys_det:
            if det.get(k): dropped.append(f"{group}:detail.{k}")
            det[k] = None
    if "executing_org" not in ok_groups and not (pr.get("executing_org") and N(pr["executing_org"]) in allN):
        drop("executing_org", ["executing_org"], ["executing_org"])
    if "application_period" not in ok_groups:
        drop("application_period", ["opens_on","closes_on","closes_at","deadline_text","deadline_precision","until_budget_exhausted"], ["deadline_basis","period_note"])
    if "funding" not in ok_groups:
        drop("funding", ["amount_text","amount_max_ntd","amount_ratio_pct","amount_unit","amount_payment","amount_tiers","self_funding_rule"])
    if "eligibility" not in ok_groups:
        if det.get("eligibility"): dropped.append("eligibility")
        det["eligibility"] = None; pr["eligibility_summary"] = None; pr["applicant_labels"] = []
    if "how_to_apply" not in ok_groups:
        if det.get("how_to_apply"): dropped.append("how_to_apply")
        det["how_to_apply"] = None; pr["apply_url"] = None
    for g in ("required_documents","contacts"):
        if g not in ok_groups and det.get(g): dropped.append(g); det[g] = []
    for g in ("review","timeline"):
        if g not in ok_groups and det.get(g): dropped.append(g); det[g] = None
    # literal checks
    if pr.get("amount_max_ntd") is not None and not any(x in allN for x in money_forms(pr["amount_max_ntd"])):
        flags.append(f"單案上限 {pr['amount_max_ntd']} 未在原文找到對應數字，已移除"); dropped.append("amount_max_ntd:literal"); pr["amount_max_ntd"] = None
    for t in pr.get("amount_tiers") or []:
        if t.get("max_ntd") is not None and not any(x in allN for x in money_forms(t["max_ntd"])):
            dropped.append(f"tier:{t.get('label')}:literal"); t["max_ntd"] = None
    if pr.get("amount_ratio_pct") is not None and not re.search(rf"{pr['amount_ratio_pct']:g}%|{'|'.join('百分之'+c for c in cn(int(pr['amount_ratio_pct']))) or 'NOPE'}|{'二分之一|1/2|半數' if pr['amount_ratio_pct']==50 else 'NOPE'}", allN):
        dropped.append("ratio:literal"); pr["amount_ratio_pct"] = None
    for k in ("opens_on","closes_on"):
        if pr.get(k) and not date_found(pr[k], allN):
            dropped.append(f"{k}:literal"); flags.append(f"{k}={pr[k]} 未能在原文逐字比對日期，已移除"); pr[k] = None
            if k == "closes_on": pr["closes_at"] = None
    if pr.get("closes_at") and not pr.get("closes_on"): pr["closes_at"] = None
    if pr.get("closes_at") and pr["closes_at"][:10] != pr.get("closes_on"): pr["closes_at"] = None
    if pr.get("closes_at"): pr["deadline_precision"] = "datetime"
    elif pr.get("closes_on"): pr["deadline_precision"] = "date"
    else: pr["deadline_precision"] = None
    def url_ok(u):
        if not u: return False
        uu = u.rstrip("/"); return uu in raws or uu in "".join(texts.values()) or uu.replace("https://","http://") in raws
    if pr.get("apply_url") and not url_ok(pr["apply_url"]): dropped.append("apply_url:literal"); pr["apply_url"] = None
    hta = det.get("how_to_apply")
    if hta and hta.get("system_url") and not url_ok(hta["system_url"]): dropped.append("system_url:literal"); hta["system_url"] = None
    cs = []
    for c in det.get("contacts") or []:
        if not isinstance(c, dict): continue
        def tel_ok(t):
            parts = re.split(r"分機|轉|#|ext|＃", t, maxsplit=1)
            main = NP(parts[0])
            if not main or main not in allP: return False
            if len(parts) > 1:
                return all(x in allP for x in re.findall(r"\d+", parts[1]))
            return True
        if c.get("tel") and not tel_ok(c["tel"]):
            # try each number segment
            segs = [s for s in re.split(r"[、,，;；/或]", c["tel"]) if NP(s) and tel_ok(s)]
            if segs: c["tel"] = "、".join(s.strip() for s in segs)
            else: dropped.append(f"tel:{c['tel']}"); c["tel"] = None
        if c.get("email") and NP(c["email"]) not in allP:
            dropped.append(f"email:{c['email']}"); c["email"] = None
        if c.get("org") or c.get("name") or c.get("tel") or c.get("email"): cs.append({k: c.get(k) for k in ("org","name","tel","email")})
    det["contacts"] = cs
    det["required_documents"] = [{"name": d["name"], "annex": d.get("annex"), "note": d.get("note")} for d in (det.get("required_documents") or []) if isinstance(d, dict) and d.get("name")]
    ok_main = [g for g in ("application_period","funding","eligibility","how_to_apply","required_documents","contacts") if g in ok_groups and (g not in ("required_documents","contacts") or det.get(g))]
    # documents list
    docmap = {d["doc"]: d for d in rep["docs"] if d.get("doc") and not d.get("failed")}
    titles = {x.get("doc"): x for x in (det.get("documents_used") or []) if isinstance(x, dict)}
    documents = []
    cited = {e2["doc"] for e2 in good_ev} | set(titles)
    for did, d in docmap.items():
        if d["kind"] in ("zip","bin","html"): continue
        if did not in cited: continue
        t = titles.get(did, {})
        title = t.get("title") or (d.get("label") if d.get("label") not in (None, "", "(seed)") else None) or pathlib.PurePosixPath(d["url"]).name
        documents.append({"title": title[:120], "url": d["url"], "kind": d["kind"], "sha256": d.get("sha256"), "doc_version": t.get("doc_version")})
    res["relevant_docs"] = sorted(cited)
    for d in res["docs"]:
        if d.get("ocr") and d.get("doc") in cited: flags.append(f"{d['doc']}（{(d.get('label') or '')[:30]}）為掃描圖檔 PDF，已以 OCR 讀取，請以原檔為準")
    conf = {k: v for k, v in (det.get("field_confidence") or {}).items() if k in ok_groups and v in ("high","medium","low")}
    elig = det.get("eligibility") or None
    def arr(x): return [str(i) for i in (x or []) if i]
    detail = None
    if len(ok_main) >= 2:
        e = elig or {}
        h = det.get("how_to_apply") or {}
        rv = det.get("review") or {}; tl = det.get("timeline") or {}
        detail = {
            "executing_org": det.get("executing_org") or pr.get("executing_org"),
            "eligibility": {"applicant_types": arr(e.get("applicant_types")), "registration": e.get("registration"), "sme_definition": e.get("sme_definition"), "establishment_age": e.get("establishment_age"), "region": arr(e.get("region")), "industries": arr(e.get("industries")), "consortium": e.get("consortium"), "financial": e.get("financial"), "exclusions": arr(e.get("exclusions")), "other": arr(e.get("other"))},
            "how_to_apply": {"channel": h.get("channel"), "system_url": h.get("system_url"), "submission_address": h.get("submission_address"), "steps": arr(h.get("steps")), "requires_certificate": h.get("requires_certificate")},
            "required_documents": det["required_documents"],
            "review": {"stages": arr(rv.get("stages")), "criteria": arr(rv.get("criteria"))},
            "timeline": {"execution_period": tl.get("execution_period"), "briefings": arr(tl.get("briefings"))},
            "contacts": det["contacts"],
            "documents": documents,
            "evidence": [{"field": e2["field"], "quote": e2["quote"], "doc": e2["doc"]} for e2 in good_ev],
            "field_confidence": conf,
            "review_flags": [str(x) for x in flags],
            "extracted_at": NOW,
            "deadline_basis": det.get("deadline_basis") if "application_period" in ok_groups else None,
            "period_note": det.get("period_note") if "application_period" in ok_groups else None,
        }
        for k in ("executing_org","deadline_basis","period_note"):
            if detail[k] is not None and not isinstance(detail[k], str): detail[k] = str(detail[k])
        for blk in ("eligibility","how_to_apply"):
            for k, v in detail[blk].items():
                if v is not None and not isinstance(v, (str, list)): detail[blk][k] = str(v)
    res.update({"result": "full" if detail else "partial", "verified_groups": sorted(ok_groups), "evidence_ok": len(good_ev), "evidence_bad": len(bad_ev), "bad_quotes": [(e.get("field"), (e.get("quote") or "")[:60]) for e in bad_ev], "dropped": dropped, "status_signal": ex.get("status_signal"), "relevance_note": ex.get("relevance_note")})
    return res, (pr, detail, rep, ok_groups)

def strv(x): return x if (x is None or isinstance(x, str)) else str(x)

STATUS_CHANGES = {k: "115年度已截止（2026-12-01 依官方須知／公告查核）" for k in ("p-5577d5f403","p-f60b212da8","p-9b7b2c865f","p-036840503c","p-1a08d5e521")}
MANUAL = {"p-ffa6c9ff3e": {"deadline_text": "116年度即將開放申請（CITD 官網 2026-11-20 預告，12月初辦說明會）；受理起訖日尚未公告"}}

def overlay(p, pr, detail, rep, ok):
    fields = {}
    def setf(k, v):
        if v in (None, [], ""): return
        fields[k] = v
    for k in ("executing_org","summary","eligibility_summary","amount_text","amount_unit","amount_payment","self_funding_rule","deadline_text","apply_url"):
        setf(k, strv(pr.get(k)))
    for k in ("applicant_labels","themes"):
        setf(k, [str(i) for i in (pr.get(k) or []) if i])
    if isinstance(pr.get("amount_max_ntd"), (int, float)): fields["amount_max_ntd"] = int(pr["amount_max_ntd"])
    if isinstance(pr.get("amount_ratio_pct"), (int, float)): fields["amount_ratio_pct"] = pr["amount_ratio_pct"]
    tiers = [{"label": str(t.get("label") or ""), "max_ntd": int(t["max_ntd"]) if isinstance(t.get("max_ntd"), (int, float)) else None, "unit": strv(t.get("unit")), "condition": strv(t.get("condition"))} for t in (pr.get("amount_tiers") or []) if isinstance(t, dict) and t.get("label")]
    if tiers: fields["amount_tiers"] = tiers
    if "application_period" in ok:
        for k in ("opens_on","closes_on","closes_at","deadline_precision"):
            if pr.get(k): fields[k] = pr[k]
        if pr.get("until_budget_exhausted") is True: fields["until_budget_exhausted"] = True
    urls = list(p["source_urls"])
    for x in rep["pages"]:
        if x.get("status") == 200 and x.get("chars", 0) > 150 and x["url"] not in urls and x["depth"] == 0: urls.append(x["url"])
    fields["source_urls"] = urls
    if p["id"] in STATUS_CHANGES:
        fields["intake"] = "closed"; fields["source_status"] = STATUS_CHANGES[p["id"]]
    fields.update(MANUAL.get(p["id"], {}))
    fields["last_verified"] = "2026-12-01"
    if detail:
        fields["detail_level"] = "full"; fields["detail"] = detail
        if not fields.get("executing_org") and detail.get("executing_org"): fields["executing_org"] = detail["executing_org"]
    return {"id": p["id"], "title": p["title"], "fields": fields}

if __name__ == "__main__":
    progs = json.load(open(ROOT / "programs_before.json"))
    report = []
    for p in progs:
        if p["detail_level"] == "full":
            r = {"id": p["id"], "title": p["title"], "status_before": p["status"], "result": "kept_existing_full"}
            try:
                rr = json.loads((CACHE / p["id"] / "report.json").read_text())
                r["pages"] = [{"url": x["url"], "status": x["status"], "tier": x["tier"], "chars": x.get("chars")} for x in rr["pages"]]
            except Exception: pass
            report.append(r); continue
        res, out = verify(p)
        report.append(res)
        if out:
            ov = overlay(p, *out)
            (OV / f"{p['id']}.json").write_text(json.dumps(ov, ensure_ascii=False, indent=1) + "\n")
        else:
            # crawled but nothing grounded; only stamp check date if any page fetched OK
            pass
    (ROOT / "verify_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
    from collections import Counter
    print(Counter(r["result"] for r in report))
