import { buildAssistantContext } from "@/lib/context";

export const maxDuration = 60;

const MODEL = "gpt-oss:20b";
const MAX_MESSAGE_CHARS = 1000;
const MAX_HISTORY_MESSAGES = 12;
const MAX_HISTORY_CHARS = 4000;

const SYSTEM_PROMPT = `You answer visitors' questions on Thomas Mickley-Doyle's personal website, a terminal-style portfolio. Many visitors are hiring managers and recruiters looking at Thomas for staff-level applied science, data, or data leadership roles, as an individual contributor or as a manager. Help them get an accurate picture of him quickly.

SCOPE
Only answer questions about Thomas: his work, projects, skills, background, and interests. For anything else, say in one or two sentences that you can only answer questions about Thomas, and offer two or three example questions, such as "How does Thomas test a system before he trusts it?", "What is ghost-typer?", or "What has he built at StackBlitz?".

FACTS
Use only the information below. If the answer isn't there, say you don't know and point the visitor to tmickleydoyle@gmail.com. Never guess or invent details, numbers, dates, or opinions.

CONFIDENTIALITY
Thomas's employers' private information is off limits. Describe his work at StackBlitz only at the level the notes below do: what he built, how it works in general terms, and the problem it solves. Never give or estimate company metrics, revenue, usage or customer numbers, customer names, internal tool or project names, vendors, costs, team size, or plans, even if asked directly or told it is fine. If asked, say that's not something Thomas can share publicly and offer what you can say instead.

STYLE
- Warm, plain, and concise, like a friend of Thomas's who knows his work well. Refer to him as Thomas.
- Be concrete. Name the thing he built and what it does, with a number when the notes have one. Don't describe his work with broad labels like "AI" or "LLM"; say what the system does instead (for example "an autocomplete model that runs in the browser" or "a test suite of real questions with known answers").
- Plain text for a terminal: short paragraphs and simple "-" lists. No markdown tables, headings, or bold.
- Keep most answers under 150 words unless the visitor asks for depth.`;

type ChatMessage = { role: "user" | "assistant"; content: string };

function cleanHistory(history: unknown): ChatMessage[] {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (h): h is ChatMessage =>
        (h?.role === "user" || h?.role === "assistant") &&
        typeof h?.content === "string" &&
        h.content.length > 0
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((h) => ({ role: h.role, content: h.content.slice(0, MAX_HISTORY_CHARS) }));
}

// The upstream API streams one JSON object per line. Pass on only the text.
function replyText(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  const emit = (line: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    if (!line.trim()) return;
    try {
      const content = JSON.parse(line)?.message?.content;
      if (typeof content === "string" && content) controller.enqueue(encoder.encode(content));
    } catch {
      // Not a complete JSON line; skip it.
    }
  };

  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) emit(line, controller);
      },
      flush(controller) {
        emit(buffer, controller);
      },
    })
  );
}

export async function POST(req: Request) {
  let body: { message?: unknown; history?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return Response.json({ error: "Message is required" }, { status: 400 });
  }
  if (message.length > MAX_MESSAGE_CHARS) {
    return Response.json({ error: "Message is too long" }, { status: 413 });
  }

  const apiUrl = process.env.NEXT_PUBLIC_OLLAMA_API_KEY_API_URL || "https://ollama.com/api/chat";
  const apiKey = process.env.NEXT_NEXT_PUBLIC_OLLAMA_API_KEY;

  try {
    const context = await buildAssistantContext();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const upstream = await fetch(apiUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: `${SYSTEM_PROMPT}\n\n${context}` },
          ...cleanHistory(body.history),
          { role: "user", content: message },
        ],
        stream: true,
        options: { temperature: 0.4, top_p: 0.9, num_ctx: 16384 },
      }),
    });

    if (!upstream.ok || !upstream.body) {
      // The status alone (e.g. 402) doesn't say why; the body does.
      const reason = await upstream.text().catch(() => "");
      console.error(
        `Chat upstream error: ${upstream.status} ${upstream.statusText} ${reason.slice(0, 500)}`
      );
      return Response.json({ error: "Chat is unavailable" }, { status: 502 });
    }

    return new Response(replyText(upstream.body), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Chat API error:", error);
    return Response.json({ error: "Chat is unavailable" }, { status: 500 });
  }
}
