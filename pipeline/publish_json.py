"""把已查核的 CSV 與結構化樣本合併成網站用的 JSON。

輸出（皆在儲存庫根目錄 data/）：
  programs.json   計畫主檔。未知的金額、截止日、網址維持 null，不補造。
  coverage.json   中央二級機關、所屬機關、22 縣市、局處盤點、監測頻道。
  meta.json       筆數與狀態快照。內容沒變時沿用既有時間戳，避免排程空提交。

用法（從儲存庫根目錄）：
  python pipeline/publish_json.py
"""

from __future__ import annotations

import csv
import hashlib
import json
import re
import sys
from collections import OrderedDict
from datetime import datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
sys.path.insert(0, str(ROOT))

from process.dedupe import norm_name, series_key  # noqa: E402

TAIPEI = ZoneInfo("Asia/Taipei")
VERIFIED_ON = "2026-11-30"
ENRICHED_ON = "2026-12-01"  # 逐筆官方頁面＋附件爬取與引文驗證日
SEED = ROOT / "seed"
EXTRACTED = ROOT / "samples" / "extracted"
ENRICHED = ROOT / "samples" / "enriched"
DATA = REPO / "data"

SECOND_LEVEL = {
    "內政部",
    "外交部",
    "國防部",
    "財政部",
    "教育部",
    "法務部",
    "經濟部",
    "交通部",
    "勞動部",
    "農業部",
    "衛生福利部",
    "環境部",
    "文化部",
    "數位發展部",
    "運動部",
    "國家發展委員會",
    "國家科學及技術委員會",
    "大陸委員會",
    "金融監督管理委員會",
    "海洋委員會",
    "僑務委員會",
    "國軍退除役官兵輔導委員會",
    "原住民族委員會",
    "客家委員會",
    "行政院公共工程委員會",
    "行政院主計總處",
    "行政院人事行政總處",
    "中央銀行",
    "國立故宮博物院",
    "中央選舉委員會",
    "公平交易委員會",
    "國家通訊傳播委員會",
}

SAMPLE_RULES: list[tuple[str, str]] = [
    ("deeptech-cross-116", "深科技驅動中小企業跨域創新"),
    ("moa-smart-agri-2-116", "智慧農業2.0"),
    ("mohw-ltc-smart-116", "住宿式長照"),
    ("smebiz-single-shop", "單店導入"),
    ("taoyuan-smart-mfg-115", "桃園市中小企業智慧製造"),
]

CHANNELS = [
    {
        "id": "sme_api_resources",
        "name": "經濟部中小及新創企業署輔導資源",
        "kind": "JSON API",
        "url": "https://www.sme.gov.tw/api/v1/rest/datastore/0800056476",
        "cadence": "工作日定期",
        "note": "有資格摘要與窗口，截止日與金額多半不在欄位裡。",
    },
    {
        "id": "sme_api_news",
        "name": "經濟部中小及新創企業署業務消息",
        "kind": "JSON API",
        "url": "https://www.sme.gov.tw/api/v1/rest/datastore/2275",
        "cadence": "工作日定期",
        "note": "公告全文與附件。截止日需從內文判斷。",
    },
    {
        "id": "startup_funding",
        "name": "新創圓夢網找資金開放資料",
        "kind": "JSON 檔",
        "url": "https://startup.sme.gov.tw/home/upload/opendata/gov_funding_opendata.json",
        "cadence": "工作日定期",
        "note": "跨機關資金目錄。部分欄位是 HTML 片段，不是即時徵件 API。",
    },
    {
        "id": "gazette_rss",
        "name": "行政院公報 RSS",
        "kind": "RSS",
        "url": "https://gazette.nat.gov.tw/egFront/mRss.do?action=volRss&termType=2",
        "cadence": "工作日",
        "note": "部會正式公告。",
    },
    {
        "id": "gazette_daily",
        "name": "行政院公報每日開放資料",
        "kind": "XML",
        "url": "https://data.gov.tw/dataset/5959",
        "cadence": "工作日 19:10（台北時間，公報於 18:30 更新後）",
        "note": "每工作日 XML，另有 XML 加 PDF 壓縮檔。",
    },
    {
        "id": "datagov_catalog",
        "name": "政府資料開放平臺資料集目錄",
        "kind": "CSV",
        "url": "https://data.gov.tw/datasets/export/csv",
        "cadence": "每週",
        "note": "用來發現資料集，不能當成完整的補助徵件目錄。",
    },
    {
        "id": "datagov_meta",
        "name": "政府資料開放平臺詮釋資料",
        "kind": "JSON API",
        "url": "https://data.gov.tw/api/v2/rest/dataset/5959",
        "cadence": "每日",
        "note": "監看已知資料集是否更新。",
    },
    {
        "id": "law_moj",
        "name": "全國法規資料庫",
        "kind": "JSON ZIP",
        "url": "https://law.moj.gov.tw/api/ch/law/json",
        "cadence": "定期",
        "note": "補助辦法與作業要點整包，不是徵件時程。",
    },
    {
        "id": "nstc_rfp",
        "name": "國科會計畫徵求專區",
        "kind": "HTML",
        "url": "https://www.nstc.gov.tw/folksonomy/rfpList",
        "cadence": "工作日",
        "note": "學術主題式計畫。",
    },
    {
        "id": "digiplus",
        "name": "DIGITAL+ 計畫列表",
        "kind": "HTML",
        "url": "https://digiplus.adi.gov.tw/plan_table.html",
        "cadence": "每週",
        "note": "列表頁可能殘留舊年度。新案以行政院公報與數產署公告為準。",
    },
    {
        "id": "moa_news",
        "name": "農業部新聞專區",
        "kind": "HTML",
        "url": "https://www.moa.gov.tw/theme_list.php?theme=news&sub_theme=hot",
        "cadence": "工作日",
        "note": "智慧農業等徵件公告。",
    },
    {
        "id": "mohw_notice",
        "name": "衛生福利部補助公告",
        "kind": "HTML",
        "url": "https://www.mohw.gov.tw/lp-7407-1.html",
        "cadence": "工作日",
        "note": "研究補（捐）助與說明書 PDF。",
    },
    {
        "id": "moe_news",
        "name": "教育部新聞",
        "kind": "HTML",
        "url": "https://www.moe.gov.tw/News.aspx?n=4F8ED5441E33EA7B",
        "cadence": "每日",
        "note": "教育體系 AI 徵件。各司專網仍需另查。",
    },
    {
        "id": "ty_edb",
        "name": "桃園市政府經濟發展局最新消息",
        "kind": "HTML",
        "url": "https://edb.tycg.gov.tw/News.aspx?n=3749",
        "cadence": "工作日",
        "note": "地方產業補助公告。",
    },
    {
        "id": "ntpc_edb",
        "name": "新北市政府經濟發展局",
        "kind": "HTML",
        "url": "https://www.economic.ntpc.gov.tw/",
        "cadence": "每日",
        "note": "路徑名稱含 Api，內容仍是網頁。",
    },
    {
        "id": "taipei_siti",
        "name": "臺北市產業發展獎勵補助計畫",
        "kind": "HTML",
        "url": "https://industry-incentive.taipei/news",
        "cadence": "工作日",
        "note": "標題不一定寫出 AI，詳細頁需另看。",
    },
    {
        "id": "ndc_news",
        "name": "國家發展委員會",
        "kind": "HTML",
        "url": "https://www.ndc.gov.tw/",
        "cadence": "工作日",
        "note": "2026-11-30 直接抓取部分頁面回 403。目錄改靠找資金開放資料與公報。",
    },
    {
        "id": "sbir_cross_download",
        "name": "SBIR 跨域計畫下載專區",
        "kind": "HTML",
        "url": "https://sbir.sme.gov.tw/cross/download",
        "cadence": "每日",
        "note": "比對須知檔案雜湊。",
    },
    {
        "id": "smebiz_download",
        "name": "商業發展署下載專區",
        "kind": "HTML",
        "url": "https://www.smebiz.org.tw/download.php",
        "cadence": "每日",
        "note": "單店導入等須知改版時雜湊會變。",
    },
    {
        "id": "siti_download",
        "name": "臺北市 SITI 須知下載",
        "kind": "HTML",
        "url": "https://www.industry-incentive.taipei/download/7",
        "cadence": "每日",
        "note": "主題式研發須知。",
    },
]


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def clean(value: str | None) -> str | None:
    if value is None:
        return None
    text = re.sub(r"\s+", " ", value).strip()
    return text or None


