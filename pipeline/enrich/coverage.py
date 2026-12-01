import json, sys
def groups(p, base_status=None):
    s = base_status or p["status"]
    return "active" if s in ("open","closing_soon","rolling") else ("upcoming" if s == "pending" else "closed")
def feats(p):
    d = p.get("detail") or {}
    e = d.get("eligibility") or {}; h = d.get("how_to_apply") or {}
    return {
        "資格條件(結構化)": bool(e.get("applicant_types") or e.get("exclusions") or e.get("registration")),
        "補助上限／比例": bool(p.get("amount_max_ntd") is not None or p.get("amount_ratio_pct") is not None or p.get("amount_tiers")),
        "截止／受理期間": bool(p.get("closes_on") or p.get("deadline_text")),
        "申請方式／步驟": bool(h.get("channel") or h.get("steps") or p.get("apply_url")),
        "應備文件": bool(d.get("required_documents")),
        "聯絡窗口": bool(d.get("contacts")),
        "官方附件連結": bool(d.get("documents")),
        "逐字引文佐證": bool(d.get("evidence")),
        "完整解析(detail)": p.get("detail_level") == "full",
    }
def table(path, status_from=None):
    ps = json.load(open(path)); base = {}
    if status_from: base = {x["id"]: x["status"] for x in json.load(open(status_from))}
    out = {}
    for g in ("active","upcoming","closed","all"):
        sel = [p for p in ps if g == "all" or groups(p, base.get(p["id"])) == g]
        c = {}
        for p in sel:
            for k, v in feats(p).items(): c[k] = c.get(k, 0) + int(v)
        out[g] = {"n": len(sel), **c}
    return out
if __name__ == "__main__":
    print(json.dumps(table(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None), ensure_ascii=False, indent=1))
