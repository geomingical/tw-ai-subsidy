import Link from "next/link";
import type { ReactNode } from "react";

function safeHref(href: string): string | null {
  if (href.startsWith("/programs/")) {
    const id = href.slice("/programs/".length).split(/[?#]/)[0] ?? "";
    if (/^[a-z0-9-]+$/.test(id)) {
      return `/programs/${id}`;
    }
    return null;
  }
  if (href.startsWith("https://") || href.startsWith("http://")) {
    return href;
  }
  return null;
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "連結";
  }
}

function external(href: string, label: ReactNode, key: string): ReactNode {
  return (
    <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="md-link">
      {label}
    </a>
  );
}

// [label](url) | **bold** | *italic* | bare https URL
const INLINE = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|(?<![*\w])\*([^*\n]+)\*(?!\*)|(https?:\/\/[^\s<>（）)\]]+)/g;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = new RegExp(INLINE.source, "g");
  let cursor = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) {
      nodes.push(text.slice(cursor, match.index));
    }
    const key = `${keyPrefix}-${index}`;
    if (match[1] && match[2]) {
      const href = safeHref(match[2]);
      const label = renderInline(match[1], `${key}l`);
      if (href?.startsWith("/")) {
        nodes.push(
          <Link key={key} href={href} className="md-link">
            {label}
          </Link>,
        );
      } else if (href) {
        nodes.push(external(href, label, key));
      } else {
        nodes.push(<span key={key}>{label}</span>);
      }
    } else if (match[3]) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate">
          {renderInline(match[3], `${key}b`)}
        </strong>,
      );
    } else if (match[4]) {
      nodes.push(
        <em key={key} className="not-italic text-muted">
          {match[4]}
        </em>,
      );
    } else if (match[5]) {
      const url = match[5].replace(/[。，、；.,;]+$/, "");
      nodes.push(external(url, hostLabel(url), key));
      const rest = match[5].slice(url.length);
      if (rest) {
        nodes.push(rest);
      }
    }
    cursor = match.index + match[0].length;
    index += 1;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

type Item = { text: string; children: string[] };
type Block =
  | { kind: "heading"; text: string }
  | { kind: "list"; ordered: boolean; items: Item[] }
  | { kind: "para"; lines: string[] }
  | { kind: "rule" };

const BULLET = /^(\s*)(?:[-*・•]|\d+[.)、])\s+(.*)$/;

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replaceAll("\r\n", "\n").trim().split("\n");
  let para: string[] = [];
  let list: { ordered: boolean; items: Item[] } | null = null;

  const flushPara = () => {
    if (para.length) blocks.push({ kind: "para", lines: para });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ kind: "list", ...list });
    list = null;
  };

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      flushList();
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushPara();
      flushList();
      blocks.push({ kind: "rule" });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(trimmed);
    const boldOnly = /^\*\*([^*]+)\*\*[:：]?$/.exec(trimmed);
    if (heading || (boldOnly && !list)) {
      flushPara();
      flushList();
      blocks.push({ kind: "heading", text: (heading ? heading[1] : boldOnly![1]).replace(/\*\*/g, "") });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) {
      flushPara();
      const indent = (bullet[1] ?? "").replace(/\t/g, "  ").length;
      const body = bullet[2] ?? "";
      const ordered = /^\s*\d/.test(line);
      if (list && indent >= 2 && list.items.length) {
        list.items[list.items.length - 1]!.children.push(body);
      } else {
        if (!list) list = { ordered, items: [] };
        list.items.push({ text: body, children: [] });
      }
      continue;
    }
    if (list && /^\s{2,}/.test(line) && list.items.length) {
      list.items[list.items.length - 1]!.children.push(trimmed);
      continue;
    }
    flushList();
    para.push(trimmed);
  }
  flushPara();
  flushList();
  return blocks;
}

// split " | " / "｜" chained fields into separate sub-lines
function splitFields(text: string): string[] {
  const parts = text.split(/\s+[|｜]\s+|｜/).map((part) => part.trim()).filter(Boolean);
  return parts.length >= 3 ? parts : [text];
}

// a program heading line: starts with a bold or plain internal link
function isTitle(lines: string[]): boolean {
  return lines.length === 1 && /^(\*\*)?\[[^\]]+\]\(\/programs\//.test(lines[0] ?? "");
}

export function Markdown({ text }: { text: string }) {
  const blocks = parse(text);
  return (
    <div className="md text-[14px] leading-[1.75] text-ink">
      {blocks.map((block, b) => {
        if (block.kind === "heading") {
          return (
            <h3 key={b} className="md-h">
              {renderInline(block.text, `h${b}`)}
            </h3>
          );
        }
        if (block.kind === "rule") {
          return <hr key={b} className="my-3 border-0 border-t border-[#E5DDD0]" />;
        }
        if (block.kind === "list") {
          const Tag = block.ordered ? "ol" : "ul";
          const prev = blocks[b - 1];
          const meta = prev?.kind === "para" && isTitle(prev.lines);
          return (
            <Tag key={b} className={`md-list ${meta ? "md-meta" : ""} ${block.ordered ? "md-ol" : ""}`}>
              {block.items.map((item, i) => {
                const fields = splitFields(item.text);
                const children = [...fields.slice(1), ...item.children];
                return (
                  <li key={i} className="md-li">
                    <div>{renderInline(fields[0] ?? "", `${b}-${i}`)}</div>
                    {children.length ? (
                      <ul className="md-sub">
                        {children.map((child, c) => (
                          <li key={c}>{renderInline(child, `${b}-${i}-${c}`)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </Tag>
          );
        }
        const title = isTitle(block.lines);
        if (title) {
          const line = block.lines[0] ?? "";
          const tag = /^(.*?)\s*[（(]([^（）()]+)[）)]\s*$/.exec(line);
          return (
            <p key={b} className="md-title">
              {renderInline(tag ? tag[1]! : line, `${b}-t`)}
              {tag ? <span className={`md-tag ${/即將截止/.test(tag[2]!) ? "text-berry" : /開放中|常態受理/.test(tag[2]!) ? "text-moss" : ""}`}>{tag[2]}</span> : null}
            </p>
          );
        }
        if (block.lines.length === 1 && /^\*[^*].*\*$/.test(block.lines[0] ?? "")) {
          return (
            <p key={b} className="md-note">
              {(block.lines[0] ?? "").slice(1, -1)}
            </p>
          );
        }
        return (
          <p key={b} className={title ? "md-title" : "md-p"}>
            {block.lines.map((line, l) => (
              <span key={l}>
                {l > 0 ? <br /> : null}
                {renderInline(line, `${b}-${l}`)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