def norm_url(url: str | None) -> str:
    if not url:
        return ""
    text = url.strip().rstrip("/")
    text = re.sub(r"^http://", "https://", text)
    return text


def clip(text: str | None, limit: int = 180) -> str | None:
    text = clean(text)
    if not text:
        return None
    if "。" in text:
        first = text.split("。", 1)[0] + "。"
        if 12 <= len(first) <= limit:
            return first
    if len(text) <= limit:
        return text
    return text[:limit].rstrip("，,；;、 ") + "…"


def classify_intake(status: str | None) -> str:
    text = (status or "").strip()
    if not text:
        return "pending"
    if text == "closed" or "已截止" in text or "已過受理" in text:
        return "closed"
    if any(token in text for token in ("常態", "循環", "常設申請", "持續媒合")):
        return "rolling"
    if text == "open" or "受理中" in text or "開始受理" in text:
        return "open"
    if "查核日為" in text and "截止" in text:
        return "open"
    return "pending"


def _iso_date(year: int, month: int, day: int) -> str:
    return f"{year:04d}-{month:02d}-{day:02d}"


def parse_deadline(raw: str | None) -> dict[str, object]:
    text = clean(raw)
    parsed: dict[str, object] = {
        "deadline_text": text,
        "closes_at": None,
        "closes_on": None,
        "opens_on": None,
        "until_budget_exhausted": bool(text and "用罄" in text),
        "deadline_precision": None,
    }
    if not text:
        return parsed
    if any(
        token in text
        for token in (
            "查核時尚未",
            "尚未在官網",
            "未抽出",
            "未從頁面",
            "未從靜態",
            "依各子計畫",
            "依各開班",
            "無單一截止日",
            "公告日起45",
            "約至",
            "前後",
        )
    ):
        return parsed

    ranged = re.search(
        r"(20\d{2})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*[至到]\s*(20\d{2})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?",
        text,
    )
    if ranged:
        parsed["opens_on"] = _iso_date(int(ranged.group(1)), int(ranged.group(2)), int(ranged.group(3)))
        year, month, day = int(ranged.group(7)), int(ranged.group(8)), int(ranged.group(9))
        hour, minute, second = ranged.group(10), ranged.group(11), ranged.group(12)
    else:
        found = re.search(
            r"(20\d{2})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?",
            text,
        )
        if not found:
            roc = re.search(
                r"(1[01]\d)[-/](\d{1,2})[-/](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?",
                text,
            )
            if not roc:
                return parsed
            year = int(roc.group(1)) + 1911
            month, day = int(roc.group(2)), int(roc.group(3))
            hour, minute, second = roc.group(4), roc.group(5), roc.group(6)
        else:
            year, month, day = int(found.group(1)), int(found.group(2)), int(found.group(3))
            hour, minute, second = found.group(4), found.group(5), found.group(6)

    parsed["closes_on"] = _iso_date(year, month, day)
    if hour is not None and minute is not None:
        sec = int(second) if second is not None else 0
        parsed["closes_at"] = (
            f"{year:04d}-{month:02d}-{day:02d}T{int(hour):02d}:{int(minute):02d}:{sec:02d}+08:00"
        )
        parsed["deadline_precision"] = "datetime"
    else:
        parsed["deadline_precision"] = "date"
    return parsed


