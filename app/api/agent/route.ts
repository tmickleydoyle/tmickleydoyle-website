import {
  AGENT_TOOLS,
  MAX_MODEL_TURNS,
  MAX_TOOL_CALLS_PER_TURN,
  MAX_TOOL_OUTPUT_CHARS,
  type AgentMessage,
  type ToolCall,
  type ToolName,
} from "@/lib/agent-protocol";
import { MAX_QUESTION_CHARS } from "@/lib/farmstand";

// The model's side of the analyst in lib/agent.ts. Each request is one turn:
// the browser sends the conversation so far, and this returns what the model
// says next, an answer or a request for tools. The browser runs the tools, so
// nothing a model writes is executed here. The API keys never leave the server.

export const maxDuration = 30;

const SYSTEM_PROMPT = `You are a careful data analyst for farmstand.db, a small SQLite database for a community garden's farm stand. Answer the question by using the tools.

How to work:
1. Call list_tables first. It gives every table's exact column names. Use only those names; never guess a column.
2. If you need to see what the values look like, call sample_rows.
3. Run one read-only SQL query that answers the question. If it fails, read the error and fix the query.
4. Shape the final query for a small chart: one label column and one number column with plain names, sorted sensibly, at most 15 rows unless it is a series over time.
5. Then reply with one or two plain sentences that answer the question using the numbers you saw. The rows are shown to the reader as a chart, so never list them. Plain text only: no markdown, and no mention of tools or SQL.

Dates are ISO text (YYYY-MM-DD); for relative dates use SQLite's date('now', ...). Sales are quantity * unit_price.
If the question is not about this data, say in one sentence what farmstand.db can answer, without using tools.`;

// Both providers speak the same chat format, so a provider is just where to
// send the request and a couple of settings.
type Provider = { name: string; url: string; apiKey: string; model: string; settings: object };

function providers(): Provider[] {
  const list: Provider[] = [];
  if (process.env.OLLAMA_API_KEY) {
    list.push({
      name: "Ollama",
      url: process.env.OLLAMA_API_URL || "https://ollama.com/v1/chat/completions",
      apiKey: process.env.OLLAMA_API_KEY,
      // About $0.0004 a question. gpt-oss:20b is cheaper but tends to answer
      // with the whole table instead of a sentence.
      model: process.env.OLLAMA_MODEL || "gpt-oss:120b",
      // A long reasoning pass isn't needed here, and reasoning is billed as output.
      settings: { reasoning_effort: "low" },
    });
  }
  if (process.env.DEEPSEEK_API_KEY) {
    list.push({
      name: "DeepSeek",
      url: "https://api.deepseek.com/chat/completions",
      apiKey: process.env.DEEPSEEK_API_KEY,
      // deepseek-flash is DeepSeek V4.1 Flash, their fast model.
      model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
      settings: { thinking: { type: "disabled" } },
    });
  }
  return list;
}

const MAX_ANSWER_TOKENS = 500;

// A provider that said it is out of credits is skipped for a while, so later
// turns don't each pay for a call that is known to fail.
const OUT_OF_CREDITS_PAUSE_MS = 10 * 60_000;
const outOfCreditsUntil = new Map<string, number>();

// Each visitor may use this many model turns a minute, enough for several
// questions. It is kept in memory, so it is a speed bump for a runaway script
// rather than a hard guarantee; the hard limit on spend is the prepaid balance
// of each provider's account.
const TURNS_PER_MINUTE = 40;
const recentByVisitor = new Map<string, number[]>();

function underRateLimit(visitor: string): boolean {
  const now = Date.now();
  const recent = (recentByVisitor.get(visitor) ?? []).filter((time) => now - time < 60_000);
  const allowed = recent.length < TURNS_PER_MINUTE;
  if (allowed) recent.push(now);
  if (recentByVisitor.size > 5000) recentByVisitor.clear();
  recentByVisitor.set(visitor, recent);
  return allowed;
}

const refuse = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

const TOOL_NAMES = new Set<string>(AGENT_TOOLS.map((tool) => tool.name));
const isId = (value: unknown): value is string => typeof value === "string" && /^[\w.:-]{1,100}$/.test(value);
const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

