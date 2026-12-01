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
    <>
      <button
        type="button"
        className="seal-mark fixed bottom-5 right-5 z-40 rounded-full px-4 py-3 text-sm font-medium text-white shadow-card"
        aria-expanded={open}
        aria-controls={titleId}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "關閉問答" : "問補助"}
      </button>
      {open ? (
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="fixed inset-x-3 bottom-20 z-40 flex max-h-[min(720px,78vh)] flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-card sm:inset-x-auto sm:right-5 sm:w-[420px]"
        >
          <header className="border-b border-line px-4 py-3">
            <h2 id={titleId} className="font-serif text-lg">
              補助對照
            </h2>
            <p className="text-xs leading-5 text-muted">只根據本站已查核清單回答，不會代替官方審核。</p>
          </header>
          <div ref={scrollerRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {configured === false ? (
              <div className="rounded-xl bg-paper px-3 py-3 text-sm leading-6 text-ink">
                <p>問答還沒接上模型。</p>
                <p className="mt-2">
                  維護者要在 Vercel 設定 <code className="rounded bg-white px-1">GROQ_API_KEY</code> 或{" "}
                  <code className="rounded bg-white px-1">OPENROUTER_API_KEY</code> 之後，這裡才會依清單回答。
                </p>
                <p className="mt-2 text-muted">你現在仍可用目錄的搜尋與篩選。</p>
              </div>
            ) : messages.length === 0 ? (
              <div>
                <p className="text-sm leading-6 text-muted">用自己的情況描述即可，例如公司規模、縣市，或想導入的工具。</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {STARTERS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="rounded-full border border-line bg-white px-3 py-1.5 text-left text-sm hover:border-ink/30"
                      onClick={() => send(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`rounded-xl px-3 py-2 ${message.role === "user" ? "ml-8 bg-ink text-paper" : "mr-4 bg-paper text-ink"}`}
              >
                {message.role === "assistant" ? <Markdown text={message.content} /> : <p className="text-sm leading-6">{message.content}</p>}
              </div>
            ))}
            {pending ? <p className="text-sm text-muted">正在對照已查核清單…</p> : null}
            {error ? <p className="text-sm text-seal">{error}</p> : null}
          </div>
          <form
            className="border-t border-line p-3"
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
              className="w-full resize-none rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none ring-seal/30 focus:ring-2 disabled:bg-paper"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send(draft);
                }
              }}
            />
            <div className="mt-2 flex items-center justify-between text-xs text-muted">
              <span>Enter 送出，Shift+Enter 換行</span>
              <button
                type="submit"
                disabled={configured === false || pending || draft.trim().length === 0}
                className="rounded-full bg-ink px-3 py-1.5 text-sm text-paper disabled:opacity-40"
              >
                送出
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </>
  );
}
