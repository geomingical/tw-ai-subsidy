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

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

type AttemptResult =
  | { ok: true; reply: string }
  | { ok: false; status: number | string; body: string };

const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_GROQ_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";
const DEFAULT_OPENROUTER_MODEL = "openrouter/free";
const FALLBACK_OPENROUTER_MODEL = "google/gemma-4-31b-it:free";

const REQUEST_TIMEOUT_MS = 25_000;
/** Groq budget (all Groq attempts + discovery) when OpenRouter is available afterwards. */
const GROQ_PHASE_BUDGET_MS = 12_000;
const GROQ_ATTEMPT_TIMEOUT_MS = 9_000;
const DISCOVERY_TIMEOUT_MS = 4_000;
const TOTAL_BUDGET_MS = 50_000;
const MIN_ATTEMPT_MS = 1_500;

const DISCOVERY_TTL_MS = 60 * 60 * 1000;
const MAX_DISCOVERED_ATTEMPTS = 2;
const EXCLUDED_MODEL = /whisper|tts|guard|embed|moderation|playai|vision|distil|compound|orpheus|safeguard|prompt-guard/i;
const MODEL_PREFERENCE = [/qwen/i, /llama-4/i, /llama-3/i, /gemma/i, /gpt-oss/i, /kimi/i];

const GroqModelsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      active: z.boolean().optional(),
      context_window: z.number().optional(),
    }),
  ),
});

let groqDiscovery: { ids: string[]; at: number } | null = null;
let lastWorkingGroqModel: string | null = null;

function providerKey(name: ProviderName): string | undefined {
  const raw = name === "groq" ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;
  return raw?.trim() || undefined;
}

/** Ordered providers to try; LLM_PROVIDER forces a single one. */
function providerOrder(): ProviderName[] {
  const forced = process.env.LLM_PROVIDER?.trim().toLowerCase();
  const candidates: ProviderName[] =
    forced === "groq" || forced === "openrouter" ? [forced] : ["groq", "openrouter"];
  return candidates.filter((name) => providerKey(name) !== undefined);
}

function logFailure(provider: ProviderName, model: string, status: number | string): void {
  console.error("chat upstream", provider, model, status);
}

async function attempt(
  provider: ProviderName,
  url: string,
  key: string,
  model: string,
  messages: ChatMessage[],
  timeoutMs: number,
): Promise<AttemptResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://tw-ai-subsidy.vercel.app";
    headers["X-Title"] = "Taiwan Gov AI Subsidy Directory"; // HTTP headers must be ByteString (ASCII); CJK here makes fetch throw
  }
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ model, temperature: 0.2, messages }),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { ok: false, status: timedOut ? "timeout" : "network", body: "" };
  }
  if (!upstream.ok) {
    const body = await upstream.text().catch(() => "");
    return { ok: false, status: upstream.status, body };
  }
  const payload: unknown = await upstream.json().catch(() => null);
  const content = readContent(payload);
  if (!content) {
    return { ok: false, status: "empty", body: "" };
  }
  const reply = readReply(content);
  if (!reply) {
    return { ok: false, status: "unreadable", body: "" };
  }
  return { ok: true, reply };
}

function isModelMissing(result: AttemptResult): boolean {
  if (result.ok) {
    return false;
  }
  if (result.status === 404) {
    return true;
  }
  return result.status === 400 && /model_not_found|decommissioned/i.test(result.body);
}

function rankGroqModels(models: z.infer<typeof GroqModelsSchema>["data"]): string[] {
  const preference = (id: string): number => {
    const index = MODEL_PREFERENCE.findIndex((pattern) => pattern.test(id));
    return index === -1 ? MODEL_PREFERENCE.length : index;
  };
  return models
    .filter((model) => model.active !== false && !EXCLUDED_MODEL.test(model.id))
    .sort(
      (a, b) =>
        preference(a.id) - preference(b.id) || (b.context_window ?? 0) - (a.context_window ?? 0),
    )
    .map((model) => model.id);
}

