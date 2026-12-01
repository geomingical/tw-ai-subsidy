import { Directory } from "@/components/Directory";
import { listItems } from "@/lib/programs";

export default function HomePage() {
  return (
    <>
      <p className="text-sm tracking-[0.18em] text-seal">查核至 2026-11-30</p>
      <h1 className="mt-2 max-w-3xl font-serif text-4xl leading-tight text-ink sm:text-5xl">找得到出處的 AI 補助目錄</h1>
      <p className="mt-4 max-w-2xl text-base leading-7 text-muted">
        收錄中央與地方政府已核對過的人工智慧相關補助、獎勵與輔導。每筆都連到官方頁面。沒有從公告讀到的金額或截止日會留空。
      </p>
      <div className="mt-8">
        <Directory items={listItems} initialNow={new Date().toISOString()} />
      </div>
    </>
  );
}