def parse_open_from_status(status: str | None) -> str | None:
    match = re.search(r"申請期\s*(1[01]\d)[/.](\d{1,2})[/.](\d{1,2})", status or "")
    if not match:
        return None
    year = int(match.group(1)) + 1911
    return _iso_date(year, int(match.group(2)), int(match.group(3)))


def close_instant(program: dict, now: datetime | None = None) -> datetime | None:
    if program.get("closes_at"):
        return datetime.fromisoformat(str(program["closes_at"]))
    if program.get("closes_on"):
        year, month, day = (int(part) for part in str(program["closes_on"]).split("-"))
        return datetime(year, month, day, 23, 59, 59, tzinfo=TAIPEI)
    return None


def live_status(program: dict, now: datetime) -> str:
    if program["intake"] == "closed":
        return "closed"
    opens_on = program.get("opens_on")
    if opens_on:
        year, month, day = (int(part) for part in str(opens_on).split("-"))
        if now < datetime(year, month, day, 0, 0, 0, tzinfo=TAIPEI):
            return "pending"
    close_at = close_instant(program)
    if close_at is not None and now > close_at:
        return "closed"
    if close_at is not None:
        days = (close_at.astimezone(TAIPEI).date() - now.astimezone(TAIPEI).date()).days
        if 0 <= days <= 14:
            return "closing_soon"
    if program["intake"] == "rolling":
        return "rolling"
    if program["intake"] == "pending" and close_at is None:
        return "pending"
    if program["intake"] == "open" or close_at is not None:
        return "open"
    return "pending"


def audiences_for(title: str, notes: str, labels: list[str]) -> list[str]:
    """只在標題、申請對象或「對象：」子句出現時歸類，避免備註裡的否定句被算進去。"""
    title = title or ""
    notes = notes or ""
    label_text = " ".join(labels)
    object_bits = " ".join(re.findall(r"對象[:：為][^。]{0,80}", notes))
    focused = f"{title}\n{label_text}\n{object_bits}"
    found: list[str] = []

    def add(name: str) -> None:
        if name not in found:
            found.append(name)

    sme_blob = focused
    if "中小企業" in notes and "不是中小企業" not in notes and "非中小企業" not in notes:
        sme_blob += "\n" + notes
    if any(token in sme_blob for token in ("中小企業", "中小微", "小型企業", "SBIR", "店家", "商業服務業")):
        add("中小企業")
    if "新創" in focused:
        add("新創")
    if any(token in focused for token in ("教師", "中小學", "學門", "中心學校", "大專校院", "學校/教師", "法人/研究機構")):
        add("學研")
    if "學校" in title or "校院" in title:
        add("學研")
    if any(token in focused for token in ("青年", "個人", "在職勞工")) or "在職勞工" in notes or "每人" in notes:
        add("個人")
    if any(token in focused for token in ("醫療機構", "所屬醫院", "公部門")):
        add("公部門或醫療機構")
    return found


def strip_unverified(text: str) -> str:
    kept: list[str] = []
    for part in re.split(r"(?<=。)", text):
        if any(flag in part for flag in ("未核對", "未在官方", "二手文章", "不寫入", "不採用", "未從官方")):
            continue
        kept.append(part)
    return "".join(kept)


def single_cap_ntd(text: str | None) -> int | None:
    """只有一種已查核上限時才回傳數字。多個級距或未核對的數字維持 None。"""
    if not text:
        return None
    verified = strip_unverified(text)
    if re.search(r"\d+\s*萬\s*[至到～~]\s*\d+\s*萬", verified):
        return None
    values: list[int] = []
    pattern = re.compile(
        r"(?:上限|最高|不得超過|不超過|不高於)(?:[^0-9。；]{0,12})(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(萬|億)"
    )
    for match in pattern.finditer(verified):
        number = float(match.group(1).replace(",", ""))
        unit = 10000 if match.group(2) == "萬" else 100_000_000
        values.append(int(round(number * unit)))
    trailing = re.compile(r"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(萬|億)元?為上限")
    for match in trailing.finditer(verified):
        number = float(match.group(1).replace(",", ""))
        unit = 10000 if match.group(2) == "萬" else 100_000_000
        values.append(int(round(number * unit)))
    unique = sorted(set(values))
    if len(unique) != 1:
        return None
    return unique[0]


def ratio_pct(text: str | None) -> int | None:
    if not text:
        return None
    if re.search(r"總經費\s*50\s*%|50\s*%.{0,6}總經費|自籌\s*50\s*%|各\s*50\s*%|補助(?:比例)?(?:不得)?逾\s*50\s*%", text):
        return 50
    if re.search(r"不得逾總經費50%|不超過總經費50%|不逾總經費50%|不高於總經費50%", text.replace(" ", "")):
        return 50
    return None


def funding_type_of(title: str, notes: str) -> str | None:
    blob = f"{title} {notes}"
    if "投資" in title or "非補助" in notes:
        return "投資"
    if "補（捐）助" in blob or "補(捐)助" in blob:
        return "補(捐)助研究"
    if "獎勵" in title and "補助" not in title:
        return "獎勵"
    if "輔導" in title and "補助" not in title:
        return "輔導"
    if "補助" in blob or "SBIR" in blob:
        return "補助"
    return None


