"""選擇性 LLM 抽取。

沒有 OPENAI_API_KEY / ANTHROPIC_API_KEY，或 pipeline/inbox 沒有文字檔時，
直接成功結束，讓 GitHub Actions 仍能重算 data/*.json。
引文對不上原文的結果只寫進 pipeline/review，不覆蓋已驗證樣本。
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from extract.llm_extract import build_messages, call_llm, resolve_provider  # noqa: E402
from extract.verify_quotes import verify  # noqa: E402


def main() -> int:
    if resolve_provider() is None:
        print("略過 LLM 抽取：未設定 OPENAI_API_KEY 或 ANTHROPIC_API_KEY")
        return 0
    inbox = ROOT / "inbox"
    documents = sorted(inbox.glob("*.txt")) if inbox.exists() else []
    if not documents:
        print("略過 LLM 抽取：pipeline/inbox 沒有 .txt，既有樣本維持不變")
        return 0
    review = ROOT / "review"
    review.mkdir(parents=True, exist_ok=True)
    extracted = ROOT / "samples" / "extracted"
    failures = 0
    for path in documents:
        text = path.read_text(encoding="utf-8")
        try:
            result = call_llm(build_messages({"D1": text}))
            report = verify(result, {"D1": text})
        except Exception as error:  # noqa: BLE001 — 讓工作流程看到抽取失敗
            failures += 1
            print(f"抽取失敗 {path.name}: {type(error).__name__}: {error}")
            continue
        if report.get("missing"):
            destination = review / f"{path.stem}.json"
            destination.write_text(json.dumps({"result": result, "verify": report}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"引文未通過，不寫入清單：{destination}")
            continue
        destination = extracted / f"{path.stem}.json"
        destination.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"已寫入 {destination}")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
