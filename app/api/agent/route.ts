import { checkConversation, checkPrevious, nextTurn, providers } from "@/lib/agent-server";

// The model's side of the analyst in lib/agent.ts. Each request is one turn:
// the browser sends the conversation so far, and this returns what the model
// says next, an answer or a request for tools. The browser runs the tools, so
// nothing a model writes is executed here. The API keys never leave the server.

export const maxDuration = 30;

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

export async function POST(req: Request) {
  const configured = providers();
  if (!configured.length) return refuse("The analyst is not configured", 503);

  // This endpoint spends the site's own credits, so only the page may call it.
  if (req.headers.get("sec-fetch-site") !== "same-origin") return refuse("Forbidden", 403);

  let body: { messages?: unknown; previous?: unknown };
  try {
    body = await req.json();
  } catch {
    return refuse("Invalid JSON", 400);
  }
  const messages = checkConversation(body?.messages);
  if (!messages) return refuse("Invalid conversation", 400);

  const visitor = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!underRateLimit(visitor)) return refuse("Too many questions", 429);

  const message = await nextTurn(messages, checkPrevious(body?.previous), configured);
  if (!message) return refuse("The analyst is unavailable", 502);
  return Response.json({ message }, { headers: { "Cache-Control": "no-store" } });
}
