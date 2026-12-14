import { FARMSTAND_TABLES, MAX_QUESTION_CHARS } from "@/lib/farmstand";

export const maxDuration = 30;

// The cheapest gpt-oss model: a question costs about $0.00004.
const DEFAULT_MODEL = "gpt-oss:20b";

// Each visitor may ask this many new questions a minute. It is kept in memory,
// so it is a speed bump for a runaway script rather than a hard guarantee; the
// hard limit on spend is the prepaid balance of the Ollama account.
const QUESTIONS_PER_MINUTE = 10;
const recentByVisitor = new Map<string, number[]>();

const SYSTEM_PROMPT = `You write SQL for farmstand.db, a small SQLite database for a community garden's farm stand.

Tables:
${FARMSTAND_TABLES.map((t) => `${t.name}(${t.columns})`).join("\n")}

Notes: dates are ISO text (YYYY-MM-DD). For relative dates such as today, last week or this month, use SQLite's date('now', ...) functions. products.grower_id, orders.customer_id, order_items.order_id and order_items.product_id are foreign keys. Sales are quantity * unit_price.

Rules:
- Reply with exactly one SQLite query and nothing else: no explanation, no markdown, no code fences.
- Use only the tables and columns above. Never write statements that change data.
- Format it over a few short lines.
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

// GET, so that Vercel's CDN can cache answers: the same question asked again,
// by anyone, is served from the cache and never reaches the model.
export async function GET(req: Request) {
  const apiKey = process.env.OLLAMA_API_KEY;
  if (!apiKey) return refuse("SQL writing is not configured", 503);

  // This endpoint spends the site's own credits, so only the page may call it.
  if (req.headers.get("sec-fetch-site") !== "same-origin") return refuse("Forbidden", 403);

  const question = (new URL(req.url).searchParams.get("q") ?? "").trim().replace(/\s+/g, " ");
  if (!question) return refuse("Question is required", 400);
  if (question.length > MAX_QUESTION_CHARS) return refuse("Question is too long", 413);

  const visitor = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!underRateLimit(visitor)) return refuse("Too many questions", 429);

  try {
    const upstream = await fetch(process.env.OLLAMA_API_URL || "https://ollama.com/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL || DEFAULT_MODEL,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: question },
        ],
        stream: false,
        // One short query doesn't need a long reasoning pass, and reasoning is
        // billed as output. Models that can't turn it off use their lowest level.
        think: false,
        // temperature 0 keeps answers stable; the cap bounds what one request can cost.
        options: { temperature: 0, num_predict: 400 },
      }),
    });

    if (!upstream.ok) {
      const reason = await upstream.text().catch(() => "");
      console.error(`SQL upstream error: ${upstream.status} ${upstream.statusText} ${reason.slice(0, 500)}`);
      return refuse("SQL writing is unavailable", 502);
    }

    const reply = await upstream.json();
    // Models sometimes wrap a query in a code fence despite being asked not to.
    const sql = String(reply?.message?.content ?? "")
      .replace(/^\s*```(?:sql)?\s*/i, "")
      .replace(/\s*```\s*$/, "")
      .trim();
    if (!sql || reply?.done_reason === "length") {
      console.error(`SQL upstream gave no usable query (done_reason: ${reply?.done_reason})`);
      return refuse("SQL writing is unavailable", 502);
    }

    return new Response(sql, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        // An hour in the visitor's browser, thirty days at the CDN.
        "Cache-Control": "public, max-age=3600, s-maxage=2592000",
      },
    });
  } catch (error) {
    console.error("SQL API error:", error);
    return refuse("SQL writing is unavailable", 502);
  }
}
