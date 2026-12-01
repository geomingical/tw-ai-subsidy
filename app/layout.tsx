import type { Metadata, Viewport } from "next";
import { Fredoka, Noto_Sans_TC, Noto_Serif_TC } from "next/font/google";
import { ChatWidget } from "@/components/ChatWidget";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

const sans = Noto_Sans_TC({
  weight: ["400", "500", "700"],
  variable: "--font-sans",
  display: "swap",
  preload: false,
});

const serif = Noto_Serif_TC({
  weight: ["600", "700"],
  variable: "--font-serif",
  display: "swap",
  preload: false,
});

const numerals = Fredoka({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-num",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "台灣政府 AI 補助目錄",
    template: "%s｜台灣政府 AI 補助目錄",
  },
  description: "整理中央部會與 22 個縣市已查核的 AI 補助。非官方網站，申請請以各機關公告為準。",
};

export const viewport: Viewport = {
  themeColor: "#F7F2EA",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW" className={`${sans.variable} ${serif.variable} ${numerals.variable}`}>
      <body className="font-sans antialiased">
        <SiteHeader />
        <main className="mx-auto min-h-[70vh] max-w-page px-5 sm:px-8">{children}</main>
        <SiteFooter />
        <ChatWidget />
      </body>
    </html>
  );
}
