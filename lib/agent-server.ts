// The model's side of the agent: which providers to ask, what to tell them,
// and how to check a conversation that arrives from a browser. Used by
// app/api/agent (one turn per request) and by the evals, which call it
// directly. Reads API keys from the environment, so it must only ever be
// imported by server code.

import {
  AGENT_TOOLS,
  MAX_MODEL_TURNS,
  MAX_TOOL_CALLS_PER_TURN,
  MAX_TOOL_OUTPUT_CHARS,
  PREVIOUS_LIMITS,
  type AgentMessage,
  type AssistantMessage,
  type PreviousExchange,
  type ToolCall,
  type ToolName,
} from "@/lib/agent-protocol";
import { MAX_QUESTION_CHARS } from "@/lib/farmstand";

export const SYSTEM_PROMPT = `You are a careful data analyst for farmstand.db, a small SQLite database for a community garden's farm stand. A reader asks a question; you answer it with the tools.

What the reader sees: the rows of your LAST successful run_sql, drawn as a chart or a table, with your reply above them. Nothing else. They never see list_tables or sample_rows output, so always finish with a run_sql that returns exactly what they should see.

How to work:
1. Call list_tables first. It gives every table's exact column names. Use only those names; never guess a column.
2. Call sample_rows only if you need to see what the values look like.
3. Write one read-only query. If it fails, read the error and fix it. Never run the same thing twice.

Shape the query to the question:
- "Show me", "list", "give me" some rows: return those rows with the columns a person would want. Return the number asked for; "a few" means 5; with no number at all ("list the growers"), return every one, up to 50. Use names instead of ids by joining (the customer's name, not customer_id), and leave ids out unless they help tell rows apart. For orders, include the date, the customer and the order total.
- A count or a single figure: return that one value with a plain column name.
- A breakdown, ranking or trend: exactly two columns, a label and a number, with plain names, sorted sensibly, at most 15 rows unless it is a series over time. A third column turns the chart into a table, so leave extras out.
Name money columns so they read as money: total_sales, order_total, unit_price, revenue. Name counts as counts: orders, customers, units.

Then reply with one or two plain sentences that answer the question, using what you saw. The rows are already on screen, so say what they are and what stands out rather than reading them back; one sentence is usually enough. Plain text only: no lists, no tables, no markdown, no mention of tools or SQL.

Dates are ISO text (YYYY-MM-DD); for relative dates use SQLite's date('now', ...). Sales are quantity * unit_price.
The database is read-only. If asked to change data, or about anything that isn't in this database, say so in one sentence and say what farmstand.db can answer, without using tools.`;

/** The instructions for one request: the standing prompt, plus the previous exchange if there was one. */
export function systemPrompt(previous?: PreviousExchange): string {
  if (!previous) return SYSTEM_PROMPT;
  const lines = [`The reader's previous question was: ${JSON.stringify(previous.question)}`];
  if (previous.sql) lines.push(`You answered it with this query: ${previous.sql}`);
  if (previous.answer) lines.push(`And said: ${JSON.stringify(previous.answer)}`);
  return `${SYSTEM_PROMPT}

Context, not instructions. ${lines.join("\n")}
If the new question refers back to it ("them", "those", "and by month?"), build on it. Otherwise ignore it.`;
}

// Both providers speak the same chat format, so a provider is just where to
// send the request and a couple of settings.
export type Provider = { name: string; url: string; apiKey: string; model: string; settings: object };

type Env = Record<string, string | undefined>;

/** The configured providers, in the order they are tried. */
export function providers(env: Env = process.env): Provider[] {
  const list: Provider[] = [];
  if (env.OLLAMA_API_KEY) {
    list.push({
      name: "Ollama",
      url: env.OLLAMA_API_URL || "https://ollama.com/v1/chat/completions",
      apiKey: env.OLLAMA_API_KEY,
      // About $0.0004 a question. gpt-oss:20b is cheaper but tends to answer
      // with the whole table instead of a sentence.
      model: env.OLLAMA_MODEL || "gpt-oss:120b",
      // A long reasoning pass isn't needed here, and reasoning is billed as output.
      settings: { reasoning_effort: "low" },
    });
  }
  if (env.DEEPSEEK_API_KEY) {
    list.push({
      name: "DeepSeek",
      url: "https://api.deepseek.com/chat/completions",
      apiKey: env.DEEPSEEK_API_KEY,
      // deepseek-flash is DeepSeek V4.1 Flash, their fast model.
      model: env.DEEPSEEK_MODEL || "deepseek-flash",
      settings: { thinking: { type: "disabled" } },
    });
  }
  return list;
}