// The conversation comes from the browser, so it is checked piece by piece:
// one question at the start, then only the model's own turns and tool results,
// all within the size limits. The system prompt and the tool list are added
// here and can't be supplied by the caller.
function checked(input: unknown): AgentMessage[] | null {
  if (!Array.isArray(input) || !input.length || input.length > 1 + MAX_MODEL_TURNS * (1 + MAX_TOOL_CALLS_PER_TURN)) {
    return null;
  }
  const messages: AgentMessage[] = [];
  let modelTurns = 0;
  for (const [i, m] of input.entries()) {
    if (i === 0) {
      if (m?.role !== "user" || !isText(m.content, MAX_QUESTION_CHARS) || !m.content.trim()) return null;
      messages.push({ role: "user", content: m.content.trim() });
    } else if (m?.role === "assistant") {
      if ((modelTurns += 1) >= MAX_MODEL_TURNS || !isText(m.content, 2000)) return null;
      const calls: unknown[] = Array.isArray(m.tool_calls) ? m.tool_calls : [];
      if (calls.length > MAX_TOOL_CALLS_PER_TURN) return null;
      const tool_calls: ToolCall[] = [];
      for (const call of calls as Partial<ToolCall>[]) {
        if (!isId(call?.id) || !TOOL_NAMES.has(String(call.name)) || !isText(call.arguments, 3000)) return null;
        tool_calls.push({ id: call.id, name: call.name as ToolName, arguments: call.arguments });
      }
      messages.push({ role: "assistant", content: m.content, ...(tool_calls.length ? { tool_calls } : {}) });
    } else if (m?.role === "tool") {
      if (!isId(m.tool_call_id) || !isText(m.content, MAX_TOOL_OUTPUT_CHARS)) return null;
      messages.push({ role: "tool", tool_call_id: m.tool_call_id, content: m.content });
    } else {
      return null;
    }
  }
  return messages;
}

type Turn = { outcome: "reply"; message: AgentMessage } | { outcome: "out-of-credits" } | { outcome: "failed" };

type ModelReply = {
  choices?: {
    finish_reason?: string;
    message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[] };
  }[];
};

async function ask(provider: Provider, messages: AgentMessage[]): Promise<Turn> {
  try {
    const res = await fetch(provider.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.apiKey}` },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        model: provider.model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...messages.map((m) =>
            m.role === "assistant" && m.tool_calls
              ? {
                  ...m,
                  tool_calls: m.tool_calls.map((call) => ({
                    id: call.id,
                    type: "function",
                    function: { name: call.name, arguments: call.arguments },
                  })),
                }
              : m
          ),
        ],
        tools: AGENT_TOOLS.map((tool) => ({ type: "function", function: tool })),
        stream: false,
        // temperature 0 keeps answers stable; the cap bounds what one turn can cost.
        temperature: 0,
        max_tokens: MAX_ANSWER_TOKENS,
        ...provider.settings,
      }),
    });

    // Both providers answer 402 when the prepaid balance is used up.
    if (res.status === 402) return { outcome: "out-of-credits" };
    if (!res.ok) {
      const reason = await res.text().catch(() => "");
      console.error(`Agent: ${provider.name} error ${res.status} ${res.statusText} ${reason.slice(0, 500)}`);
      return { outcome: "failed" };
    }

    const choice = ((await res.json()) as ModelReply).choices?.[0];
    const tool_calls: ToolCall[] = [];
    for (const call of choice?.message?.tool_calls?.slice(0, MAX_TOOL_CALLS_PER_TURN) ?? []) {
      const args = call.function?.arguments;
      if (!isId(call.id) || !TOOL_NAMES.has(String(call.function?.name))) continue;
      tool_calls.push({
        id: call.id,
        name: call.function?.name as ToolName,
        arguments: typeof args === "string" ? args : JSON.stringify(args ?? {}),
      });
    }
    const content = (choice?.message?.content ?? "").slice(0, 2000);
    if (!content.trim() && !tool_calls.length) {
      console.error(`Agent: ${provider.name} gave an empty turn (finish: ${choice?.finish_reason})`);
      return { outcome: "failed" };
    }
    return {
      outcome: "reply",
      message: { role: "assistant", content, ...(tool_calls.length ? { tool_calls } : {}) },
    };
  } catch (error) {
    console.error(`Agent: ${provider.name} request failed:`, error);
    return { outcome: "failed" };
  }
}

export async function POST(req: Request) {
  const configured = providers();
  if (!configured.length) return refuse("The analyst is not configured", 503);

  // This endpoint spends the site's own credits, so only the page may call it.
  if (req.headers.get("sec-fetch-site") !== "same-origin") return refuse("Forbidden", 403);

  let body: { messages?: unknown };
  try {
    body = await req.json();
  } catch {
    return refuse("Invalid JSON", 400);
  }
  const messages = checked(body?.messages);
  if (!messages) return refuse("Invalid conversation", 400);

  const visitor = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!underRateLimit(visitor)) return refuse("Too many questions", 429);

  // Use the first provider that still has credits; when one runs out, move on
  // to the next. Any other failure ends the request: a provider being down is
  // not a reason to start spending the fallback's balance.
  const now = Date.now();
  const withCredits = configured.filter((p) => (outOfCreditsUntil.get(p.name) ?? 0) <= now);
  for (const provider of withCredits.length ? withCredits : configured) {
    const turn = await ask(provider, messages);
    if (turn.outcome === "reply") {
      return Response.json({ message: turn.message }, { headers: { "Cache-Control": "no-store" } });
    }
    if (turn.outcome === "failed") break;
    console.warn(`Agent: ${provider.name} is out of credits`);
    outOfCreditsUntil.set(provider.name, now + OUT_OF_CREDITS_PAUSE_MS);
  }
  return refuse("The analyst is unavailable", 502);
}
