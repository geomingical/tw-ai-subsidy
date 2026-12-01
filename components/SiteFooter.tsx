import { meta } from "@/lib/programs";

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-24 max-w-page px-5 pb-28 sm:px-8">
      <div className="flex flex-col gap-2 border-t border-line pt-5 text-[12.5px] leading-[1.8] text-muted sm:flex-row sm:justify-between sm:gap-8">
        <p>
          資料來源：中央部會與縣市政府公開公告，最後核對{" "}
          <time className="tnum" dateTime={meta.last_verified}>
            {meta.last_verified}
          </time>
          。非官方網站，不代為受理申請。
        </p>
        <p className="shrink-0">金額、資格、截止日以主辦機關最新公告為準。</p>
      </div>
    </footer>
  );
}
