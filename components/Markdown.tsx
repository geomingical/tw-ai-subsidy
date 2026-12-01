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

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) {
      nodes.push(text.slice(cursor, match.index));
    }
    if (match[1] && match[2]) {
      const href = safeHref(match[2]);
      const label = match[1];
      if (href?.startsWith("/")) {
        nodes.push(
          <Link key={`${keyPrefix}-${index}`} href={href} className="font-medium text-seal underline decoration-seal/30 underline-offset-2">
            {label}
          </Link>,
        );
      } else if (href) {
        nodes.push(
          <a
            key={`${keyPrefix}-${index}`}
            href={href}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-pine underline decoration-pine/30 underline-offset-2"
          >
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else if (match[3]) {
      nodes.push(
        <strong key={`${keyPrefix}-${index}`} className="font-semibold">
          {match[3]}
        </strong>,
      );
    }
    cursor = match.index + match[0].length;
    index += 1;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.replaceAll("\r\n", "\n").trim().split(/\n{2,}/);
  return (
    <div className="space-y-3 text-sm leading-6">
      {blocks.map((block, blockIndex) => {
        const lines = block.split("\n").filter((line) => line.trim().length > 0);
        const list = lines.every((line) => /^[-・]\s+/.test(line.trim()) || /^\d+[.)]\s+/.test(line.trim()));
        if (list) {
          return (
            <ul key={blockIndex} className="space-y-1.5 pl-4">
              {lines.map((line, lineIndex) => (
                <li key={lineIndex} className="list-disc">
                  {renderInline(line.replace(/^[-・]\s+/, "").replace(/^\d+[.)]\s+/, ""), `${blockIndex}-${lineIndex}`)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={blockIndex}>
            {lines.map((line, lineIndex) => (
              <span key={lineIndex}>
                {lineIndex > 0 ? <br /> : null}
                {renderInline(line, `${blockIndex}-${lineIndex}`)}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
