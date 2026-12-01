import { closeInstant, type StatusInput } from "@/lib/status";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatTaipeiDate(isoDate: string, withTime: string | null): string {
  const [year, month, day] = isoDate.split("-");
  if (!year || !month || !day) {
    return isoDate;
  }
  const date = `${year}年${Number(month)}月${Number(day)}日`;
  if (!withTime) {
    return date;
  }
  const time = new Date(withTime);
  const shifted = new Date(time.getTime() + 8 * 60 * 60 * 1000);
  return `${date} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
}

export function deadlineLabel(program: StatusInput & { deadline_text: string | null; until_budget_exhausted: boolean }): string {
  if (program.closes_at) {
    const day = program.closes_at.slice(0, 10);
    const label = formatTaipeiDate(day, program.closes_at);
    return program.until_budget_exhausted ? `${label}，或經費用罄` : label;
  }
  if (program.closes_on) {
    const label = formatTaipeiDate(program.closes_on, null);
    return program.until_budget_exhausted ? `${label}，或經費用罄` : label;
  }
  if (program.deadline_text) {
    return program.deadline_text;
  }
  return "未列截止日";
}

export function hasParsedClose(program: StatusInput): boolean {
  return closeInstant(program) !== null;
}
