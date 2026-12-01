"""版本比對：
- field_diff：兩次抽取結果（JSON）逐欄位比較 → 產生 program_events（截止日延長、金額變更…）
- sentence_diff：須知全文以句（。；）為單位比較 → 給人看的改版摘要。
  直接用字元 diff 會被 PDF 換頁/頁首頁尾洗版（實測 smebiz 兩版字元 diff 幾乎全是版面雜訊），所以先正規化再按句比。
用法：python -m process.diff old.txt new.txt
"""
import json, re, sys

def norm(t): return re.sub(r"[\s\u3000]+", "", t or "")

def sentences(t):
    t = norm(t)
    t = re.sub(r"\d{1,3}提升商業服務業營運效能強化韌性計畫", "", t)  # 範例：去頁碼＋頁首（可依來源設定）
    return [s for s in re.split(r"(?<=[。；])", t) if len(s) > 8]

def sentence_diff(old, new):
    a, b = sentences(old), sentences(new)
    sa, sb = set(a), set(b)
    return {"removed": [s for s in a if s not in sb], "added": [s for s in b if s not in sa]}

EVENT_RULES = [
    ("application_period.closes_at", lambda o, n: "deadline_extended" if (o and n and n > o) else "deadline_changed"),
    ("funding.max_per_case_ntd", lambda o, n: "amount_changed"),
    ("funding.max_ratio_pct", lambda o, n: "ratio_changed"),
    ("eligibility.applicant_types", lambda o, n: "eligibility_changed"),
    ("eligibility.region", lambda o, n: "eligibility_changed"),
    ("how_to_apply.system_url", lambda o, n: "apply_channel_changed"),
]

def get(d, path):
    for k in path.split("."): d = (d or {}).get(k) if isinstance(d, dict) else None
    return d

def field_diff(old: dict, new: dict):
    ev = []
    for path, kind in EVENT_RULES:
        o, n = get(old, path), get(new, path)
        if o != n: ev.append({"field": path, "old": o, "new": n, "event_type": kind(o, n)})
    return ev

if __name__ == "__main__":
    o, n = open(sys.argv[1], encoding="utf-8").read(), open(sys.argv[2], encoding="utf-8").read()
    print(json.dumps(sentence_diff(o, n), ensure_ascii=False, indent=1))