async function discoverGroqModels(key: string, timeoutMs: number): Promise<string[]> {
  if (groqDiscovery && Date.now() - groqDiscovery.at < DISCOVERY_TTL_MS) {
    return groqDiscovery.ids;
  }
  try {
    const response = await fetch(GROQ_MODELS_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      logFailure("groq", "models", response.status);
      return [];
    }
    const parsed = GroqModelsSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) {
      logFailure("groq", "models", "unparseable");
      return [];
    }
    groqDiscovery = { ids: rankGroqModels(parsed.data.data), at: Date.now() };
    return groqDiscovery.ids;
  } catch {
    logFailure("groq", "models", "network");
    return [];
  }
}

/** Remaining ms before `deadline`, capped at `cap`; null if too little time is left to try. */
function timeLeft(deadline: number, cap: number): number | null {
  const remaining = Math.min(deadline - Date.now(), cap);
  return remaining >= MIN_ATTEMPT_MS ? remaining : null;
}

async function runGroq(key: string, messages: ChatMessage[], deadline: number, hasFallback: boolean): Promise<string | null> {
  const phaseDeadline = hasFallback ? Math.min(deadline, Date.now() + GROQ_PHASE_BUDGET_MS) : deadline;
  const attemptCap = hasFallback ? GROQ_ATTEMPT_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
  const primary = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;

  const firstTimeout = timeLeft(phaseDeadline, attemptCap);
  if (firstTimeout === null) {
    return null;
  }
  const first = await attempt("groq", GROQ_CHAT_URL, key, primary, messages, firstTimeout);
  if (first.ok) {
    return first.reply;
  }
  logFailure("groq", primary, first.status);
  if (!isModelMissing(first)) {
    return null;
  }

  const discoveryTimeout = timeLeft(phaseDeadline, DISCOVERY_TIMEOUT_MS);
  if (discoveryTimeout === null) {
    return null;
  }
  const discovered = await discoverGroqModels(key, discoveryTimeout);
  const ordered =
    lastWorkingGroqModel && discovered.includes(lastWorkingGroqModel)
      ? [lastWorkingGroqModel, ...discovered.filter((id) => id !== lastWorkingGroqModel)]
      : discovered;
  const candidates = ordered.filter((id) => id !== primary).slice(0, MAX_DISCOVERED_ATTEMPTS);

  for (const model of candidates) {
    const timeout = timeLeft(phaseDeadline, attemptCap);
    if (timeout === null) {
      return null;
    }
    const result = await attempt("groq", GROQ_CHAT_URL, key, model, messages, timeout);
    if (result.ok) {
      lastWorkingGroqModel = model;
      return result.reply;
    }
    logFailure("groq", model, result.status);
  }
  return null;
}

async function runOpenRouter(key: string, messages: ChatMessage[], deadline: number): Promise<string | null> {
  const primary = process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
  const models = [...new Set([primary, FALLBACK_OPENROUTER_MODEL])];
  for (const model of models) {
    const timeout = timeLeft(deadline, REQUEST_TIMEOUT_MS);
    if (timeout === null) {
      return null;
    }
    const result = await attempt("openrouter", OPENROUTER_CHAT_URL, key, model, messages, timeout);
    if (result.ok) {
      return result.reply;
    }
    logFailure("openrouter", model, result.status);
  }
  return null;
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
  const linked = reply.replace(
    /(?<![(\[])(https?:\/\/[^\s<>（）()\[\]，。、]+)/g,
    (url: string) => `[官方公告](${url})`,
  );
  return linked.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (full, label: string, href: string) => {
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
  return Response.json({ configured: providerOrder().length > 0 });
}

export async function POST(request: Request) {
  if (!allow(clientIp(request))) {
    return Response.json({ error: "請稍後再試。每分鐘最多 15 則。" }, { status: 429 });
  }
  const order = providerOrder();
  if (order.length === 0) {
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
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt(catalog) },
    ...parsed.data.messages.map((message) => ({ role: message.role, content: message.content })),
  ];

  const deadline = Date.now() + TOTAL_BUDGET_MS;
  for (const [index, name] of order.entries()) {
    const key = providerKey(name);
    if (!key) {
      continue;
    }
    const reply =
      name === "groq"
        ? await runGroq(key, messages, deadline, index < order.length - 1)
        : await runOpenRouter(key, messages, deadline);
    if (reply) {
      return Response.json({ reply: guardLinks(reply), provider: name });
    }
  }
  return Response.json({ error: "問答服務暫時無法回答，請稍後再試。" }, { status: 502 });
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
