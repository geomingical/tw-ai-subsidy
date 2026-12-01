import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-20">
      <p className="k">404</p>
      <h1 className="mt-2 font-serif text-[30px] font-semibold text-ink">找不到這個頁面</h1>
      <p className="mt-2 text-muted">計畫可能尚未收錄，或網址有誤。</p>
      <Link href="/" className="link mt-6 inline-block">
        回到目錄
      </Link>
    </div>
  );
}
