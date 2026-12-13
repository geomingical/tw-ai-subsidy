"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Markdown } from "@/components/Markdown";

type Role = "user" | "assistant";

type ChatMessage = {
  role: Role;
  content: string;
};

const STARTERS = ["中小企業想導入 AI 工具", "桃園製造業智慧化", "新創研發補助", "個人學 AI 補助"];

export function ChatWidget() {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/chat")
      .then((response) => response.json())
      .then((payload: unknown) => {
        if (cancelled || !payload || typeof payload !== "object" || !("configured" in payload)) {
          return;
        }
        if (typeof payload.configured === "boolean") {
          setConfigured(payload.configured);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConfigured(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: scrollerRef.current.scrollHeight });
  }, [messages, pending]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending || configured === false) {
      return;
    }
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setDraft("");
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-8) }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "暫時無法對照清單，請稍後再試。";
        setError(message);
        return;
      }
      if (payload && typeof payload === "object" && "reply" in payload && typeof payload.reply === "string") {
        setMessages([...next, { role: "assistant", content: payload.reply }]);
        return;
      }
      setError("回覆格式無法讀取，請再送一次。");
    } catch {
      setError("連線中斷，請再試一次。");
    } finally {
      setPending(false);
    }
  }

  return (
    <div data-chat>
      <button
        type="button"
        className="fixed bottom-[max(20px,env(safe-area-inset-bottom))] right-5 z-40 inline-flex h-11 items-center gap-2 rounded-full bg-slate px-5 text-[14px] font-medium tracking-[0.08em] text-cream transition-colors hover:bg-ink"
        aria-expanded={open}
        aria-controls={titleId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={`dot ${open ? "bg-cream/60" : "bg-lemon"}`} aria-hidden="true" />
        {open ? "關閉問答" : "問補助"}
      </button>
      {open ? (
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          className="chat-panel fixed inset-x-3 bottom-[calc(max(20px,env(safe-area-inset-bottom))+56px)] z-40 flex max-h-[min(640px,calc(100dvh-6rem))] flex-col overflow-hidden rounded-[8px] sm:inset-x-auto sm:right-5 sm:w-[min(440px,calc(100vw-2rem))]"
        >
          <header className="flex items-start justify-between gap-3 bg-slate px-5 pb-3.5 pt-4 text-cream">
            <div className="min-w-0">
              <h2 id={titleId} className="font-serif text-[18px] font-semibold tracking-[0.04em] text-cream">
                問補助
              </h2>
              <p className="mt-0.5 text-[12.5px] leading-[1.6] text-cream/70">只根據本站已查核清單回答，不代替官方審核。</p>
            </div>
            <button
              type="button"
              aria-label="關閉問答"
              className="-mr-1.5 -mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[22px] leading-none text-cream/80 transition-colors hover:bg-cream/10 hover:text-cream"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>
          <div ref={scrollerRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-5">
            {configured === false ? (
              <div className="border-l-2 border-lemon bg-[#F7F3EC] px-3 py-3 text-[13.5px] leading-[1.7] text-ink">
                <p>問答還沒接上模型。</p>
                <p className="mt-2">
                  維護者需在 Vercel 設定 <code className="text-[12.5px]">GROQ_API_KEY</code> 或{" "}
                  <code className="text-[12.5px]">OPENROUTER_API_KEY</code>，這裡才會依清單回答。
                </p>
                <p className="mt-2 text-muted">現在仍可用目錄的搜尋與篩選。</p>
              </div>
            ) : messages.length === 0 ? (
              <div>
                <p className="text-[13.5px] leading-[1.7] text-muted">描述你的情況即可，例如公司規模、縣市，或想導入的工具。</p>
                <ul className="mt-3 border-t border-line">
                  {STARTERS.map((prompt) => (
                    <li key={prompt} className="border-b border-line">
                      <button
                        type="button"
                        className="flex w-full items-center justify-between py-2.5 text-left text-[14px] text-ink hover:text-terra"
                        onClick={() => send(prompt)}
                      >
                        {prompt}
                        <span aria-hidden="true" className="text-muted">
                          →
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`min-w-0 [overflow-wrap:anywhere] ${message.role === "user" ? "ml-auto w-fit max-w-[85%] rounded-[8px] rounded-br-[2px] bg-slate px-3.5 py-2 text-cream" : "chat-reply rounded-[6px] px-4 py-3"}`}
              >
                {message.role === "assistant" ? <Markdown text={message.content} /> : <p className="whitespace-pre-wrap text-[14px] leading-[1.7]">{message.content}</p>}
              </div>
            ))}
            {pending ? <p className="text-[13px] text-muted">正在對照已查核清單…</p> : null}
            {error ? <p className="text-[13px] text-berry">{error}</p> : null}
          </div>
          <form
            className="border-t border-slate/15 bg-[#F5EFE6] px-4 pb-3 pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              void send(draft);
            }}
          >
            <label className="sr-only" htmlFor="subsidy-chat-input">
              描述你的情況
            </label>
            <textarea
              id="subsidy-chat-input"
              ref={inputRef}
              value={draft}
              maxLength={1200}
              rows={2}
              disabled={configured === false || pending}
              placeholder={configured === false ? "尚未設定模型金鑰" : "例如：我是桃園 5 人軟體新創，想做 AI 產品"}
              className="w-full resize-none rounded-[6px] border border-slate/30 bg-white px-3 py-2 text-[14px] leading-[1.6] outline-none transition-shadow placeholder:text-ash focus:border-slate focus:shadow-[0_0_0_3px_rgb(52_62_72/0.14)] focus-visible:outline-none disabled:bg-paper"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send(draft);
                }
              }}
            />
            <div className="mt-2 flex items-center justify-between gap-3 text-[12px] text-muted">
              <span>Enter 送出，Shift+Enter 換行</span>
              <button
                type="submit"
                disabled={configured === false || pending || draft.trim().length === 0}
                className="rounded-full bg-slate px-4 py-1.5 text-[13px] text-cream transition-colors hover:bg-ink disabled:opacity-35"
              >
                送出
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}
