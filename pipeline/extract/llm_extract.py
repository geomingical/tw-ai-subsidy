"""LLM 結構化抽取（OpenAI 相容 API，Chat Completions + JSON schema）。
未設定 LLM_API_KEY 時只輸出組好的 prompt（--dry-run），方便檢查 token 量。

環境變數：LLM_BASE_URL（預設 https://api.openai.com/v1）、LLM_API_KEY、LLM_MODEL
用法：python -m extract.llm_extract --doc D1=docs/deeptech/須知.raw.txt --doc D2=docs/deeptech/中企署API公告.txt -o fetch-output/x.json
抽完會自動跑 verify_quotes；引文對不上的欄位會被降成 low 並加 review_flags。
"""
import argparse, json, os, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from extract.verify_quotes import verify

HERE = pathlib.Path(__file__).resolve().parent

def build_messages(docs: dict[str, str], max_chars=60000):
    sys_prompt = (HERE / "prompt.md").read_text(encoding="utf-8")
    schema = (HERE / "program_schema.json").read_text(encoding="utf-8")
    body = "\n".join(f'<doc id="{k}">\n{v[:max_chars]}\n</doc>' for k, v in docs.items())
    return [{"role": "system", "content": sys_prompt + "\n\nJSON Schema:\n" + schema},
            {"role": "user", "content": body}]

def resolve_provider() -> str | None:
    """OPENAI_API_KEY、LLM_API_KEY 或 ANTHROPIC_API_KEY。都沒有就回傳 None。"""
    forced = os.environ.get("LLM_PROVIDER", "").strip().lower()
    has_openai = bool(os.environ.get("OPENAI_API_KEY") or os.environ.get("LLM_API_KEY"))
    has_anthropic = bool(os.environ.get("ANTHROPIC_API_KEY"))
    if forced == "anthropic":
        return "anthropic" if has_anthropic else None
    if forced == "openai":
        return "openai" if has_openai else None
    if has_openai:
        return "openai"
    if has_anthropic:
        return "anthropic"
    return None


def call_llm(messages):
    import requests
    provider = resolve_provider()
    if provider == "anthropic":
        system = "\n\n".join(message["content"] for message in messages if message["role"] == "system")
        user_messages = [message for message in messages if message["role"] != "system"]
        response = requests.post(
            "https://api.anthropic.com/v1/messages",
            timeout=300,
            headers={
                "x-api-key": os.environ["ANTHROPIC_API_KEY"],
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-5"),
                "max_tokens": 8000,
                "temperature": 0,
                "system": system,
                "messages": user_messages,
            },
        )
        response.raise_for_status()
        return json.loads(response.json()["content"][0]["text"])
    base = os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    key = os.environ.get("OPENAI_API_KEY") or os.environ.get("LLM_API_KEY")
    response = requests.post(
        f"{base}/chat/completions",
        timeout=300,
        headers={"Authorization": f"Bearer {key}"},
        json={
            "model": os.environ.get("LLM_MODEL", "gpt-4.1-mini"),
            "messages": messages,
            "response_format": {"type": "json_object"},
            "temperature": 0,
        },
    )
    response.raise_for_status()
    return json.loads(response.json()["choices"][0]["message"]["content"])

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--doc", action="append", required=True); ap.add_argument("-o"); ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    docs = {d.split("=", 1)[0]: pathlib.Path(d.split("=", 1)[1]).read_text(encoding="utf-8") for d in a.doc}
    msgs = build_messages(docs)
    if a.dry_run or resolve_provider() is None:
        n = sum(len(m["content"]) for m in msgs)
        print(json.dumps({"dry_run": True, "chars": n, "approx_tokens_zh(1字≈1token)": n}, ensure_ascii=False)); sys.exit(0)
    res = call_llm(msgs)
    rep = verify(res, {k: v for k, v in docs.items()})
    for bad in rep["missing"]:
        res.setdefault("field_confidence", {})[bad["field"]] = "low"
        res.setdefault("review_flags", []).append(f"引文對不上原文：{bad['field']}")
    out = json.dumps(res, ensure_ascii=False, indent=1)
    pathlib.Path(a.o).write_text(out) if a.o else print(out)