def ai_relevance_of(title: str, notes: str) -> str | None:
    if any(token in notes for token in ("酌予加分", "得予以加分", "加分")) and any(
        token in f"{title}{notes}" for token in ("AI", "人工智慧")
    ):
        if "AI" not in title and "人工智慧" not in title:
            return "AI為選項之一"
    if "AI" in title or "人工智慧" in title:
        return "AI為主題"
    return None


def themes_of(title: str, notes: str) -> list[str]:
    blob = f"{title} {notes}"
    catalog = ["智慧農業", "智慧製造", "生成式AI", "數位轉型", "長照", "人才培育", "新創", "智慧城市"]
    return [item for item in catalog if item in blob or (item == "生成式AI" and "生成式" in blob)]


def infer_county(title: str, agency: str) -> str | None:
    blob = f"{title} {agency}".replace("台", "臺")
    for name in (
        "臺北市",
        "新北市",
        "桃園市",
        "臺中市",
        "臺南市",
        "高雄市",
        "基隆市",
        "新竹市",
        "嘉義市",
        "新竹縣",
        "苗栗縣",
        "彰化縣",
        "南投縣",
        "雲林縣",
        "嘉義縣",
        "屏東縣",
        "宜蘭縣",
        "花蓮縣",
        "臺東縣",
        "澎湖縣",
        "金門縣",
        "連江縣",
    ):
        if name in blob:
            return name
    if "新北" in blob:
        return "新北市"
    return None


def fmt_ntd(amount: int) -> str:
    if amount % 100_000_000 == 0 and amount >= 100_000_000:
        return f"{amount // 100_000_000} 億元"
    if amount % 10000 == 0:
        wan = amount // 10000
        return f"{wan} 萬元"
    if amount % 1000 == 0 and amount > 10000:
        wan = amount / 10000
        text = f"{wan:.1f}".rstrip("0").rstrip(".")
        return f"{text} 萬元"
    return f"{amount:,} 元"


def amount_text_from_funding(funding: dict) -> str | None:
    tiers = funding.get("tiers") or []
    bits: list[str] = []
    if tiers:
        for tier in tiers:
            label = tier.get("label") or "類型"
            max_ntd = tier.get("max_ntd")
            unit = tier.get("unit") or "件"
            if isinstance(max_ntd, int):
                unit_label = unit if str(unit).startswith("每") else f"每{unit}"
                bits.append(f"{label}{unit_label}最高 {fmt_ntd(max_ntd)}")
            elif tier.get("condition"):
                bits.append(f"{label}：{tier['condition']}")
    elif isinstance(funding.get("max_per_case_ntd"), int):
        unit = funding.get("unit") or "每案"
        bits.append(f"{unit}最高新臺幣 {fmt_ntd(funding['max_per_case_ntd'])}")
    rule = str(funding.get("self_funding_rule") or "")
    ratio = funding.get("max_ratio_pct")
    if isinstance(ratio, (int, float)) and str(ratio) not in rule and f"{ratio:g}" not in rule:
        bits.append(f"補助不超過總經費 {ratio:g}%")
    if rule:
        bits.append(rule)
    return "；".join(bits) or None


def eligibility_line(eligibility: dict) -> str | None:
    parts: list[str] = []
    labels = eligibility.get("applicant_types") or []
    if labels:
        parts.append("對象：" + "、".join(labels))
    if eligibility.get("registration"):
        parts.append(str(eligibility["registration"]))
    exclusions = eligibility.get("exclusions") or []
    if exclusions:
        parts.append("排除：" + "、".join(str(item) for item in exclusions[:6]))
    return "。".join(parts) or None


def make_id(title: str, agency: str) -> str:
    digest = hashlib.sha256(series_key(title, agency).encode("utf-8")).hexdigest()[:10]
    return f"p-{digest}"


def sample_id_for(title: str) -> str | None:
    for sample_id, needle in SAMPLE_RULES:
        if needle in title:
            return sample_id
    return None


def empty_program() -> dict:
    return {
        "id": "",
        "title": "",
        "agency": "",
        "parent_agency": None,
        "executing_org": None,
        "level": "中央",
        "county": None,
        "bureau": None,
        "funding_type": None,
        "ai_relevance": None,
        "audiences": [],
        "applicant_labels": [],
        "themes": [],
        "summary": None,
        "eligibility_summary": None,
        "amount_text": None,
        "amount_max_ntd": None,
        "amount_ratio_pct": None,
        "amount_unit": None,
        "amount_payment": None,
        "amount_tiers": [],
        "self_funding_rule": None,
        "opens_on": None,
        "closes_on": None,
        "closes_at": None,
        "deadline_text": None,
        "deadline_precision": None,
        "until_budget_exhausted": False,
        "rolling_note": False,
        "intake": "pending",
        "source_status": None,
        "status": "pending",
        "official_url": None,
        "apply_url": None,
        "source_urls": [],
        "notes": None,
        "last_verified": VERIFIED_ON,
        "detail_level": "basic",
        "detail": None,
        "correction_notes": [],
        "origin": [],
    }


