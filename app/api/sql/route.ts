import { FARMSTAND_TABLES, MAX_QUESTION_CHARS, PRODUCT_CATEGORIES } from "@/lib/farmstand";

export const maxDuration = 30;

type Message = { role: "system" | "user"; content: string };

// Who can write the SQL, in the order they are tried. A provider needs its API
// key set; the keys are read here, on the server, and never reach the browser.
type Provider = {
  name: string;
  url: string;
  apiKey: string;
  body: (messages: Message[]) => unknown;
  read: (reply: Reply) => { text?: string; cutOff: boolean };
};

// The parts of each provider's reply that are used: Ollama's own format, and
// the OpenAI-style format DeepSeek speaks.
type Reply = {
  message?: { content?: string };
  done_reason?: string;
  choices?: { message?: { content?: string }; finish_reason?: string }[];
};

const MAX_ANSWER_TOKENS = 400;

function providers(): Provider[] {
  const list: Provider[] = [];
  if (process.env.OLLAMA_API_KEY) {
    list.push({
      name: "Ollama",
      url: process.env.OLLAMA_API_URL || "https://ollama.com/api/chat",
      apiKey: process.env.OLLAMA_API_KEY,
      body: (messages) => ({
        // The cheapest gpt-oss model: a question costs about $0.00004.
        model: process.env.OLLAMA_MODEL || "gpt-oss:20b",
        messages,
        stream: false,
        // One short query doesn't need a long reasoning pass, and reasoning is
        // billed as output. Models that can't turn it off use their lowest level.
        think: false,
        // temperature 0 keeps answers stable; the cap bounds what one request can cost.
        options: { temperature: 0, num_predict: MAX_ANSWER_TOKENS },
      }),
      read: (reply) => ({ text: reply?.message?.content, cutOff: reply?.done_reason === "length" }),
    });
  }
  if (process.env.DEEPSEEK_API_KEY) {
    list.push({
      name: "DeepSeek",
      url: "https://api.deepseek.com/chat/completions",
      apiKey: process.env.DEEPSEEK_API_KEY,
      body: (messages) => ({
        // deepseek-flash is DeepSeek V4.1 Flash, their fast model.
        model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
        messages,
        stream: false,
        // Its reasoning is on by default; without it an answer takes well under a second.
        thinking: { type: "disabled" },
        temperature: 0,
        max_tokens: MAX_ANSWER_TOKENS,
      }),
      read: (reply) => ({
        text: reply?.choices?.[0]?.message?.content,
        cutOff: reply?.choices?.[0]?.finish_reason === "length",
      }),
    });
  }
  return list;
}

// A provider that said it is out of credits is skipped for a while, so later
// questions don't each pay for a call that is known to fail.
const OUT_OF_CREDITS_PAUSE_MS = 10 * 60_000;
const outOfCreditsUntil = new Map<string, number>();

// Each visitor may ask this many new questions a minute. It is kept in memory,
// so it is a speed bump for a runaway script rather than a hard guarantee; the
// hard limit on spend is the prepaid balance of each provider's account.
const QUESTIONS_PER_MINUTE = 10;
const recentByVisitor = new Map<string, number[]>();

const SYSTEM_PROMPT = `You write SQL for farmstand.db, a small SQLite database for a community garden's farm stand.

Tables:
${FARMSTAND_TABLES.map((t) => `${t.name}(${t.columns})`).join("\n")}

Notes: products.category is one of ${PRODUCT_CATEGORIES.join(", ")}. Dates are ISO text (YYYY-MM-DD). For relative dates such as today, last week or this month, use SQLite's date('now', ...) functions. products.grower_id, orders.customer_id, order_items.order_id and order_items.product_id are foreign keys. Sales are quantity * unit_price.

Rules:
- Reply with exactly one SQLite query and nothing else: no explanation, no markdown, no code fences.
- Use only the tables and columns above. Never write statements that change data.
- Format it over a few short lines.
- The result is drawn as a small chart. For a breakdown or ranking, return one label column and one number column with plain names (for example month and total_sales), sorted sensibly, and at most 15 rows unless it is a series over time.
- If the request can't be answered from this schema, or isn't a question about this data, reply with a single SQL comment line starting with "-- " that says what farmstand.db can answer.`;

function underRateLimit(visitor: string): boolean {
  const now = Date.now();
  const recent = (recentByVisitor.get(visitor) ?? []).filter((time) => now - time < 60_000);
  const allowed = recent.length < QUESTIONS_PER_MINUTE;
  if (allowed) recent.push(now);
  if (recentByVisitor.size > 5000) recentByVisitor.clear();
  recentByVisitor.set(visitor, recent);
  return allowed;
}

const refuse = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

type Answer = { outcome: "sql"; sql: string } | { outcome: "out-of-credits" } | { outcome: "failed" };

async function ask(provider: Provider, question: string): Promise<Answer> {
  try {
    const res = await fetch(provider.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify(
        provider.body([
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: question },
        ])
      ),
    });

    // Both providers answer 402 when the prepaid balance is used up.
    if (res.status === 402) return { outcome: "out-of-credits" };
    if (!res.ok) {
      const reason = await res.text().catch(() => "");
      console.error(`SQL: ${provider.name} error ${res.status} ${res.statusText} ${reason.slice(0, 500)}`);
      return { outcome: "failed" };
    }

    const { text, cutOff } = provider.read((await res.json()) as Reply);
    // Models sometimes wrap a query in a code fence despite being asked not to.
    const sql = String(text ?? "")
      .replace(/^\s*```(?:sql)?\s*/i, "")
      .replace(/\s*```\s*$/, "")
      .trim();
    if (!sql || cutOff) {
      console.error(`SQL: ${provider.name} gave no usable query (cut off: ${cutOff})`);
      return { outcome: "failed" };
    }
    return { outcome: "sql", sql };
  } catch (error) {
    console.error(`SQL: ${provider.name} request failed:`, error);
    return { outcome: "failed" };
  }
}

// GET, so that Vercel's CDN can cache answers: the same question asked again,
// by anyone, is served from the cache and never reaches the model.
export async function GET(req: Request) {
  const configured = providers();
  if (!configured.length) return refuse("SQL writing is not configured", 503);

  // This endpoint spends the site's own credits, so only the page may call it.
  if (req.headers.get("sec-fetch-site") !== "same-origin") return refuse("Forbidden", 403);

  const question = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/\s+/g, " ");
  if (!question) return refuse("Question is required", 400);
  if (question.length > MAX_QUESTION_CHARS) return refuse("Question is too long", 413);

  const visitor = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!underRateLimit(visitor)) return refuse("Too many questions", 429);

  // Use the first provider that still has credits; when one runs out, move on
  // to the next. Any other failure ends the request: a provider being down is
  // not a reason to start spending the fallback's balance.
  const now = Date.now();
  const withCredits = configured.filter((p) => (outOfCreditsUntil.get(p.name) ?? 0) <= now);
  for (const provider of withCredits.length ? withCredits : configured) {
    const answer = await ask(provider, question);
    if (answer.outcome === "sql") {
      return new Response(answer.sql, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          // An hour in the visitor's browser, thirty days at the CDN.
          "Cache-Control": "public, max-age=3600, s-maxage=2592000",
        },
      });
    }
    if (answer.outcome === "failed") break;
    console.warn(`SQL: ${provider.name} is out of credits`);
    outOfCreditsUntil.set(provider.name, now + OUT_OF_CREDITS_PAUSE_MS);
  }
  return refuse("SQL writing is unavailable", 502);
}
