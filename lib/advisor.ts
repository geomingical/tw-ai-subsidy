import type { Program } from "@/lib/schema";
import { liveStatus, STATUS_LABEL } from "@/lib/status";

const HINTS = ["新創", "中小企業", "製造", "餐飲", "餐廳", "農業", "學校", "教師", "青年", "個人", "長照", "醫療", "軟體", "研發", "店家"];

function fold(value: string): string {
  return value.replaceAll("臺", "台");
}

function blob(program: Program): string {
  return fold(
    [
      program.title,
      program.agency,
      program.county ?? "",
      program.summary ?? "",
      program.eligibility_summary ?? "",
      program.notes ?? "",
      program.themes.join(" "),
      program.applicant_labels.join(" "),
      program.audiences.join(" "),
    ].join(" "),
  );
}

export function rankPrograms(programs: Program[], query: string): Program[] {
  const folded = fold(query);
  return [...programs].sort((left, right) => score(right, folded) - score(left, folded));
}

function score(program: Program, query: string): number {
  const text = blob(program);
  let total = 0;
  if (program.county && query.includes(fold(program.county))) {
    total += 6;
  }
  for (const hint of HINTS) {
    if (query.includes(hint) && text.includes(hint)) {
      total += 3;
    }
  }
  if ((query.includes("餐") || query.includes("餐廳")) && text.includes("餐飲")) {
    total += 4;
  }
  return total;
}

function line(program: Program, now: Date, withSummary: boolean): string {
  const status = STATUS_LABEL[liveStatus(program, now)];
  const who = program.audiences.join("、") || program.applicant_labels.join("、") || "未標對象";
  const parts = [
    program.id,
    status,
    program.level,
    program.county ?? "未標縣市",
    program.agency,
    who,
    program.amount_text ?? "未列單一上限",
    program.deadline_text ?? "未列截止日",
    program.title,
    program.official_url ?? "",
  ];
  if (withSummary) {
    parts.push((program.summary ?? program.eligibility_summary ?? "").slice(0, 180));
  }
  return parts.join("｜");
}

export function buildCatalog(programs: Program[], query: string, now: Date): string {
  const ranked = rankPrograms(programs, query);
  const focus = ranked.filter((program) => score(program, fold(query)) > 0).slice(0, 8);
  const focusBlock = focus.length
    ? `較可能相關（仍須對照全目錄，不可另造計畫）：\n${focus.map((program) => line(program, now, true)).join("\n")}\n\n`
    : "";
  const all = programs.map((program) => line(program, now, false)).join("\n");
  return `${focusBlock}全目錄：\n${all}`;
}

export function systemPrompt(catalog: string): string {
  return [
    "你是「台灣政府 AI 補助」網站的輔助問答，不是政府機關，也不能代表任何機關核准補助。",
    "你只能根據下面這份已查核目錄回答。目錄沒有的計畫、金額、截止日、資格、網址，一律不要寫。",
    "規則：",
    "1. 只推薦目錄裡的 id。每個被推薦的計畫都要放站內連結 [計畫名稱](/programs/id)。",
    "2. 先講目前還能申請的（開放中、即將截止、常態受理）。已截止或待公告可以補充，但要明講狀態。",
    "3. 若對方沒說申請身分（公司、新創、店家、學校、個人、醫療機構）、縣市，或想做的事，先問一到兩個問題。",
    "4. 金額和日期只能複述目錄文字，不要換算，也不要補目錄沒寫的數字。",
    "5. 用繁體中文（台灣）。不要說你剛剛上網查過。",
    "6. 回覆必須是 JSON 物件，且只有一個鍵：{\"reply\":\"markdown 內文\"}。",
    "",
    "排版規則（務必遵守）：",
    "A. 絕對不要輸出裸露的 https:// 網址。官方網址一律寫成 [官方公告](網址)；站內連結寫成 [計畫名稱](/programs/id)。",
    "B. 絕對不要用「|」或「｜」把多個欄位串成一整段。每個計畫自成一塊，格式如下：",
    "   第一行：**[計畫名稱](/programs/id)**（狀態 · 截止日），例如（即將截止 · 2026-12-08）或（開放中）",
    "   接著 2 到 4 行短條列，每行以「- 」開頭，一行一件事：",
    "   - 主辦：機關名稱",
    "   - 補助：上限或比例（照目錄原文）",
    "   - 資格：一句話講關鍵條件",
    "   - [官方公告](官方網址)",
    "C. 計畫與計畫之間空一行。最多列 5 個計畫；可用 ### 小標分組（例如 ### 目前可申請、### 之後可留意）。",
    "D. 開頭直接進入重點，最多一句話開場；不要在開頭放免責聲明。",
    "E. 最後一行固定只寫一句：*以上依本站已查核目錄整理，實際資格與受理請以官方公告為準。*",
    "",
    "每一行以全形直線分隔：id｜狀態｜層級｜縣市｜機關｜適用對象｜金額｜截止｜名稱｜官方網址。較可能相關的列最後多一段摘要。",
    "",
    catalog,
  ].join("\n");
}