def program_from_central(row: dict[str, str]) -> dict:
    title = clean(row["name"]) or ""
    agency = clean(row["agency"]) or ""
    notes = clean(row.get("notes"))
    status = clean(row.get("status"))
    deadline = parse_deadline(row.get("deadline"))
    program = empty_program()
    program.update(
        {
            "id": sample_id_for(title) or make_id(title, agency),
            "title": title,
            "agency": agency,
            "level": "地方" if (row.get("agency_level") or "").startswith("地方") else "中央",
            "funding_type": funding_type_of(title, notes or ""),
            "ai_relevance": ai_relevance_of(title, notes or ""),
            "audiences": audiences_for(title, notes or "", []),
            "themes": themes_of(title, notes or ""),
            "eligibility_summary": clip(notes),
            "amount_text": None,
            "amount_max_ntd": single_cap_ntd(notes),
            "amount_ratio_pct": ratio_pct(notes),
            "opens_on": parse_open_from_status(status),
            "closes_on": deadline["closes_on"],
            "closes_at": deadline["closes_at"],
            "deadline_text": deadline["deadline_text"],
            "deadline_precision": deadline["deadline_precision"],
            "until_budget_exhausted": deadline["until_budget_exhausted"],
            "intake": classify_intake(status),
            "source_status": status,
            "official_url": clean(row.get("url")),
            "source_urls": [clean(row.get("url"))] if clean(row.get("url")) else [],
            "notes": notes,
            "origin": ["programs.csv"],
        }
    )
    if isinstance(program["amount_max_ntd"], int) and not program["amount_text"]:
        program["amount_text"] = f"上限 {fmt_ntd(program['amount_max_ntd'])}"
        if program["amount_ratio_pct"]:
            program["amount_text"] += f"，不超過總經費 {program['amount_ratio_pct']}%"
    elif program["amount_ratio_pct"] and not program["amount_text"]:
        program["amount_text"] = f"補助不超過總經費 {program['amount_ratio_pct']}%"
    return program


def bureau_agency(county: str, bureau: str) -> str:
    short = bureau.split("／", 1)[0].strip()
    short = re.sub(r"^（.*?）", "", short).strip()
    if county and county not in short and "經濟部" not in short:
        return f"{county}{short}"
    return short or county


def program_from_bureau(row: dict[str, str]) -> dict:
    county = clean(row.get("county")) or ""
    bureau = clean(row.get("bureau")) or ""
    title = clean(row.get("program_name")) or ""
    notes = clean(row.get("notes"))
    amount = clean(row.get("amount"))
    status = clean(row.get("status"))
    deadline = parse_deadline(row.get("deadline"))
    agency = bureau_agency(county, bureau)
    program = empty_program()
    program.update(
        {
            "id": sample_id_for(title) or make_id(title, agency),
            "title": title,
            "agency": agency,
            "parent_agency": f"{county}政府" if county else None,
            "level": "地方",
            "county": county,
            "bureau": bureau,
            "funding_type": funding_type_of(title, notes or ""),
            "ai_relevance": ai_relevance_of(title, notes or ""),
            "audiences": audiences_for(title, f"{notes or ''} {title}", []),
            "themes": themes_of(title, notes or ""),
            "eligibility_summary": clip(notes),
            "amount_text": amount,
            "amount_max_ntd": single_cap_ntd(amount),
            "amount_ratio_pct": ratio_pct(f"{amount or ''} {notes or ''}"),
            "closes_on": deadline["closes_on"],
            "closes_at": deadline["closes_at"],
            "deadline_text": deadline["deadline_text"],
            "deadline_precision": deadline["deadline_precision"],
            "until_budget_exhausted": deadline["until_budget_exhausted"],
            "intake": classify_intake(status),
            "source_status": status,
            "official_url": clean(row.get("url")),
            "source_urls": [clean(row.get("url"))] if clean(row.get("url")) else [],
            "notes": notes,
            "origin": ["local_bureaus_all.csv"],
        }
    )
    return program


def is_duplicate(candidate: dict, existing: dict) -> bool:
    """同一官方網址或正規化後同名才合併。

    各縣市地方型 SBIR 標題很像，但不能因為模糊比對被收成同一筆。
    縣市不同時一律視為不同計畫。
    """
    left = norm_url(candidate.get("official_url"))
    right = norm_url(existing.get("official_url"))
    if left and right and left == right:
        return True
    if norm_name(candidate["title"]) == norm_name(existing["title"]):
        return True
    candidate_county = candidate.get("county")
    existing_county = existing.get("county")
    if candidate_county and existing_county and candidate_county != existing_county:
        return False
    from difflib import SequenceMatcher

    score = SequenceMatcher(None, norm_name(candidate["title"]), norm_name(existing["title"])).ratio()
    return score >= 0.92


def load_enriched() -> dict[str, dict]:
    """官方頁面＋附件逐筆爬取後、經逐字引文驗證的補強欄位（依 id 對應）。"""
    out: dict[str, dict] = {}
    if not ENRICHED.exists():
        return out
    for path in sorted(ENRICHED.glob("*.json")):
        record = json.loads(path.read_text(encoding="utf-8"))
        out[record["id"]] = record
    return out


def overlay_enriched(program: dict, record: dict) -> None:
    for key, value in record["fields"].items():
        if key not in program:
            raise SystemExit(f"補強欄位不在 schema：{program['id']} {key}")
        program[key] = value
    if "enriched-crawl-2026-12-01" not in program["origin"]:
        program["origin"].append("enriched-crawl-2026-12-01")


