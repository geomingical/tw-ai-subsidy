"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Drawer } from "@/components/Drawer";
import { ProgramDetail } from "@/components/ProgramDetail";
import {
  ACTIONABLE,
  STATUS_DOT,
  STATUS_SHORT,
  STATUS_TEXT,
  amountCell,
  compareForIndex,
  deadlineCell,
  type DeadlineCell,
} from "@/lib/present";
import type { Audience, Program } from "@/lib/schema";
import { liveStatus, type LiveStatus } from "@/lib/status";

const AUDIENCES: Audience[] = ["中小企業", "新創", "學研", "個人", "公部門或醫療機構"];

const STRIP: Array<{ status: LiveStatus; label: string }> = [
  { status: "open", label: "開放中" },
  { status: "closing_soon", label: "14天內截止" },
  { status: "rolling", label: "常態受理" },
  { status: "pending", label: "待公告" },
  { status: "closed", label: "已截止" },
];

const STRIP_BAR: Record<LiveStatus, string> = {
  open: "bg-moss",
  closing_soon: "bg-berry",
  rolling: "bg-moss",
  pending: "bg-dusk",
  closed: "bg-ash",
};

const GROUPS: Array<{ key: "now" | "pending" | "closed"; label: string }> = [
  { key: "now", label: "現在可申請" },
  { key: "pending", label: "待公告" },
  { key: "closed", label: "已截止" },
];

const COUNTY_ORDER = [
  "臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市", "基隆市", "新竹市", "嘉義市", "新竹縣", "苗栗縣",
  "彰化縣", "南投縣", "雲林縣", "嘉義縣", "屏東縣", "宜蘭縣", "花蓮縣", "臺東縣", "澎湖縣", "金門縣", "連江縣",
];

type Level = Program["level"];

type Row = {
  program: Program;
  status: LiveStatus;
  deadline: DeadlineCell;
  amount: ReturnType<typeof amountCell>;
  haystack: string;
};

function fold(value: string): string {
  return value.replaceAll("臺", "台").toLowerCase();
}

function groupOf(status: LiveStatus): "now" | "pending" | "closed" {
  return ACTIONABLE.has(status) ? "now" : status === "pending" ? "pending" : "closed";
}

function readOpenParam(): string | null {
  return new URLSearchParams(window.location.search).get("open");
}

