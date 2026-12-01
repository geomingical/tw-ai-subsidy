"""規則式抽取（不用 LLM、零成本）：日期、金額、比例、Email、電話、網址、附件代號、截止語句。
用途：(1) 先填『容易的欄位』；(2) 當 LLM 結果的交叉檢查（LLM 說 900 萬，規則也要在原文找到 900萬）。
用法：python -m extract.rules <txt檔>
"""
import re, sys, json
sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.dirname(__file__)))
from fetchers.common import roc_to_iso

def norm(t: str) -> str:
    """去掉所有空白（PDF 會在中文字間插空白/換行），引文比對與規則都在這個版本上做。"""
    return re.sub(r"[\s\u3000]+", "", t or "")

DATE = r"(?:\d{2,3}|20\d{2})年\d{1,2}月\d{1,2}日(?:\([一二三四五六日]\)|（[一二三四五六日]）|\(星期.\)|（星期.）)?(?:(?:上午|下午)?\d{1,2}(?:時|:|：)\d{0,2}分?)?"
DEADLINE_PAT = re.compile(rf"(?:受理(?:申請)?(?:時間|期間)|申請(?:時間|期限|期間)|收件(?:時間|期間)?|截止)[：:]?[^。；]{{0,40}}?(?:至|迄|到|止)?[^。；]{{0,10}}?({DATE})[^。；]{{0,25}}")
UNTIL_PAT = re.compile(rf"(?:至|迄|前)({DATE})(?:止|截止|前)")
AMOUNT_PAT = re.compile(r"(?:補助|獎勵|輔導)(?:款|金額|經費)?[^。；]{0,25}?(?:上限|最高|以)[^。；]{0,15}?(?:新臺幣|新台幣)?(\d[\d,，.]*)\s*(億|萬|千)?元")
ANY_AMOUNT = re.compile(r"(?:新臺幣|新台幣)?(\d[\d,.]*)(萬|億|千)?元")
RATIO_PAT = re.compile(r"(?:不得(?:超過|逾)|以|上限為?|最高)[^。；]{0,30}?(\d{1,3})\s*[%％]")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
TEL = re.compile(r"(?:\(0\d{1,2}\)|0\d{1,2}-)\d{3,4}-?\d{3,4}(?:(?:#|＃|分機|轉)\s*\d{1,5})?|0800-?\d{3}-?\d{3}")
URL = re.compile(r"https?://[\w\-./?=&%#:~+]+")
ANNEX = re.compile(r"附(?:件|錄)\s*[A-Z一二三四五六七八九十\d]+[：:、]?[^\n，。；|]{2,30}")

def to_ntd(num: str, unit: str | None) -> int | None:
    try: v = float(num.replace(",", "").replace("，", ""))
    except ValueError: return None
    return int(v * {"億": 1e8, "萬": 1e4, "千": 1e3}.get(unit or "", 1))

def extract(text: str) -> dict:
    n = norm(text)
    dl = [m.group(0)[:120] for m in DEADLINE_PAT.finditer(n)][:5] + [m.group(0) for m in UNTIL_PAT.finditer(n)][:5]
    amounts = [{"quote": m.group(0)[:100], "ntd": to_ntd(m.group(1), m.group(2))} for m in AMOUNT_PAT.finditer(n)][:8]
    return {
        "deadline_candidates": [{"quote": q, "iso_date": roc_to_iso(q)} for q in dict.fromkeys(dl)],
        "amount_cap_candidates": amounts,
        "ratio_candidates": list(dict.fromkeys(m.group(0)[:80] for m in RATIO_PAT.finditer(n)))[:6],
        "emails": list(dict.fromkeys(EMAIL.findall(text)))[:10],
        "phones": list(dict.fromkeys(TEL.findall(n)))[:10],
        "urls": list(dict.fromkeys(u.rstrip(").，。") for u in URL.findall(n)))[:15],
        "annexes": list(dict.fromkeys(a.strip() for a in ANNEX.findall(text)))[:25],
    }

if __name__ == "__main__":
    print(json.dumps(extract(open(sys.argv[1], encoding="utf-8").read()), ensure_ascii=False, indent=1))
