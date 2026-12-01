export const STATUS_LABEL = {
  open: "開放中",
  closing_soon: "即將截止",
  rolling: "常態受理",
  closed: "已截止",
  pending: "待公告",
} as const;

export type LiveStatus = keyof typeof STATUS_LABEL;

export type StatusInput = {
  intake: "open" | "closed" | "rolling" | "pending";
  opens_on: string | null;
  closes_on: string | null;
  closes_at: string | null;
};

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

function taipeiDayNumber(instant: Date): number {
  const shifted = new Date(instant.getTime() + TAIPEI_OFFSET_MS);
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
}

function taipeiStart(date: string): Date {
  return new Date(`${date}T00:00:00+08:00`);
}

export function closeInstant(program: StatusInput): Date | null {
  if (program.closes_at) {
    return new Date(program.closes_at);
  }
  if (program.closes_on) {
    return new Date(`${program.closes_on}T23:59:59+08:00`);
  }
  return null;
}

export function liveStatus(program: StatusInput, now: Date): LiveStatus {
  if (program.intake === "closed") {
    return "closed";
  }
  if (program.opens_on && now < taipeiStart(program.opens_on)) {
    return "pending";
  }
  const closeAt = closeInstant(program);
  if (closeAt && now > closeAt) {
    return "closed";
  }
  if (closeAt) {
    const days = Math.round((taipeiDayNumber(closeAt) - taipeiDayNumber(now)) / 86_400_000);
    if (days >= 0 && days <= 14) {
      return "closing_soon";
    }
  }
  if (program.intake === "rolling") {
    return "rolling";
  }
  if (program.intake === "pending" && !closeAt) {
    return "pending";
  }
  if (program.intake === "open" || closeAt) {
    return "open";
  }
  return "pending";
}

export function daysUntilClose(program: StatusInput, now: Date): number | null {
  const closeAt = closeInstant(program);
  if (!closeAt) {
    return null;
  }
  return Math.round((taipeiDayNumber(closeAt) - taipeiDayNumber(now)) / 86_400_000);
}

export function countdownLabel(program: StatusInput, now: Date): string | null {
  const status = liveStatus(program, now);
  if (status !== "closing_soon") {
    return null;
  }
  const days = daysUntilClose(program, now);
  if (days === null || days < 0) {
    return null;
  }
  if (days === 0) {
    return "今日截止";
  }
  return `剩餘 ${days} 天`;
}
