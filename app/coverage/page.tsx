import type { Metadata } from "next";
import Link from "next/link";
import { coverage } from "@/lib/programs";

export const metadata: Metadata = {
  title: "涵蓋範圍與來源",
  description: "已查核的中央二級機關、22 個縣市、局處盤點，以及自動更新會看的 API 與網站。",
};

const FLAG_LABEL = {
  yes: "有",
  no: "這次沒找到",
  unclear: "未確認",
} as const;

export default function CoveragePage() {
  return (
    <>
      <p className="text-sm tracking-[0.18em] text-seal">查核至 {coverage.verified_at}</p>
      <h1 className="mt-2 font-serif text-4xl">涵蓋了誰、資料從哪來</h1>
      <p className="mt-4 max-w-3xl leading-7 text-muted">
        第一次盤點對過行政院二級機關名錄與 22 個地方自治團體。「這次沒找到」只表示 2026-11-30
        的搜尋沒有看到 115–116 年對外 AI 補助徵件，不是保證以後不會辦。局處那一輪另外掃了 360 列，其中 31
        列有案、13 列仍不清楚。
      </p>

      <section className="mt-10">
        <h2 className="font-serif text-2xl">中央二級機關（{coverage.central_second_level.length}）</h2>
        <CoverageTable rows={coverage.central_second_level} />
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-2xl">所屬與其他機關</h2>
        <CoverageTable rows={[...coverage.central_subagencies, ...coverage.other_bodies]} />
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-2xl">22 個縣市</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          縣市這一列是第一輪結論。後面的局處表是第二輪。兩邊不一致時，以局處表裡已經對到計畫頁的為準。
        </p>
        <CoverageTable rows={coverage.local_governments} />
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-2xl">局處盤點</h2>
        <p className="mt-2 text-sm text-muted">
          共 {coverage.bureau_summary.rows} 列，有案 {coverage.bureau_summary.yes}、沒找到 {coverage.bureau_summary.no}
          、未確認 {coverage.bureau_summary.unclear}。
        </p>
        <div className="mt-4 max-w-full overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">縣市</th>
                <th className="px-3 py-2 font-medium">查過</th>
                <th className="px-3 py-2 font-medium">有案</th>
                <th className="px-3 py-2 font-medium">沒找到</th>
                <th className="px-3 py-2 font-medium">未確認</th>
                <th className="px-3 py-2 font-medium">有案的計畫</th>
              </tr>
            </thead>
            <tbody>
              {coverage.bureau_summary.by_county.map((county) => (
                <tr key={county.county} className="border-b border-line/70 align-top">
                  <td className="px-3 py-3 font-medium">{county.county}</td>
                  <td className="px-3 py-3">{county.checked}</td>
                  <td className="px-3 py-3">{county.yes}</td>
                  <td className="px-3 py-3">{county.no}</td>
                  <td className="px-3 py-3">{county.unclear}</td>
                  <td className="px-3 py-3">
                    {county.yes_programs.length === 0 ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <ul className="space-y-1">
                        {county.yes_programs.map((program) => (
                          <li key={`${program.bureau}-${program.name}`}>
                            {program.program_id ? (
                              <Link href={`/programs/${program.program_id}`} className="text-seal hover:underline">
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-2xl">執行單位</h2>
        <p className="mt-2 text-sm text-muted">這些單位常幫忙執行，多半不是核定機關。</p>
        <CoverageTable rows={coverage.operators} />
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-2xl">自動更新會看的頻道</h2>
        <div className="mt-4 max-w-full overflow-x-auto rounded-2xl border border-line bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">頻道</th>
                <th className="px-3 py-2 font-medium">類型</th>
                <th className="px-3 py-2 font-medium">頻率</th>
                <th className="px-3 py-2 font-medium">說明</th>
              </tr>
            </thead>
            <tbody>
              {coverage.channels.map((channel) => (
                <tr key={channel.id} className="border-b border-line/70 align-top">
                  <td className="px-3 py-3">
                    <a href={channel.url} className="text-pine hover:underline" target="_blank" rel="noreferrer">
                      {channel.name}
                    </a>
                  </td>
                  <td className="px-3 py-3">{channel.kind}</td>
                  <td className="px-3 py-3">{channel.cadence}</td>
                  <td className="px-3 py-3 text-muted">{channel.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function CoverageTable({ rows }: { rows: (typeof coverage.central_second_level) }) {
  return (
    <div className="mt-4 max-w-full overflow-x-auto rounded-2xl border border-line bg-card">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">機關</th>
            <th className="px-3 py-2 font-medium">結果</th>
            <th className="px-3 py-2 font-medium">件數</th>
            <th className="px-3 py-2 font-medium">管道</th>
            <th className="px-3 py-2 font-medium">備註</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.agency} className="border-b border-line/70 align-top">
              <td className="px-3 py-3 font-medium">
                {row.source_url ? (
                  <a href={row.source_url} className="hover:text-seal" target="_blank" rel="noreferrer">
                    {row.agency}
                  </a>
                ) : (
                  row.agency
                )}
              </td>
              <td className="px-3 py-3">{FLAG_LABEL[row.has_ai_program]}</td>
              <td className="px-3 py-3">{row.programs_count}</td>
              <td className="px-3 py-3 text-muted">{row.data_channel}</td>
              <td className="px-3 py-3 text-muted">{row.notes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
