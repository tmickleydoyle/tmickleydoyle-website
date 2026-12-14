// A very small analytics agent. The loop is the whole harness:
//
//   ask the model -> it answers, or asks for tools -> run them -> tell it what
//   came back -> ask again
//
// The model lives behind /api/agent. The tools run here, in the visitor's
// browser, against the made-up farm stand database, so nothing the model writes
// is ever executed on the server.

import {
  MAX_MODEL_TURNS,
  MAX_TOOL_OUTPUT_CHARS,
  type AgentMessage,
  type AssistantMessage,
  type PreviousExchange,
  type QueryResult,
  type RunSql,
} from "@/lib/agent-protocol";
import { describeCall, runTool, type ToolOutcome } from "@/lib/agent-tools";

/** One tool call, for the terminal: what was asked for and what came back. */
export type TraceItem = {
  id: string;
  call: string;
  sql?: string;
  state: "running" | "done" | "failed";
  summary: string;
};

export type AgentAnswer = {
  /** The model's own words, or "" if it ran out of turns before answering. */
  answer: string;
  /** The rows behind the answer and the SQL that produced them. */
  sql?: string;
  result?: QueryResult;
  modelTurns: number;
  /** Start to finish, model and tools together. */
  ms: number;
};

export class AgentError extends Error {
  constructor(public readonly reason: "slow-down" | "unavailable" | "stopped") {
    super(reason);
  }
}

/** The two things the loop needs from outside: a model to ask and a database to query. */
export type AgentDeps = {
  askModel: (messages: AgentMessage[], previous?: PreviousExchange, signal?: AbortSignal) => Promise<AssistantMessage>;
  runSql: RunSql;
};

export type AgentOptions = {
  /** Called every time a tool call starts or ends. */
  onTrace?: (trace: TraceItem[]) => void;
  /** The question before this one, for follow-ups. */
  previous?: PreviousExchange;
  /** Abort to stop the run; it then throws AgentError("stopped"). */
  signal?: AbortSignal;
};

const TURN_TIMEOUT_MS = 40_000;
const RETRY_AFTER_MS = 600;

/** The caller's stop signal plus a time limit. Older browsers can't combine the two, and get the stop signal alone. */
function withTimeLimit(signal?: AbortSignal): AbortSignal {
  const limit = AbortSignal.timeout(TURN_TIMEOUT_MS);
  if (!signal) return limit;
  return "any" in AbortSignal ? AbortSignal.any([signal, limit]) : signal;
}

/** The model, as the browser reaches it. One retry if the server stumbles. */
export async function askOverHttp(
  messages: AgentMessage[],
  previous?: PreviousExchange,
  signal?: AbortSignal
): Promise<AssistantMessage> {
  for (let attempt = 1; ; attempt++) {
    let status = 0;
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages, previous }),
        signal: withTimeLimit(signal),
      });
      if (res.ok) return (await res.json()).message;
      status = res.status;
    } catch {
      // A dropped connection or a timeout: handled like a server error below.
    }
    if (signal?.aborted) throw new AgentError("stopped");
    if (status === 429) throw new AgentError("slow-down");
    // Anything else in the 4xx range is our own request being wrong; retrying won't help.
    if ((status >= 400 && status < 500) || attempt === 2) throw new AgentError("unavailable");
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
  }
}

/** Answer one question. */
export async function runAgent(question: string, deps: AgentDeps, options: AgentOptions = {}): Promise<AgentAnswer> {
  const { onTrace = () => {}, previous, signal } = options;
  const started = performance.now();
  const messages: AgentMessage[] = [{ role: "user", content: question }];
  const alreadyRun = new Map<string, ToolOutcome>();
  let trace: TraceItem[] = [];
  // What the reader will be shown: the last query that worked or, if the model
  // never ran one, the last table it peeked at.
  let shown: Pick<ToolOutcome, "result" | "sql" | "from"> = {};
  const finish = (answer: string, modelTurns: number): AgentAnswer => ({
    answer,
    sql: shown.sql,
    result: shown.result,
    modelTurns,
    ms: performance.now() - started,
  });

  for (let turn = 1; turn <= MAX_MODEL_TURNS; turn++) {
    if (signal?.aborted) throw new AgentError("stopped");
    const reply = await deps.askModel(messages, previous, signal);
    messages.push(reply);
    if (!reply.tool_calls?.length) return finish(reply.content.trim(), turn);

    for (const call of reply.tool_calls) {
      if (signal?.aborted) throw new AgentError("stopped");
      const item: TraceItem = { id: call.id, ...describeCall(call), state: "running", summary: "" };
      trace = [...trace, item];
      onTrace(trace);

      // A model that repeats itself gets told so, instead of the same rows again.
      const key = `${call.name}:${call.arguments}`;
      const before = alreadyRun.get(key);
      const outcome: ToolOutcome = before
        ? {
            ...before,
            forModel: `You already ran this, and it returned:\n${before.forModel}\nDon't run it again. Answer the question, or try something different.`,
            summary: "same as before",
          }
        : await runTool(call, deps.runSql);
      alreadyRun.set(key, before ?? outcome);

      if (outcome.result && (outcome.from === "query" || shown.from !== "query")) {
        shown = { result: outcome.result, sql: outcome.sql, from: outcome.from };
      }
      trace = trace.map((t) =>
        t === item ? { ...item, state: outcome.failed ? "failed" : "done", summary: outcome.summary } : t
      );
      onTrace(trace);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: outcome.forModel.slice(0, MAX_TOOL_OUTPUT_CHARS),
      });
    }
  }
  return finish("", MAX_MODEL_TURNS);
}