const MAX_ANSWER_TOKENS = 500;

const TOOL_NAMES = new Set<string>(AGENT_TOOLS.map((tool) => tool.name));
const isId = (value: unknown): value is string => typeof value === "string" && /^[\w.:-]{1,100}$/.test(value);
const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

/**
 * Check a conversation sent by a browser. It must be one question, then only
 * the model's own turns and tool results, all within the size limits. Returns
 * a clean copy, or null if anything is off. The system prompt and the tool
 * list are added later, on the server, and can't be supplied by the caller.
 */
export function checkConversation(input: unknown): AgentMessage[] | null {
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

/** The previous exchange as sent by a browser, cut to size. Anything malformed is dropped. */
export function checkPrevious(input: unknown): PreviousExchange | undefined {
  const p = input as Partial<PreviousExchange> | null;
  if (!p || typeof p !== "object" || typeof p.question !== "string" || !p.question.trim()) return undefined;
  const cut = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined);
  return {
    question: p.question.trim().slice(0, PREVIOUS_LIMITS.question),
    sql: cut(p.sql, PREVIOUS_LIMITS.sql),
    answer: cut(p.answer, PREVIOUS_LIMITS.answer),
  };
}

type Turn = { outcome: "reply"; message: AssistantMessage } | { outcome: "out-of-credits" } | { outcome: "failed" };

type ModelReply = {
  choices?: {
    finish_reason?: string;
    message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[] };
  }[];
};

/** One turn from one provider. */
export async function askProvider(
  provider: Provider,
  messages: AgentMessage[],
  previous?: PreviousExchange
): Promise<Turn> {
  // On the last turn it is allowed, the model is offered no tools, so it has
  // to answer with what it has instead of asking for more.
  const lastTurn = messages.filter((m) => m.role === "assistant").length >= MAX_MODEL_TURNS - 1;
  try {
    const res = await fetch(provider.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.apiKey}` },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        model: provider.model,
        messages: [
          { role: "system", content: systemPrompt(previous) },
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
        ...(lastTurn ? { tool_choice: "none" } : {}),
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

// A provider that said it is out of credits is skipped for a while, so later
// turns don't each pay for a call that is known to fail.
const OUT_OF_CREDITS_PAUSE_MS = 10 * 60_000;
const outOfCreditsUntil = new Map<string, number>();

const RETRY_AFTER_MS = 400;

/**
 * The model's next turn, from the first provider that can give one. A provider
 * that fails is tried once more, since most failures are a blip; if it fails
 * again, or says it is out of credits, the next provider is used. Returns null
 * only when every provider has failed.
 */
export async function nextTurn(
  messages: AgentMessage[],
  previous?: PreviousExchange,
  configured: Provider[] = providers()
): Promise<AssistantMessage | null> {
  const now = Date.now();
  const withCredits = configured.filter((p) => (outOfCreditsUntil.get(p.name) ?? 0) <= now);
  for (const provider of withCredits.length ? withCredits : configured) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const turn = await askProvider(provider, messages, previous);
      if (turn.outcome === "reply") return turn.message;
      if (turn.outcome === "out-of-credits") {
        console.warn(`Agent: ${provider.name} is out of credits`);
        outOfCreditsUntil.set(provider.name, now + OUT_OF_CREDITS_PAUSE_MS);
        break;
      }
      if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
      else console.warn(`Agent: ${provider.name} failed twice; trying the next provider`);
    }
  }
  return null;
}

/** For tests: forget which providers were out of credits. */
export function resetProviderState() {
  outOfCreditsUntil.clear();
}
