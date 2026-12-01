import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { coverage } from "@/lib/programs";
import type { Coverage } from "@/lib/schema";

export const metadata: Metadata = {
  title: "涵蓋範圍與來源",
  description: "已查核的中央二級機關、22 個縣市、局處盤點，以及自動更新會看的 API 與網站。",
};

type CoverageRow = Coverage["central_second_level"][number];

const FLAG = {
  yes: { label: "有", dot: "bg-moss", text: "text-moss" },
  no: { label: "這次沒找到", dot: "bg-ash", text: "text-muted" },
  unclear: { label: "未確認", dot: "bg-dusk", text: "text-dusk" },
} as const;

const SECTIONS = [
  { id: "central", label: "中央二級機關" },
  { id: "sub", label: "所屬與其他機關" },
  { id: "counties", label: "22 縣市" },
  { id: "bureaus", label: "局處盤點" },
  { id: "operators", label: "執行單位" },
  { id: "channels", label: "更新頻道" },
];

export default function CoveragePage() {
  const summary = coverage.bureau_summary;
  const centralYes = coverage.central_second_level.filter((row) => row.has_ai_program === "yes").length;
  const countyYes = coverage.local_governments.filter((row) => row.has_ai_program === "yes").length;

  return (
    <>
      <section className="pt-10 sm:pt-14">
        <h1 className="font-serif text-[30px] font-bold leading-[1.3] text-ink sm:text-[44px]">涵蓋了誰、資料從哪來</h1>
        <p className="mt-3 text-[15px] text-muted">「這次沒找到」只代表查核當下沒有看到 AI 補助徵件，不保證以後不會辦。</p>
        <p className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 text-[14px] text-muted sm:gap-x-3">
          <Figure value={coverage.central_second_level.length} label="中央二級機關" />
          <span className="hidden text-ash sm:inline" aria-hidden="true">·</span>
          <Figure value={centralYes} label="有案" />
          <span className="hidden text-ash sm:inline" aria-hidden="true">·</span>
          <Figure value={coverage.local_governments.length} label="縣市" />
          <span className="hidden text-ash sm:inline" aria-hidden="true">·</span>
          <Figure value={countyYes} label="有案" />
          <span className="hidden text-ash sm:inline" aria-hidden="true">·</span>
          <Figure value={summary.rows} label="局處列" />
          <span className="basis-full sm:basis-auto sm:pl-3">
            查核至 <time className="tnum" dateTime={coverage.verified_at}>{coverage.verified_at}</time>
          </span>
        </p>
        <nav aria-label="本頁章節" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 border-y border-line py-3 text-[13.5px]">
          {SECTIONS.map((section) => (
            <a key={section.id} href={`#${section.id}`} className="text-muted hover:text-terra">
              {section.label}
            </a>
          ))}
        </nav>
      </section>

      <Section id="central" index="01" title="中央二級機關" count={coverage.central_second_level.length}>
        <AgencyTable rows={coverage.central_second_level} />
      </Section>

      <Section id="sub" index="02" title="所屬與其他機關" count={coverage.central_subagencies.length + coverage.other_bodies.length}>
        <AgencyTable rows={[...coverage.central_subagencies, ...coverage.other_bodies]} />
      </Section>

      <Section
        id="counties"
        index="03"
        title="22 個縣市"
        note="縣市列是第一輪結論；與局處表不一致時，以局處表裡已對到計畫頁的為準。"
      >
        <AgencyTable rows={coverage.local_governments} first="縣市" />
      </Section>

      <Section
        id="bureaus"
        index="04"
        title="局處盤點"
        note={`共 ${summary.rows} 列：有案 ${summary.yes}、沒找到 ${summary.no}、未確認 ${summary.unclear}。`}
      >
        <TableFrame minWidth="min-w-[720px]">
          <thead>
            <tr>
              <Th>縣市</Th>
              <Th align="right">查過</Th>
              <Th align="right">有案</Th>
              <Th align="right">沒找到</Th>
              <Th align="right">未確認</Th>
              <Th>有案的計畫</Th>
            </tr>
          </thead>
          <tbody>
            {summary.by_county.map((county) => (
              <tr key={county.county} className="border-b border-line align-baseline">
                <Td className="whitespace-nowrap font-medium text-ink">{county.county}</Td>
                <Td align="right" className="tnum">{county.checked}</Td>
                <Td align="right" className={`tnum ${county.yes > 0 ? "font-medium text-moss" : "text-ash"}`}>
                  {county.yes}
                </Td>
                <Td align="right" className="tnum text-muted">{county.no}</Td>
                <Td align="right" className={`tnum ${county.unclear > 0 ? "text-dusk" : "text-ash"}`}>
                  {county.unclear}
                </Td>
                <Td>
                  {county.yes_programs.length === 0 ? (
                    <span className="text-ash">—</span>
                  ) : (
                    <ul className="space-y-1">
                      {county.yes_programs.map((program) => (
                        <li key={`${program.bureau}-${program.name}`}>
                          {program.program_id ? (
                            <Link href={`/?open=${program.program_id}`} className="link">
                              {program.name}
                            </Link>
                          ) : (
                            program.name
                          )}
                          <span className="text-muted">・{program.bureau}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      </Section>

      <Section id="operators" index="05" title="執行單位" note="常協助執行，多半不是核定機關。">
        <AgencyTable rows={coverage.operators} first="單位" />
      </Section>

      <Section id="channels" index="06" title="自動更新會看的頻道" count={coverage.channels.length}>
        <TableFrame minWidth="min-w-[640px]">
          <thead>
            <tr>
              <Th>頻道</Th>
              <Th>類型</Th>
              <Th>頻率</Th>
              <Th>說明</Th>
            </tr>
          </thead>
          <tbody>
            {coverage.channels.map((channel) => (
              <tr key={channel.id} className="border-b border-line align-baseline">
                <Td className="min-w-[180px]">
                  <a href={channel.url} className="link" target="_blank" rel="noreferrer">
                    {channel.name}
                  </a>
                </Td>
                <Td className="whitespace-nowrap text-muted">{channel.kind}</Td>
                <Td className="whitespace-nowrap text-muted">{channel.cadence}</Td>
                <Td className="text-muted">{channel.note}</Td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      </Section>
    </>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <span className="whitespace-nowrap">
      <span className="num mr-1 text-[22px] font-medium leading-none text-slate">{value}</span>
      {label}
    </span>
  );
}

function Section({
  id,
  index,
  title,
  count,
  note,
  children,
}: {
  id: string;
  index: string;
  title: string;
  count?: number;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-6 pt-14">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="num text-[12px] tracking-label text-terra">{index}</span>
        <h2 className="font-serif text-[22px] font-semibold text-ink sm:text-[24px]">{title}</h2>
        {count !== undefined ? <span className="num text-[14px] text-muted">{count}</span> : null}
      </div>
      {note ? <p className="mt-1.5 text-[13.5px] text-muted">{note}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function TableFrame({ minWidth, children }: { minWidth: string; children: ReactNode }) {
  return (
    <div className="max-w-full overflow-x-auto border-t border-rule" tabIndex={0} role="region" aria-label="可左右捲動的表格">
      <table className={`w-full ${minWidth} border-collapse text-left text-[14px] leading-[1.65]`}>{children}</table>
    </div>
  );
}

function Th({ children, align = "left" }: { children: ReactNode; align?: "left" | "right" }) {
  return (
    <th
      scope="col"
      className={`k whitespace-nowrap border-b border-line bg-cream px-3 py-2 first:pl-0 ${align === "right" ? "text-right" : "text-left"}`}
    >
      {children}
    </th>
  );
}

function Td({ children, className = "", align = "left" }: { children: ReactNode; className?: string; align?: "left" | "right" }) {
  return <td className={`px-3 py-3 first:pl-0 ${align === "right" ? "text-right" : ""} ${className}`}>{children}</td>;
}

function AgencyTable({ rows, first = "機關" }: { rows: CoverageRow[]; first?: string }) {
  return (
    <TableFrame minWidth="min-w-[760px]">
      <thead>
        <tr>
          <Th>{first}</Th>
          <Th>結果</Th>
          <Th align="right">件數</Th>
          <Th>管道</Th>
          <Th>備註</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const flag = FLAG[row.has_ai_program];
          return (
            <tr key={row.agency} className="border-b border-line align-baseline">
              <Td className="min-w-[140px] font-medium text-ink">
                {row.source_url ? (
                  <a href={row.source_url} className="hover:text-terra" target="_blank" rel="noreferrer">
                    {row.agency}
                  </a>
                ) : (
                  row.agency
                )}
              </Td>
              <Td className="whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5">
                  <span className={`dot ${flag.dot}`} aria-hidden="true" />
                  <span className={flag.text}>{flag.label}</span>
                </span>
              </Td>
              <Td align="right" className={`tnum ${row.programs_count > 0 ? "text-ink" : "text-ash"}`}>
                {row.programs_count}
              </Td>
              <Td className="min-w-[140px] text-[13px] text-muted">{row.data_channel}</Td>
              <Td className="min-w-[280px] text-[13px] text-muted">{row.notes}</Td>
            </tr>
          );
        })}
      </tbody>
    </TableFrame>
  );
}