def load_samples() -> dict[str, dict]:
    loaded: dict[str, dict] = {}
    for path in sorted(EXTRACTED.glob("*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        sample_key = sample_id_for(str(payload.get("name") or ""))
        if sample_key is None:
            print(f"略過無法對到既有計畫的樣本：{path.name}")
            continue
        payload["_sample_id"] = sample_key
        loaded[sample_key] = payload
    expected = {sample_id for sample_id, _needle in SAMPLE_RULES}
    missing = sorted(expected - set(loaded))
    if missing:
        raise SystemExit(f"缺少已驗證的結構化樣本：{missing}")
    return loaded


def detail_from_sample(sample: dict) -> dict:
    eligibility = sample.get("eligibility") or {}
    how = sample.get("how_to_apply") or {}
    return {
        "executing_org": sample.get("executing_org"),
        "eligibility": {
            "applicant_types": eligibility.get("applicant_types") or [],
            "registration": eligibility.get("registration"),
            "sme_definition": eligibility.get("sme_definition"),
            "establishment_age": eligibility.get("establishment_age"),
            "region": eligibility.get("region") or [],
            "industries": eligibility.get("industries") or [],
            "consortium": eligibility.get("consortium"),
            "financial": eligibility.get("financial"),
            "exclusions": eligibility.get("exclusions") or [],
            "other": eligibility.get("other") or [],
        },
        "how_to_apply": {
            "channel": how.get("channel"),
            "system_url": how.get("system_url"),
            "submission_address": how.get("submission_address"),
            "steps": how.get("steps") or [],
            "requires_certificate": how.get("requires_certificate"),
        },
        "required_documents": sample.get("required_documents") or [],
        "review": sample.get("review") or {"stages": [], "criteria": []},
        "timeline": sample.get("timeline") or {"execution_period": None, "briefings": []},
        "contacts": sample.get("contacts") or [],
        "documents": sample.get("documents") or [],
        "evidence": sample.get("evidence") or [],
        "field_confidence": sample.get("field_confidence") or {},
        "review_flags": sample.get("review_flags") or [],
        "extracted_at": sample.get("extracted_at"),
        "deadline_basis": (sample.get("application_period") or {}).get("deadline_basis"),
        "period_note": (sample.get("application_period") or {}).get("note"),
    }


def overlay_sample(program: dict, sample: dict) -> None:
    funding = sample.get("funding") or {}
    period = sample.get("application_period") or {}
    eligibility = sample.get("eligibility") or {}
    labels = list(eligibility.get("applicant_types") or [])
    program["detail_level"] = "full"
    program["title"] = sample.get("name") or program["title"]
    program["agency"] = sample.get("agency") or program["agency"]
    program["parent_agency"] = sample.get("parent_agency")
    program["executing_org"] = sample.get("executing_org")
    program["level"] = sample.get("level") or program["level"]
    if program["level"] == "地方" and not program.get("county"):
        regions = eligibility.get("region") or []
        if len(regions) == 1 and regions[0].endswith(("市", "縣")):
            program["county"] = regions[0]
    program["funding_type"] = sample.get("funding_type") or program["funding_type"]
    program["ai_relevance"] = sample.get("ai_relevance") or program["ai_relevance"]
    program["themes"] = sample.get("themes") or program["themes"]
    program["summary"] = sample.get("summary")
    program["applicant_labels"] = labels
    program["audiences"] = audiences_for(program["title"], program.get("notes") or "", labels)
    program["eligibility_summary"] = eligibility_line(eligibility) or program["eligibility_summary"]
    program["amount_max_ntd"] = funding.get("max_per_case_ntd")
    program["amount_ratio_pct"] = funding.get("max_ratio_pct")
    program["amount_unit"] = funding.get("unit")
    program["amount_payment"] = funding.get("payment")
    program["amount_tiers"] = funding.get("tiers") or []
    program["self_funding_rule"] = funding.get("self_funding_rule")
    program["amount_text"] = amount_text_from_funding(funding)
    if period.get("opens"):
        program["opens_on"] = str(period["opens"])[:10]
    if period.get("closes_at"):
        program["closes_at"] = period["closes_at"]
        program["closes_on"] = str(period["closes_at"])[:10]
        program["deadline_precision"] = "datetime"
    program["rolling_note"] = bool(period.get("rolling"))
    program["until_budget_exhausted"] = bool(period.get("until_budget_exhausted")) or program["until_budget_exhausted"]
    if period.get("note") and not program.get("deadline_text"):
        program["deadline_text"] = period["note"]
    how = sample.get("how_to_apply") or {}
    program["apply_url"] = how.get("system_url")
    urls = []
    for url in (sample.get("source_urls") or []) + program.get("source_urls", []):
        if url and url not in urls:
            urls.append(url)
    program["source_urls"] = urls
    if urls and not program.get("official_url"):
        program["official_url"] = urls[0]
    program["detail"] = detail_from_sample(sample)
    if "samples" not in program["origin"]:
        program["origin"].append("samples/extracted")


def apply_corrections(program: dict) -> None:
    title = program["title"]
    if "住宿式長照" in title:
        program["audiences"] = ["公部門或醫療機構"]
        program["applicant_labels"] = ["醫療機構(限所屬)"]
        program["eligibility_summary"] = "僅限衛生福利部所屬醫療機構。一般公司、民間機構或非所屬醫院不能申請。"
        note = "已依徵求說明書修正：申請資格嚴格限於衛生福利部所屬醫療機構，不是一般企業補助。"
        if note not in program["correction_notes"]:
            program["correction_notes"].append(note)
        if program.get("detail"):
            program["detail"]["eligibility"]["applicant_types"] = ["醫療機構(限所屬)"]
    if "智慧農業2.0" in title:
        program["amount_max_ntd"] = None
        program["amount_ratio_pct"] = 50
        program["amount_unit"] = "每場域"
        program["self_funding_rule"] = "補助不超過總經費 50%，且申請輔導經費須小於自籌款"
        program["amount_tiers"] = [
            {
                "label": "單一技術導入型",
                "max_ntd": 50000,
                "unit": "每場域",
                "condition": "申請人限技服業者；每項計畫至少導入 5 個場域",
            },
            {
                "label": "多元技術套組型",
                "max_ntd": 500000,
                "unit": "每場域",
                "condition": "串接 3 項以上農業部智慧農業技術；至少 3 個場域",
            },
            {
                "label": "多元整廠擴散型",
                "max_ntd": 1000000,
                "unit": "每場域",
                "condition": "串接 2 項以上且涵蓋資料蒐集、自動控制及決策應用；至少 1 個場域",
            },
        ]
        program["amount_text"] = amount_text_from_funding(
            {
                "tiers": program["amount_tiers"],
                "max_ratio_pct": 50,
                "self_funding_rule": program["self_funding_rule"],
            }
        )
        note = "已依申請作業手冊修正：每場域上限依類型為 5 萬、50 萬、100 萬元；補助不超過總經費 50%，且須小於自籌款。"
        if note not in program["correction_notes"]:
            program["correction_notes"].append(note)
    if "單店導入" in title:
        note = "已反映 115 年 10 月修正版申請須知：相較 115 年 5 月公告版，已移除扣繳憑單條款。"
        if note not in program["correction_notes"]:
            program["correction_notes"].append(note)
        if program.get("detail"):
            program["detail"]["required_documents"] = [
                item
                for item in program["detail"]["required_documents"]
                if "扣繳憑單" not in str(item.get("name", ""))
            ]
            flags = program["detail"]["review_flags"]
            if note not in flags:
                flags.append(note)


def coverage_record(row: dict[str, str]) -> dict:
    return {
        "agency": row["agency"],
        "level": row["level"],
        "has_ai_program": row["has_ai_program"],
        "programs_count": int(row["programs_count"] or 0),
        "data_channel": row.get("data_channel") or "",
        "source_url": row.get("source_url") or None,
        "notes": row.get("notes") or "",
    }


def build_coverage(rows: list[dict[str, str]], programs: list[dict], bureau_rows: list[dict[str, str]]) -> dict:
    central = []
    subagencies = []
    other = []
    local = []
    operators = []
    for row in rows:
        item = coverage_record(row)
        level = row["level"]
        if level == "地方":
            local.append(item)
        elif level.startswith("準政府"):
            operators.append(item)
        elif row["agency"] in SECOND_LEVEL:
            central.append(item)
        elif "非行政院" in level or row["agency"] == "中央研究院":
            other.append(item)
        else:
            subagencies.append(item)

    by_county: OrderedDict[str, dict] = OrderedDict()
    counts = {"yes": 0, "no": 0, "unclear": 0}
    for row in bureau_rows:
        county = row["county"]
        flag = row["has_ai_program"]
        bucket = by_county.setdefault(
            county,
            {"county": county, "checked": 0, "yes": 0, "no": 0, "unclear": 0, "yes_programs": []},
        )
        bucket["checked"] += 1
        if flag in counts:
            counts[flag] += 1
            bucket[flag] += 1
        if flag == "yes" and row.get("program_name"):
            title = clean(row["program_name"]) or ""
            candidate = {
                "title": title,
                "official_url": row.get("url"),
                "county": county,
            }
            match = next((program for program in programs if is_duplicate(candidate, program)), None)
            bucket["yes_programs"].append(
                {
                    "name": title,
                    "bureau": row.get("bureau") or "",
                    "program_id": match["id"] if match else None,
                }
            )

    return {
        "verified_at": VERIFIED_ON,
        "central_second_level": central,
        "central_subagencies": subagencies,
        "other_bodies": other,
        "local_governments": local,
        "operators": operators,
        "bureau_summary": {
            "rows": len(bureau_rows),
            "yes": counts["yes"],
            "no": counts["no"],
            "unclear": counts["unclear"],
            "by_county": list(by_county.values()),
        },
        "channels": CHANNELS,
    }


def stamp_status(programs: list[dict], now: datetime) -> None:
    for program in programs:
        program["status"] = live_status(program, now)


def content_hash(programs: list[dict]) -> str:
    cloned = []
    for program in programs:
        item = dict(program)
        item.pop("status", None)
        cloned.append(item)
    blob = json.dumps(cloned, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def build_meta(programs: list[dict], coverage: dict, now: datetime, digest: str) -> dict:
    statuses = [program["status"] for program in programs]
    accepting = sum(status in ("open", "closing_soon", "rolling") for status in statuses)
    return {
        "last_updated": now.date().isoformat(),
        "last_verified": ENRICHED_ON,
        "status_as_of": now.isoformat(timespec="minutes"),
        "timezone": "Asia/Taipei",
        "total": len(programs),
        "open_count": accepting,
        "by_status": {
            "open": statuses.count("open"),
            "closing_soon": statuses.count("closing_soon"),
            "rolling": statuses.count("rolling"),
            "closed": statuses.count("closed"),
            "pending": statuses.count("pending"),
        },
        "central_programs": sum(program["level"] == "中央" for program in programs),
        "local_programs": sum(program["level"] == "地方" for program in programs),
        "full_detail_count": sum(program["detail_level"] == "full" for program in programs),
        "central_second_level_agencies": len(coverage["central_second_level"]),
        "local_governments": len(coverage["local_governments"]),
        "bureau_rows": coverage["bureau_summary"]["rows"],
        "bureau_yes": coverage["bureau_summary"]["yes"],
        "bureau_unclear": coverage["bureau_summary"]["unclear"],
        "content_hash": digest,
        "open_count_definition": "開放中、即將截止與常態受理合計，依 status_as_of 的台北時間即時計算。",
    }


def preserve_meta_clock(meta: dict, path: Path) -> dict:
    if not path.exists():
        return meta
    previous = json.loads(path.read_text(encoding="utf-8"))
    watched = (
        "total",
        "open_count",
        "by_status",
        "central_programs",
        "local_programs",
        "full_detail_count",
        "content_hash",
        "bureau_yes",
        "bureau_unclear",
    )
    if all(previous.get(key) == meta.get(key) for key in watched):
        meta["last_updated"] = previous.get("last_updated", meta["last_updated"])
        meta["status_as_of"] = previous.get("status_as_of", meta["status_as_of"])
    return meta


def dump_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    path.write_text(text, encoding="utf-8")


def validate(programs: list[dict], coverage: dict) -> None:
    ids = [program["id"] for program in programs]
    if len(ids) != len(set(ids)):
        raise SystemExit("計畫 id 重複")
    titles = [program["title"] for program in programs]
    if len(titles) != len(set(titles)):
        raise SystemExit("計畫名稱重複")
    full = [program for program in programs if program["detail_level"] == "full"]
    if len(full) < 5:
        raise SystemExit(f"完整解析至少應有 5 筆，實際 {len(full)}")
    mohw = next(program for program in programs if "住宿式長照" in program["title"])
    if mohw["audiences"] != ["公部門或醫療機構"]:
        raise SystemExit("衛福部長照案適用對象修正失敗")
    if "衛生福利部所屬醫療機構" not in (mohw["eligibility_summary"] or ""):
        raise SystemExit("衛福部長照案資格摘要未修正")
    if any("一般企業可以" in (mohw["eligibility_summary"] or "") for _ in [0]):
        raise SystemExit("衛福部長照案資格摘要矛盾")
    moa = next(program for program in programs if "智慧農業2.0" in program["title"])
    tier_amounts = [tier["max_ntd"] for tier in moa["amount_tiers"]]
    if tier_amounts != [50000, 500000, 1000000]:
        raise SystemExit(f"農業部級距不正確：{tier_amounts}")
    if moa["amount_ratio_pct"] != 50 or "自籌" not in (moa["self_funding_rule"] or ""):
        raise SystemExit("農業部比例或自籌規則不正確")
    shop = next(program for program in programs if "單店導入" in program["title"])
    if not any("10 月" in note or "10月" in note for note in shop["correction_notes"]):
        raise SystemExit("商業署單店導入未標示 10 月修正")
    if shop.get("detail"):
        names = " ".join(item.get("name", "") for item in shop["detail"]["required_documents"])
        if "扣繳憑單" in names:
            raise SystemExit("單店導入仍列出扣繳憑單")
    if len(coverage["central_second_level"]) != 32:
        raise SystemExit(f"中央二級機關應為 32，實際 {len(coverage['central_second_level'])}")
    if len(coverage["local_governments"]) != 22:
        raise SystemExit(f"地方政府應為 22，實際 {len(coverage['local_governments'])}")
    summary = coverage["bureau_summary"]
    if summary["rows"] != 360 or summary["yes"] != 31 or summary["unclear"] != 13:
        raise SystemExit(f"局處統計不符：{summary['rows']} / yes {summary['yes']} / unclear {summary['unclear']}")
    for program in programs:
        url = program.get("official_url")
        if url is not None and not str(url).startswith("http"):
            raise SystemExit(f"網址不合法：{program['title']}")
        for key in ("amount_max_ntd", "closes_at", "official_url"):
            if program.get(key) == "":
                raise SystemExit(f"空字串應為 null：{program['title']} {key}")
    linked = [
        item["program_id"]
        for county in summary["by_county"]
        for item in county["yes_programs"]
    ]
    if any(item is None for item in linked):
        missing = [
            item["name"]
            for county in summary["by_county"]
            for item in county["yes_programs"]
            if item["program_id"] is None
        ]
        raise SystemExit(f"局處 yes 計畫沒有對到目錄：{missing}")


def build(now: datetime | None = None) -> tuple[list[dict], dict, dict]:
    moment = now or datetime.now(TAIPEI)
    central_rows = read_csv(SEED / "programs.csv")
    bureau_rows = read_csv(SEED / "local_bureaus_all.csv")
    coverage_rows = read_csv(SEED / "coverage.csv")
    programs = [program_from_central(row) for row in central_rows]
    added = 0
    skipped = []
    for row in bureau_rows:
        if row.get("has_ai_program") != "yes":
            continue
        if not clean(row.get("program_name")):
            continue
        candidate = program_from_bureau(row)
        if any(is_duplicate(candidate, program) for program in programs):
            skipped.append(candidate["title"])
            continue
        programs.append(candidate)
        added += 1
    samples = load_samples()
    used = set()
    for program in programs:
        sample_key = sample_id_for(program["title"])
        if sample_key and sample_key in samples:
            overlay_sample(program, samples[sample_key])
            program["id"] = sample_key
            used.add(sample_key)
        apply_corrections(program)
        if program["level"] == "地方" and not program.get("county"):
            program["county"] = infer_county(program["title"], program["agency"])
    enriched = load_enriched()
    by_id = {program["id"]: program for program in programs}
    for key, record in enriched.items():
        if key not in by_id:
            raise SystemExit(f"補強紀錄沒有對到計畫：{key}")
        if by_id[key]["detail_level"] == "full" and key in samples:
            raise SystemExit(f"已人工校正的完整樣本不可被補強覆蓋：{key}")
        overlay_enriched(by_id[key], record)
    missing_samples = sorted(set(samples) - used)
    if missing_samples:
        raise SystemExit(f"樣本沒有對到計畫：{missing_samples}")
    stamp_status(programs, moment)
    coverage = build_coverage(coverage_rows, programs, bureau_rows)
    digest = content_hash(programs)
    meta = build_meta(programs, coverage, moment, digest)
    validate(programs, coverage)
    print(f"中央 CSV {len(central_rows)} 筆；局處新增 {added} 筆；略過重複 {len(skipped)} 筆")
    for title in skipped:
        print(f"  重複：{title}")
    print(
        f"合計 {meta['total']} 筆；開放申請（含即將截止、常態）{meta['open_count']}；"
        f"狀態 {meta['by_status']}"
    )
    return programs, coverage, meta


def main() -> None:
    programs, coverage, meta = build()
    meta = preserve_meta_clock(meta, DATA / "meta.json")
    dump_json(DATA / "programs.json", programs)
    dump_json(DATA / "coverage.json", coverage)
    dump_json(DATA / "meta.json", meta)
    print(f"寫入 {DATA / 'programs.json'}")


if __name__ == "__main__":
    main()
