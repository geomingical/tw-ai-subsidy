import { z } from "zod";
import { buildCatalog, systemPrompt } from "@/lib/advisor";
import { programs } from "@/lib/programs";

export const runtime = "nodejs";

const hits = new Map<string, number[]>();

const BodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1200),
      }),
    )
    .min(1)
    .max(8),
});

const ReplySchema = z.object({ reply: z.string().min(1).max(4000) });

type ProviderName = "groq" | "openrouter";

function configuredProvider(): { name: ProviderName; url: string; model: string; key: string } | null {
  const forced = process.env.LLM_PROVIDER?.trim().toLowerCase();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const groq = groqKey
    ? {
        name: "groq" as const,
        url: "https://api.groq.com/openai/v1/chat/completions",
        model: process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
        key: groqKey,
      }
    : null;
  const openrouter = openrouterKey
    ? {
        name: "openrouter" as const,
        url: "https://openrouter.ai/api/v1/chat/completions",
        model: process.env.OPENROUTER_MODEL?.trim() || "meta-llama/llama-3.3-70b-instruct:free",
        key: openrouterKey,
      }
    : null;
  if (forced === "groq") {
    return groq;
  }
  if (forced === "openrouter") {
    return openrouter;
  }
  return groq ?? openrouter;
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function allow(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((stamp) => now - stamp < 60_000);
  if (recent.length >= 15) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  return true;
}

function guardLinks(reply: string): string {
  const ids = new Set(programs.map((program) => program.id));
  return reply.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (full, label: string, href: string) => {
    if (href.startsWith("/programs/")) {
      const id = href.slice("/programs/".length).split(/[?#]/)[0] ?? "";
      if (!ids.has(id)) {
        return `${label}（目錄中沒有這筆，已略去連結）`;
      }
      return full;
    }
    if (href.startsWith("https://") || href.startsWith("http://")) {
      return full;
    }
    return label;
  });
}

function readReply(raw: string): string | null {
  const trimmed = raw.trim();
  const direct = ReplySchema.safeParse(parseJson(trimmed));
  if (direct.success) {
    return direct.data.reply;
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const sliced = ReplySchema.safeParse(parseJson(trimmed.slice(start, end + 1)));
    if (sliced.success) {
      return sliced.data.reply;
    }
  }
  if (trimmed.length > 0 && !trimmed.startsWith("{")) {
    return trimmed.slice(0, 4000);
  }
  return null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function GET() {
  return Response.json({ configured: configuredProvider() !== null });
}

export async function POST(request: Request) {
  if (!allow(clientIp(request))) {
    return Response.json({ error: "請稍後再試。每分鐘最多 15 則。" }, { status: 429 });
  }
  const provider = configuredProvider();
  if (!provider) {
    return Response.json(
      { error: "問答尚未啟用。請設定 GROQ_API_KEY 或 OPENROUTER_API_KEY。" },
      { status: 503 },
    );
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success || parsed.data.messages.at(-1)?.role !== "user") {
    return Response.json({ error: "請用繁體中文描述你的情況，單則最多 1200 字。" }, { status: 400 });
  }
  const latestUser = [...parsed.data.messages].reverse().find((message) => message.role === "user");
  const catalog = buildCatalog(programs, latestUser?.content ?? "", new Date());
  const headers: Record<string, string> = {
    Authorization: `Bearer ${provider.key}`,
    "Content-Type": "application/json",
  };
  if (provider.name === "openrouter") {
    headers["HTTP-Referer"] = "https://tw-ai-subsidy.vercel.app";
    headers["X-Title"] = "台灣政府 AI 補助";
  }
  let upstream: Response;
  try {
    upstream = await fetch(provider.url, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.2,
        messages: [
          { role: "system", content: systemPrompt(catalog) },
          ...parsed.data.messages.map((message) => ({ role: message.role, content: message.content })),
        ],
      }),
    });
  } catch {
    return Response.json({ error: "問答服務暫時連不上，請稍後再試。" }, { status: 502 });
  }
  if (!upstream.ok) {
    console.error("chat upstream", provider.name, upstream.status);
    return Response.json({ error: "問答服務暫時無法回答，請稍後再試。" }, { status: 502 });
  }
  const payload: unknown = await upstream.json().catch(() => null);
  const content = readContent(payload);
  if (!content) {
    return Response.json({ error: "問答服務沒有回傳可用內容。" }, { status: 502 });
  }
  const reply = readReply(content);
  if (!reply) {
    return Response.json({ error: "問答服務的回覆無法讀取。" }, { status: 502 });
  }
  return Response.json({ reply: guardLinks(reply), provider: provider.name });
}

function readContent(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || !("choices" in payload)) {
    return null;
  }
  const choices = payload.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    return null;
  }
  const first: unknown = choices[0];
  if (!first || typeof first !== "object" || !("message" in first)) {
    return null;
  }
  const message = first.message;
  if (!message || typeof message !== "object" || !("content" in message)) {
    return null;
  }
  return typeof message.content === "string" ? message.content : null;
}
