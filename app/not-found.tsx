import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16">
      <h1 className="font-serif text-3xl">找不到這個頁面</h1>
      <p className="mt-3 text-muted">計畫可能尚未收錄，或網址有誤。</p>
      <Link href="/" className="mt-6 inline-block text-seal hover:underline">
        回到目錄
      </Link>
    </div>
  );
}
