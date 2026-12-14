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
  type ToolCall,
} from "@/lib/agent-protocol";
import { FARMSTAND_TABLES } from "@/lib/farmstand";
import { runSql, type QueryResult } from "@/lib/sql-engine";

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
  /** The last query that worked, and what it returned: the data behind the answer. */
  sql?: string;
  result?: QueryResult;
  modelTurns: number;
  /** Start to finish, model and tools together. */
  ms: number;
};

export class AgentError extends Error {
  constructor(public readonly reason: "slow-down" | "unavailable") {
    super(reason);
  }
}

const ROWS_FOR_THE_MODEL = 20;
const rowCount = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "row" : "rows"}`;
const schema = () => FARMSTAND_TABLES.map((t) => `${t.name}(${t.columns})`).join("\n");
const asText = ({ columns, rows }: QueryResult, limit: number) =>
  [columns.join(" | "), ...rows.slice(0, limit).map((row) => row.join(" | "))].join("\n");

type ToolOutcome = { forModel: string; summary: string; failed?: boolean; result?: QueryResult };

// The tools. Each returns what the model will read and a short line for the terminal.
async function runTool(call: ToolCall): Promise<ToolOutcome> {
  let args: { table?: unknown; sql?: unknown } = {};
  try {
    args = JSON.parse(call.arguments || "{}");
  } catch {
    // Arguments that aren't JSON are treated as none.
  }

  try {
    if (call.name === "list_tables") {
      const counts = await runSql(
        FARMSTAND_TABLES.map((t) => `SELECT COUNT(*) FROM ${t.name}`).join(" UNION ALL ")
      );
      const lines = FARMSTAND_TABLES.map((t, i) => `${t.name}(${t.columns}), ${counts.rows[i][0]} rows`);
      return { forModel: lines.join("\n"), summary: `${lines.length} tables` };
    }

    if (call.name === "sample_rows") {
      const table = FARMSTAND_TABLES.find((t) => t.name === args.table);
      if (!table) {
        return { forModel: `No such table. The tables are:\n${schema()}`, summary: "no such table", failed: true };
      }
      const sample = await runSql(`SELECT * FROM ${table.name} LIMIT 3`);
      return { forModel: asText(sample, 3), summary: rowCount(sample.rows.length) };
    }

    const result = await runSql(String(args.sql ?? ""));
    return {
      forModel: `${rowCount(result.total)}\n${asText(result, ROWS_FOR_THE_MODEL)}`,
      summary: `${rowCount(result.total)} in ${result.ms < 10 ? result.ms.toFixed(1) : Math.round(result.ms)} ms`,
      result,
    };
  } catch (error) {
    // A failed query isn't the end: the model gets the error and the real
    // column names, and usually fixes its own mistake on the next turn.
    const message = (error as Error).message;
    return { forModel: `${message}\nThe tables are:\n${schema()}`, summary: message, failed: true };
  }
}

function describeCall(call: ToolCall): Pick<TraceItem, "call" | "sql"> {
  let args: { table?: unknown; sql?: unknown } = {};
  try {
    args = JSON.parse(call.arguments || "{}");
  } catch {
    // Shown without arguments.
  }
  if (call.name === "run_sql") return { call: "run_sql", sql: String(args.sql ?? "").trim() };
  if (call.name === "sample_rows") return { call: `sample_rows(${String(args.table ?? "")})` };
  return { call: `${call.name}()` };
}

async function askModel(messages: AgentMessage[]): Promise<Extract<AgentMessage, { role: "assistant" }>> {
  const res = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages }),
  });
  if (res.status === 429) throw new AgentError("slow-down");
  if (!res.ok) throw new AgentError("unavailable");
  return (await res.json()).message;
}

/** Answer one question. `onTrace` is called every time a tool call starts or ends. */
export async function runAgent(
  question: string,
  onTrace: (trace: TraceItem[]) => void
): Promise<AgentAnswer> {
  const started = performance.now();
  const messages: AgentMessage[] = [{ role: "user", content: question }];
  let trace: TraceItem[] = [];
  let sql: string | undefined;
  let result: QueryResult | undefined;

  for (let turn = 1; turn <= MAX_MODEL_TURNS; turn++) {
    const reply = await askModel(messages);
    messages.push(reply);
    if (!reply.tool_calls?.length) {
      return { answer: reply.content.trim(), sql, result, modelTurns: turn, ms: performance.now() - started };
    }

    for (const call of reply.tool_calls) {
      const item: TraceItem = { id: call.id, ...describeCall(call), state: "running", summary: "" };
      trace = [...trace, item];
      onTrace(trace);

      const outcome = await runTool(call);
      if (outcome.result) {
        sql = item.sql;
        result = outcome.result;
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
  return { answer: "", sql, result, modelTurns: MAX_MODEL_TURNS, ms: performance.now() - started };
}
