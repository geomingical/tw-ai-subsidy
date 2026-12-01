import { Directory } from "@/components/Directory";
import { meta, programs } from "@/lib/programs";

export default function HomePage() {
  return (
    <>
      <section className="pt-10 sm:pt-14">
        <h1 className="font-serif text-[34px] font-bold leading-[1.25] tracking-[0.02em] text-ink sm:text-[52px]">
          台灣政府 AI 補助
        </h1>
        <p className="mt-3 text-[15px] leading-[1.7] text-muted sm:text-[16px]">
          中央部會與 22 縣市的人工智慧補助，每筆都連回官方公告。
        </p>
      </section>
      <Directory programs={programs} initialNow={new Date().toISOString()} verifiedOn={meta.last_verified} />
    </>
  );
}
