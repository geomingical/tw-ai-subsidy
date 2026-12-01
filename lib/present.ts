import type { Program } from "@/lib/schema";
import { closeInstant, daysUntilClose, liveStatus, type LiveStatus } from "@/lib/status";

/** Short labels used in the index list and status strip. */
export const STATUS_SHORT: Record<LiveStatus, string> = {
  open: "開放中",
  closing_soon: "即將截止",
  rolling: "常態受理",
  pending: "待公告",
  closed: "已截止",
};

/** Tailwind background class for the single status dot. */
export const STATUS_DOT: Record<LiveStatus, string> = {
  open: "bg-moss",
  closing_soon: "bg-berry",
  rolling: "bg-cream ring-[1.5px] ring-inset ring-moss",
  pending: "bg-dusk",
  closed: "bg-ash",
};

export const STATUS_TEXT: Record<LiveStatus, string> = {
  open: "text-moss",
  closing_soon: "text-berry",
  rolling: "text-moss",
  pending: "text-dusk",
  closed: "text-ash",
};

export const ACTIONABLE: ReadonlySet<LiveStatus> = new Set(["open", "closing_soon", "rolling"]);

/** 9_000_000 → "900 萬"; 150_000_000 → "1.5 億"; 8_000 → "8,000". */
export function formatNtd(value: number): string {
  if (value >= 100_000_000) {
    return `${trim(value / 100_000_000)} 億`;
  }
  if (value >= 10_000) {
    return `${trim(value / 10_000)} 萬`;
  }
  return value.toLocaleString("zh-TW");
}

function trim(value: number): string {
  return Number(value.toFixed(2)).toLocaleString("zh-TW");
}

const MAX_PATTERN = /最高(?:新臺幣|新台幣)?\s*([\d,.]+)\s*(萬|億)?\s*元/g;
const CAP_PATTERN = /上限(?:新臺幣|新台幣)?\s*([\d,.]+)\s*(萬|億)?\s*元/g;

function largestFromText(text: string): number | null {
  let best: number | null = null;
  for (const pattern of [MAX_PATTERN, CAP_PATTERN]) {
    for (const match of text.matchAll(pattern)) {
      const raw = Number((match[1] ?? "").replaceAll(",", ""));
      if (!Number.isFinite(raw) || raw <= 0) {
        continue;
      }
      const unit = match[2] === "億" ? 100_000_000 : match[2] === "萬" ? 10_000 : 1;
      const value = raw * unit;
      best = best === null ? value : Math.max(best, value);
    }
  }
  return best;
}

/** Largest stated ceiling in NTD, only from fields the data actually carries. */
export function maxAmount(program: Program): number | null {
  if (program.amount_max_ntd !== null) {
    return program.amount_max_ntd;
  }
  const tiers = program.amount_tiers.map((tier) => tier.max_ntd).filter((value): value is number => value !== null);
  if (tiers.length > 0) {
    return Math.max(...tiers);
  }
  return program.amount_text ? largestFromText(program.amount_text) : null;
}

/** Compact amount cell for the index list. */
export function amountCell(program: Program): { value: string; note: string | null } | null {
  const max = maxAmount(program);
  if (max !== null) {
    return { value: formatNtd(max), note: program.amount_unit && program.amount_unit.length <= 8 ? program.amount_unit : null };
  }
  if (program.amount_ratio_pct !== null) {
    return { value: `${program.amount_ratio_pct}%`, note: "補助比例上限" };
  }
  return null;
}

/** "2026-12-15" → "2026.12.15" */
export function dotDate(isoDate: string): string {
  return isoDate.slice(0, 10).replaceAll("-", ".");
}

export type DeadlineCell = {
  date: string | null;
  note: string | null;
  urgent: boolean;
};

export function deadlineCell(program: Program, now: Date, status: LiveStatus = liveStatus(program, now)): DeadlineCell {
  const close = closeInstant(program);
  const closeDay = program.closes_at?.slice(0, 10) ?? program.closes_on;
  if (close && closeDay) {
    if (status === "closing_soon") {
      const days = daysUntilClose(program, now);
      return { date: dotDate(closeDay), note: days === 0 ? "今日截止" : `剩 ${days} 天`, urgent: true };
    }
    if (status === "pending" && program.opens_on) {
      return { date: dotDate(closeDay), note: `${dotDate(program.opens_on)} 起收件`, urgent: false };
    }
    return { date: dotDate(closeDay), note: program.until_budget_exhausted ? "或經費用罄" : null, urgent: false };
  }
  if (status === "rolling") {
    return { date: null, note: "隨到隨審", urgent: false };
  }
  if (status === "pending") {
    return { date: program.opens_on ? dotDate(program.opens_on) : null, note: program.opens_on ? "起收件" : "尚未公告", urgent: false };
  }
  return { date: null, note: "未列日期", urgent: false };
}

/** Actionable first (by soonest deadline), then upcoming, then closed (most recent first). */
export function compareForIndex(
  left: { program: Program; status: LiveStatus },
  right: { program: Program; status: LiveStatus },
): number {
  const group = (status: LiveStatus) => (ACTIONABLE.has(status) ? 0 : status === "pending" ? 1 : 2);
  const diff = group(left.status) - group(right.status);
  if (diff !== 0) {
    return diff;
  }
  const leftClose = closeInstant(left.program)?.getTime() ?? null;
  const rightClose = closeInstant(right.program)?.getTime() ?? null;
  if (group(left.status) === 2) {
    return (rightClose ?? 0) - (leftClose ?? 0);
  }
  return (leftClose ?? Number.MAX_SAFE_INTEGER) - (rightClose ?? Number.MAX_SAFE_INTEGER);
}

export function audienceLine(program: Program): string | null {
  const labels = program.applicant_labels.length > 0 ? program.applicant_labels : program.audiences;
  return labels.length > 0 ? labels.join("、") : null;
}

export function regionLine(program: Program): string {
  if (program.county) {
    return program.bureau ? `${program.county}・${program.bureau}` : program.county;
  }
  const region = program.detail?.eligibility.region ?? [];
  if (region.length > 0) {
    return region.join("、");
  }
  return program.level === "中央" ? "中央層級計畫" : "未列";
}
