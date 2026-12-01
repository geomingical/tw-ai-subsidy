"""附件下載＋轉文字＋雜湊。PDF/DOCX/ODT/DOC 都轉成純文字給 extractor。
經驗：PDF 表格（補助上限、應備文件表）用 pdftotext 會亂序；同一份若有 DOCX/ODT 版本，**優先用 DOCX 解析表格**。
"""
import hashlib, pathlib, re, subprocess, tempfile, mimetypes
from .common import get

def sniff(b: bytes, ctype: str = "", name: str = "") -> str:
    if b[:4] == b"%PDF": return "pdf"
    if b[:2] == b"PK":
        if b"word/" in b[:4000]: return "docx"
        if b"opendocument.text" in b[:200]: return "odt"
        if b"opendocument.spreadsheet" in b[:200]: return "ods"
        if b"opendocument.presentation" in b[:200]: return "odp"
        if b"xl/" in b[:4000]: return "xlsx"
        return "zip"
    if b[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1": return "doc"
    m = re.search(r"\.(pdf|docx?|odt|ods|xlsx?)$", name or "", re.I)
    return m.group(1).lower() if m else (ctype.split("/")[-1] if ctype else "bin")

def to_text(path: pathlib.Path, kind: str) -> str:
    if kind == "pdf":
        return subprocess.run(["pdftotext", "-layout", str(path), "-"], capture_output=True, text=True, timeout=120).stdout
    if kind == "docx":
        import docx
        d = docx.Document(str(path))
        parts = [p.text for p in d.paragraphs]
        for t in d.tables:
            for row in t.rows:
                cells = []
                for c in row.cells:
                    tx = c.text.strip().replace("\n", " ")
                    if tx not in cells: cells.append(tx)
                parts.append(" | ".join(cells))
        return "\n".join(parts)
    if kind in ("odt", "doc"):
        with tempfile.TemporaryDirectory() as td:
            subprocess.run(["soffice", "--headless", "--convert-to", "docx", "--outdir", td, str(path)], capture_output=True, timeout=180)
            outs = list(pathlib.Path(td).glob("*.docx"))
            return to_text(outs[0], "docx") if outs else ""
    return ""

def download(url: str, dest_dir: pathlib.Path) -> dict:
    dest_dir.mkdir(parents=True, exist_ok=True)
    r = get(url, timeout=90)
    b = r.content
    cd = r.headers.get("content-disposition", "")
    fname = re.search(r"filename\*?=(?:UTF-8'')?\"?([^\";]+)", cd)
    name = fname.group(1) if fname else url.rsplit("/", 1)[-1][:80]
    from urllib.parse import unquote
    name = unquote(name)
    for enc in ("utf-8", "big5"):  # 有些站用 latin-1 傳 UTF-8 或 Big5 檔名（實測農業部為 Big5）
        try: name = name.encode("latin-1").decode(enc); break
        except Exception: continue
    kind = sniff(b, r.headers.get("content-type", ""), name)
    h = hashlib.sha256(b).hexdigest()
    p = dest_dir / f"{h[:16]}.{kind}"
    p.write_bytes(b)
    text = to_text(p, kind) if r.status_code == 200 else ""
    return {"url": url, "http": r.status_code, "filename": name, "kind": kind, "bytes": len(b), "sha256": h,
            "local_path": str(p), "text_chars": len(text), "text": text}
