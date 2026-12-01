"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ProgramListItem } from "@/lib/programs";
import type { Audience } from "@/lib/schema";
import { deadlineLabel } from "@/lib/format";
import { countdownLabel, liveStatus, STATUS_LABEL, type LiveStatus, type StatusInput } from "@/lib/status";

const STATUSES: LiveStatus[] = ["open", "closing_soon", "rolling", "closed", "pending"];
const AUDIENCES: Audience[] = ["中小企業", "新創", "學研", "個人", "公部門或醫療機構"];
const ORDER: LiveStatus[] = ["closing_soon", "open", "rolling", "pending", "closed"];

const COUNTY_ORDER = [
  "臺北市",
  "新北市",
  "桃園市",
  "臺中市",
  "臺南市",
  "高雄市",
  "基隆市",
  "新竹市",
  "嘉義市",
  "新竹縣",
  "苗栗縣",
  "彰化縣",
  "南投縣",
  "雲林縣",
  "嘉義縣",
  "屏東縣",
  "宜蘭縣",
  "花蓮縣",
  "臺東縣",
  "澎湖縣",
  "金門縣",
  "連江縣",
];

function asStatus(item: ProgramListItem): StatusInput & { deadline_text: string | null; until_budget_exhausted: boolean } {
  return {
    intake: item.intake,
    opens_on: item.opensOn,
    closes_on: item.closesOn,
    closes_at: item.closesAt,
    deadline_text: item.deadlineText,
    until_budget_exhausted: item.untilBudgetExhausted,
  };
}