function urlWithOpen(id: string | null): string {
  const url = new URL(window.location.href);
  if (id) {
    url.searchParams.set("open", id);
  } else {
    url.searchParams.delete("open");
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function Directory({
  programs,
  initialNow,
  verifiedOn,
}: {
  programs: Program[];
  initialNow: string;
  verifiedOn: string;
}) {
  const [nowIso, setNowIso] = useState(initialNow);
  useEffect(() => {
    setNowIso(new Date().toISOString());
  }, []);
  const now = useMemo(() => new Date(nowIso), [nowIso]);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [level, setLevel] = useState<Level | null>(null);
  const [org, setOrg] = useState("");
  const [audience, setAudience] = useState<Audience | "">("");

  const byId = useMemo(() => new Map(programs.map((program) => [program.id, program])), [programs]);

  const rows = useMemo<Row[]>(
    () =>
      programs
        .map((program) => {
          const rowStatus = liveStatus(program, now);
          return {
            program,
            status: rowStatus,
            deadline: deadlineCell(program, now, rowStatus),
            amount: amountCell(program),
            haystack: fold(
              [
                program.title,
                program.agency,
                program.parent_agency ?? "",
                program.county ?? "",
                program.bureau ?? "",
                program.summary ?? "",
                program.eligibility_summary ?? "",
                program.themes.join(" "),
                program.audiences.join(" "),
                program.applicant_labels.join(" "),
              ].join(" "),
            ),
          };
        })
        .sort(compareForIndex),
    [programs, now],
  );

  const counts = useMemo(() => {
    const result: Record<LiveStatus, number> = { open: 0, closing_soon: 0, rolling: 0, pending: 0, closed: 0 };
    for (const row of rows) {
      result[row.status] += 1;
    }
    return result;
  }, [rows]);

  const orgOptions = useMemo(() => {
    const counties = new Set(programs.map((program) => program.county).filter((county): county is string => Boolean(county)));
    const agencies = new Set(programs.filter((program) => program.level === "中央").map((program) => program.agency));
    return {
      counties: COUNTY_ORDER.filter((county) => counties.has(county)),
      agencies: [...agencies].sort((left, right) => left.localeCompare(right, "zh-Hant")),
    };
  }, [programs]);

  const visible = useMemo(() => {
    const needle = fold(query.trim());
    return rows.filter((row) => {
      if (status && row.status !== status) return false;
      if (level && row.program.level !== level) return false;
      if (org && row.program.county !== org && row.program.agency !== org) return false;
      if (audience && !row.program.audiences.includes(audience)) return false;
      return needle ? row.haystack.includes(needle) : true;
    });
  }, [rows, status, level, org, audience, query]);

  const filtered = Boolean(query || status || level || org || audience);
  const clearAll = () => {
    setQuery("");
    setStatus(null);
    setLevel(null);
    setOrg("");
    setAudience("");
  };

  /* ---------- drawer + ?open= deep link ---------- */
  const [openId, setOpenId] = useState<string | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      const id = readOpenParam();
      const valid = id && byId.has(id) ? id : null;
      setOpenId(valid);
      if (valid) {
        setShownId(valid);
      } else {
        pushedRef.current = false;
      }
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [byId]);

  const openProgram = useCallback((id: string) => {
    setShownId(id);
    setOpenId(id);
    if (readOpenParam()) {
      window.history.replaceState(window.history.state, "", urlWithOpen(id));
    } else {
      window.history.pushState(null, "", urlWithOpen(id));
      pushedRef.current = true;
    }
  }, []);

  const closeDrawer = useCallback(() => {
    setOpenId(null);
    if (pushedRef.current) {
      pushedRef.current = false;
      window.history.back();
    } else {
      window.history.replaceState(window.history.state, "", urlWithOpen(null));
    }
  }, []);

  const onRowClick = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    openProgram(id);
  };

  const shown = shownId ? byId.get(shownId) ?? null : null;
  const total = rows.length;

  return (
    <>
      {/* live counts, typeset as a sentence */}
      <p className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 text-[14px] text-muted sm:gap-x-3">
        <Count value={total} label="項計畫" />
        <Sep />
        <Count value={counts.open} label="開放中" />
        <Sep />
        <Count value={counts.closing_soon} label="即將截止" urgent={counts.closing_soon > 0} />
        <Sep />
        <Count value={counts.rolling} label="常態受理" />
        <span className="basis-full sm:basis-auto sm:pl-3">
          資料最後核對 <time className="tnum" dateTime={verifiedOn}>{verifiedOn}</time>
        </span>
      </p>

      {/* status strip */}
      <div className="mt-10" role="group" aria-label="依狀態篩選">
        <div className="grid grid-cols-5 border-y border-rule">
          {STRIP.map((segment, index) => {
            const active = status === segment.status;
            const actionable = ACTIONABLE.has(segment.status);
            return (
              <button
                key={segment.status}
                type="button"
                aria-pressed={active}
                onClick={() => setStatus(active ? null : segment.status)}
                className={`group relative min-w-0 px-1.5 pb-3 pt-3.5 text-left transition-colors sm:px-4 sm:pb-4 sm:pt-5 ${
                  index > 0 ? "border-l border-line" : ""
                } ${index === 3 ? "sm:border-l-rule" : ""} ${active ? "bg-paper" : "hover:bg-paper/60"}`}
              >
                <span
                  className={`absolute inset-x-0 top-[-2px] h-[3px] ${active ? STRIP_BAR[segment.status] : "bg-transparent"}`}
                  aria-hidden="true"
                />
                <span
                  className={`num block text-[26px] font-medium leading-none sm:text-[40px] ${
                    actionable ? (segment.status === "closing_soon" && counts.closing_soon > 0 ? "text-berry" : "text-slate") : "text-ash"
                  }`}
                >
                  {counts[segment.status]}
                </span>
                <span className="mt-2 flex items-center gap-1.5 whitespace-nowrap text-[11px] leading-tight text-ink sm:text-[13px] sm:tracking-label">
                  <span className={`dot hidden sm:inline-block ${STATUS_DOT[segment.status]}`} aria-hidden="true" />
                  <span className={actionable ? "text-ink" : "text-muted"}>{segment.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* filter bar */}
      <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-3">
        <label className="relative min-w-0 flex-[1_1_100%] sm:flex-[1_1_240px]">
          <span className="sr-only">搜尋計畫、機關或關鍵字</span>
          <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜尋：智慧農業、桃園、SBIR"
            className="field w-full pl-9"
          />
        </label>
        <div className="flex h-[38px] shrink-0 overflow-hidden rounded-[4px] border border-slate/30 text-[13.5px]" role="group" aria-label="層級">
          {([null, "中央", "地方"] as const).map((value, index) => (
            <button
              key={value ?? "all"}
              type="button"
              aria-pressed={level === value}
              onClick={() => setLevel(value)}
              className={`px-3.5 ${index > 0 ? "border-l border-slate/20" : ""} ${
                level === value ? "bg-slate text-cream" : "text-ink hover:bg-paper"
              }`}
            >
              {value ?? "全部"}
            </button>
          ))}
        </div>
        <label className="min-w-0 flex-[1_1_140px] sm:flex-none">
          <span className="sr-only">機關或縣市</span>
          <select value={org} onChange={(event) => setOrg(event.target.value)} className="field w-full sm:w-[200px]">
            <option value="">機關／縣市：全部</option>
            <optgroup label="縣市">
              {orgOptions.counties.map((county) => (
                <option key={county} value={county}>
                  {county}
                </option>
              ))}
            </optgroup>
            <optgroup label="中央機關">
              {orgOptions.agencies.map((agency) => (
                <option key={agency} value={agency}>
                  {agency}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className="min-w-0 flex-[1_1_140px] sm:flex-none">
          <span className="sr-only">適用對象</span>
          <select
            value={audience}
            onChange={(event) => setAudience(event.target.value as Audience | "")}
            className="field w-full sm:w-[168px]"
          >
            <option value="">適用對象：全部</option>
            {AUDIENCES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-8 flex items-baseline justify-between gap-4 border-b border-rule pb-2">
        <p className="text-[13px] text-muted" aria-live="polite">
          <span className="num text-[15px] text-ink">{visible.length}</span> 筆{filtered ? `，共 ${total} 筆` : ""}
        </p>
        {filtered ? (
          <button type="button" onClick={clearAll} className="link text-[13px]">
            清除篩選
          </button>
        ) : null}
      </div>

      {/* index */}
      {visible.length === 0 ? (
        <p className="border-b border-line py-14 text-center text-[14px] text-muted">沒有符合的計畫。換個關鍵字，或清除部分篩選。</p>
      ) : (
        <div>
          <div className="k hidden grid-cols-[124px_minmax(0,1fr)_128px_132px] gap-6 border-b border-line py-2 md:grid">
            <span>狀態</span>
            <span>計畫／主辦機關</span>
            <span className="text-right">補助上限</span>
            <span className="text-right">截止</span>
          </div>
          {GROUPS.map((group) => {
            const groupRows = visible.filter((row) => groupOf(row.status) === group.key);
            if (groupRows.length === 0) {
              return null;
            }
            return (
              <section key={group.key} aria-label={group.label}>
                <h2 className="k flex items-baseline gap-2 pb-1 pt-7">
                  <span className={group.key === "now" ? "text-ink" : ""}>{group.label}</span>
                  <span className="num">{groupRows.length}</span>
                </h2>
                <ol className="border-t border-line">
                  {groupRows.map((row) => (
                    <IndexRow key={row.program.id} row={row} active={openId === row.program.id} onClick={onRowClick} />
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      )}

      <Drawer open={openId !== null} contentKey={openId} labelledBy="drawer-title" onClose={closeDrawer}>
        {shown ? <ProgramDetail key={shown.id} program={shown} initialNow={nowIso} variant="drawer" titleId="drawer-title" /> : null}
      </Drawer>
    </>
  );
}

function IndexRow({
  row,
  active,
  onClick,
}: {
  row: Row;
  active: boolean;
  onClick: (event: MouseEvent<HTMLAnchorElement>, id: string) => void;
}) {
  const { program, status, deadline, amount } = row;
  const closed = status === "closed";
  const place = program.county && !program.agency.includes(program.county) ? `${program.county}・${program.agency}` : program.agency;

  const statusMark = (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-[13px]">
      <span className={`dot ${STATUS_DOT[status]}`} aria-hidden="true" />
      <span className={closed ? "text-ash" : STATUS_TEXT[status]}>{STATUS_SHORT[status]}</span>
    </span>
  );

  const deadlineMark = (
    <span className="tnum whitespace-nowrap text-[13.5px]">
      {deadline.date ? <span className={closed ? "text-ash" : "text-ink"}>{deadline.date}</span> : null}
      {deadline.note ? (
        <span className={`${deadline.date ? "ml-2 md:ml-0 md:block" : ""} ${deadline.urgent ? "font-medium text-berry" : "text-muted"} text-[12.5px]`}>
          {deadline.note}
        </span>
      ) : null}
    </span>
  );

  return (
    <li className="border-b border-line">
      <a
        href={`/programs/${program.id}`}
        onClick={(event) => onClick(event, program.id)}
        aria-current={active ? "true" : undefined}
        className={`group block py-4 transition-colors hover:bg-paper/70 md:grid md:grid-cols-[124px_minmax(0,1fr)_128px_132px] md:items-baseline md:gap-6 md:px-0 ${
          active ? "bg-paper" : ""
        }`}
      >
        {/* mobile: status + deadline line */}
        <span className="flex items-center justify-between gap-3 md:hidden">
          {statusMark}
          {deadlineMark}
        </span>
        <span className="hidden md:block">{statusMark}</span>

        <span className="mt-1.5 block min-w-0 md:mt-0">
          <span
            className={`block font-serif text-[16.5px] font-semibold leading-[1.55] transition-colors group-hover:text-terra ${
              closed ? "text-muted" : "text-ink"
            }`}
          >
            {program.title}
          </span>
          <span className={`mt-0.5 block text-[13px] leading-[1.6] ${closed ? "text-ash" : "text-muted"}`}>
            {place}
            {amount ? (
              <span className="tnum whitespace-nowrap md:hidden">
                <span aria-hidden="true">　・　</span>上限 {amount.value}
              </span>
            ) : null}
          </span>
        </span>

        <span className="hidden text-right md:block">
          {amount ? (
            <>
              <span className={`num block text-[17px] font-medium leading-tight ${closed ? "text-ash" : "text-slate"}`}>{amount.value}</span>
              {amount.note ? <span className="block text-[12px] text-muted">{amount.note}</span> : null}
            </>
          ) : (
            <span className="text-[13px] text-ash">—</span>
          )}
        </span>
        <span className="hidden text-right md:block">{deadlineMark}</span>
      </a>
    </li>
  );
}

function Count({ value, label, urgent = false }: { value: number; label: string; urgent?: boolean }) {
  return (
    <span className="whitespace-nowrap">
      <span className={`num mr-1 text-[22px] font-medium leading-none ${urgent ? "text-berry" : "text-slate"}`}>{value}</span>
      {label}
    </span>
  );
}

function Sep(): ReactNode {
  return (
    <span className="hidden text-ash sm:inline" aria-hidden="true">
      ·
    </span>
  );
}
