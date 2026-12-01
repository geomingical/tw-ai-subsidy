export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line">
      <div className="mx-auto max-w-6xl px-4 py-8 text-sm leading-6 text-muted">
        <p>
          資料最後查核日：<time dateTime="2026-11-30">2026年11月30日</time>
          。本站整理中央部會與 22 個縣市政府已核對過的 AI 相關補助，不是各機關的官方網站，也不代為受理申請。
        </p>
        <p className="mt-2">金額、資格、截止日與附件都以主辦機關最新公告為準。欄位沒查到的會留空，不估算。</p>
      </div>
    </footer>
  );
}