function fold(value: string): string {
  return value.replaceAll("臺", "台").toLowerCase();
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function Directory({ items, initialNow }: { items: ProgramListItem[]; initialNow: string }) {
  const [nowIso, setNowIso] = useState(initialNow);
  useEffect(() => {
    setNowIso(new Date().toISOString());
  }, []);
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const [query, setQuery] = useState("");
  const [statuses, setStatuses] = useState<LiveStatus[]>([]);
  const [levels, setLevels] = useState<Array<ProgramListItem["level"]>>([]);
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [org, setOrg] = useState("");

  const agencies = useMemo(() => {
    const names = new Set(items.filter((item) => item.level === "中央").map((item) => item.agency));
    return [...names].sort((left, right) => left.localeCompare(right, "zh-Hant"));
  }, [items]);

  const decorated = useMemo(
    () =>
      items.map((item) => {
        const statusInput = asStatus(item);
        return {
          item,
          status: liveStatus(statusInput, now),
          countdown: countdownLabel(statusInput, now),
          deadline: deadlineLabel(statusInput),
        };
      }),
    [items, now],
  );

  const counts = useMemo(() => {
    const accepting = decorated.filter((row) => row.status === "open" || row.status === "closing_soon" || row.status === "rolling").length;
    const closing = decorated.filter((row) => row.status === "closing_soon").length;
    return { total: decorated.length, accepting, closing };
  }, [decorated]);

  const visible = useMemo(() => {
    const needle = fold(query.trim());
    return decorated
      .filter((row) => {
        if (statuses.length > 0 && !statuses.includes(row.status)) {
          return false;
        }
        if (levels.length > 0 && !levels.includes(row.item.level)) {
          return false;
        }
        if (audiences.length > 0 && !audiences.some((audience) => row.item.audiences.includes(audience))) {
          return false;
        }
        if (org) {
          const hit = row.item.county === org || row.item.agency === org;
          if (!hit) {
            return false;
          }
        }
        if (!needle) {
          return true;
        }
        const hay = fold(
          [
            row.item.title,
            row.item.agency,
            row.item.county ?? "",
            row.item.summary ?? "",
            row.item.eligibilitySummary ?? "",
            row.item.notesExcerpt ?? "",
            row.item.themes.join(" "),
            row.item.audiences.join(" "),
            row.item.applicantLabels.join(" "),
          ].join(" "),
        );
        return hay.includes(needle);
      })
      .sort((left, right) => {
        const rank = ORDER.indexOf(left.status) - ORDER.indexOf(right.status);
        if (rank !== 0) {
          return rank;
        }
        const leftClose = left.item.closesAt ?? left.item.closesOn ?? "9999";
        const rightClose = right.item.closesAt ?? right.item.closesOn ?? "9999";
        return leftClose.localeCompare(rightClose);
      });
  }, [audiences, decorated, levels, org, query, statuses]);

  return (
    <div>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="收錄計畫" value={String(counts.total)} hint="中央與地方已查核項目" />
        <Stat label="開放申請中" value={String(counts.accepting)} hint="含即將截止與常態受理" />
        <Stat label="14 天內截止" value={String(counts.closing)} hint="依台北時間計算" />
        <Stat label="查核範圍" value="32＋22" hint="中央二級機關與縣市" />
      </section>

      <section className="mt-8 rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
        <label className="block">
          <span className="text-sm font-medium text-ink">搜尋計畫、機關或關鍵字</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="例如：智慧農業、桃園、單店、SBIR"
            className="mt-2 w-full rounded-xl border border-line bg-white px-4 py-3 text-base outline-none ring-seal/30 placeholder:text-muted/70 focus:ring-2"
          />
        </label>

        <div className="mt-4 space-y-3">
          <FilterRow label="狀態">
            {STATUSES.map((status) => (
              <Chip key={status} pressed={statuses.includes(status)} onClick={() => setStatuses(toggle(statuses, status))}>
                {STATUS_LABEL[status]}
              </Chip>
            ))}
          </FilterRow>
          <FilterRow label="層級">
            {(["中央", "地方"] as const).map((level) => (
              <Chip key={level} pressed={levels.includes(level)} onClick={() => setLevels(toggle(levels, level))}>
                {level}
              </Chip>
            ))}
          </FilterRow>
          <FilterRow label="適用對象">
            {AUDIENCES.map((audience) => (
              <Chip
                key={audience}
                pressed={audiences.includes(audience)}
                onClick={() => setAudiences(toggle(audiences, audience))}
              >
                {audience}
              </Chip>
            ))}
          </FilterRow>
          <label className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center">
            <span className="w-20 shrink-0 text-muted">機關或縣市</span>
            <select
              value={org}
              onChange={(event) => setOrg(event.target.value)}
              className="w-full rounded-xl border border-line bg-white px-3 py-2 outline-none ring-seal/30 focus:ring-2 sm:max-w-md"
            >
              <option value="">全部</option>
              <optgroup label="縣市">
                {COUNTY_ORDER.map((county) => (
                  <option key={county} value={county}>
                    {county}
                  </option>
                ))}
              </optgroup>
              <optgroup label="中央機關">
                {agencies.map((agency) => (
                  <option key={agency} value={agency}>
                    {agency}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        </div>
      </section>

      <p className="mt-6 text-sm text-muted">
        顯示 {visible.length} 筆
        {query || statuses.length || levels.length || audiences.length || org ? "（已套用篩選）" : ""}
      </p>

      {visible.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-line bg-white/60 px-4 py-10 text-center text-muted">
          沒有符合的計畫。可以清掉部分篩選，或換一個關鍵字。
        </p>
      ) : (
        <ul className="mt-4 grid gap-4">
          {visible.map((row) => (
            <li key={row.item.id} className="min-w-0">
              <article className="min-w-0 rounded-2xl border border-line bg-card p-5 shadow-card">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={row.status} />
                  <span className="rounded-full bg-ink/5 px-2.5 py-0.5 text-xs text-ink/80">{row.item.level}</span>
                  {row.item.county ? (
                    <span className="rounded-full bg-ink/5 px-2.5 py-0.5 text-xs text-ink/80">{row.item.county}</span>
                  ) : null}
                  {row.countdown ? (
                    <span className="rounded-full bg-seal px-2.5 py-0.5 text-xs font-medium text-white">{row.countdown}</span>
                  ) : null}
                  {row.item.detailLevel === "full" ? (
                    <span className="rounded-full bg-pine/10 px-2.5 py-0.5 text-xs text-pine">須知已解析</span>
                  ) : null}
                </div>
                <h2 className="mt-3 break-words font-serif text-xl leading-snug text-ink">
                  <Link href={`/programs/${row.item.id}`} className="hover:text-seal">
                    {row.item.title}
                  </Link>
                </h2>
                <p className="mt-1 text-sm text-muted">{row.item.agency}</p>
                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs tracking-wide text-muted">補助上限</dt>
                    <dd className="mt-1 line-clamp-3 text-ink">{row.item.amountText ?? "未列單一上限"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs tracking-wide text-muted">截止</dt>
                    <dd className="mt-1 text-ink">{row.deadline}</dd>
                  </div>
                </dl>
                <p className="mt-3 line-clamp-3 text-sm leading-6 text-ink/80">
                  {row.item.summary ?? row.item.eligibilitySummary ?? "資格摘要仍以官方頁面為準。"}
                </p>
                {row.item.audiences.length > 0 || row.item.applicantLabels.length > 0 ? (
                  <p className="mt-3 text-xs text-muted">
                    對象：{(row.item.audiences.length > 0 ? row.item.audiences : row.item.applicantLabels).join("、")}
                  </p>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-3 text-sm">
                  <Link href={`/programs/${row.item.id}`} className="font-medium text-seal hover:underline">
                    查看說明
                  </Link>
                  {row.item.officialUrl ? (
                    <a href={row.item.officialUrl} target="_blank" rel="noreferrer" className="text-pine hover:underline">
                      官方頁面
                    </a>
                  ) : null}
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-4 py-4 shadow-card">
      <p className="text-xs tracking-wide text-muted">{label}</p>
      <p className="mt-1 font-serif text-3xl text-ink">{value}</p>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
      <span className="w-20 shrink-0 pt-1 text-sm text-muted">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm ${
        pressed ? "border-seal bg-seal text-white" : "border-line bg-white text-ink hover:border-ink/30"
      }`}
    >
      {children}
    </button>
  );
}

function StatusBadge({ status }: { status: LiveStatus }) {
  const tone =
    status === "open"
      ? "bg-pine text-white"
      : status === "closing_soon"
        ? "bg-seal text-white"
        : status === "rolling"
          ? "bg-amber text-white"
          : "bg-ink/10 text-ink/80";
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{STATUS_LABEL[status]}</span>;
}
