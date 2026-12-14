import { beforeAll, describe, expect, test, vi } from "vitest";
import { AgentError, runAgent, type AgentDeps, type TraceItem } from "@/lib/agent";
import {
  MAX_MODEL_TURNS,
  MAX_TOOL_OUTPUT_CHARS,
  type AgentMessage,
  type AssistantMessage,
  type RunSql,
  type ToolName,
} from "@/lib/agent-protocol";
import { createDatabase } from "./helpers/database";

// The loop is tested with the real tools on the real database and a scripted
// model: each test says what the model "replies" turn by turn.

let runSql: RunSql;
beforeAll(async () => {
  ({ runSql } = await createDatabase());
});

let nextId = 0;
const asks = (name: ToolName, args: object = {}): AssistantMessage => ({
  role: "assistant",
  content: "",
  tool_calls: [{ id: `call_${(nextId += 1)}`, name, arguments: JSON.stringify(args) }],
});
const says = (content: string): AssistantMessage => ({ role: "assistant", content });

/** A model that gives these replies in order, and remembers what it was sent. */
function scripted(...replies: AssistantMessage[]) {
  const seen: AgentMessage[][] = [];
  const askModel = vi.fn<AgentDeps["askModel"]>(async (messages) => {
    seen.push(structuredClone(messages));
    const reply = replies[seen.length - 1];
    if (!reply) throw new Error("the script ran out of replies");
    return reply;
  });
  return { askModel, seen };
}
const lastToolMessage = (messages: AgentMessage[]) => messages.findLast((m) => m.role === "tool")?.content ?? "";

describe("runAgent", () => {
  test("looks, queries, answers", async () => {
    const model = scripted(
      asks("list_tables"),
      asks("run_sql", { sql: "SELECT COUNT(*) AS growers FROM growers" }),
      says("There are 8 growers.")
    );
    const traces: TraceItem[][] = [];
    const run = await runAgent("how many growers are there", { askModel: model.askModel, runSql }, { onTrace: (t) => traces.push(t) });

    expect(run).toMatchObject({ answer: "There are 8 growers.", sql: "SELECT COUNT(*) AS growers FROM growers", modelTurns: 3 });
    expect(run.result?.rows).toEqual([[8]]);
    // The model was sent the question, then its own turn and what the tool returned.
    expect(model.seen[0]).toEqual([{ role: "user", content: "how many growers are there" }]);
    expect(model.seen[1].map((m) => m.role)).toEqual(["user", "assistant", "tool"]);
    // Each call shows up as running, then done.
    expect(traces.map((t) => t.map((item) => `${item.call}:${item.state}`).join(","))).toEqual([
      "list_tables():running",
      "list_tables():done",
      "list_tables():done,run_sql:running",
      "list_tables():done,run_sql:done",
    ]);
  });

  test("a failed query is sent back with the error, and the fix is what gets reported", async () => {
    const model = scripted(
      asks("run_sql", { sql: "SELECT SUM(revenue) FROM orders" }),
      asks("run_sql", { sql: "SELECT COUNT(*) AS orders FROM orders" }),
      says("There are 1,741 orders.")
    );
    let trace: TraceItem[] = [];
    const run = await runAgent("total orders", { askModel: model.askModel, runSql }, { onTrace: (t) => (trace = t) });

    expect(lastToolMessage(model.seen[1])).toContain("SQLite said: no such column: revenue");
    expect(lastToolMessage(model.seen[1])).toContain("orders(id, customer_id, ordered_on)");
    expect(trace.map((t) => t.state)).toEqual(["failed", "done"]);
    expect(run.sql).toBe("SELECT COUNT(*) AS orders FROM orders");
    expect(run.result?.rows).toEqual([[1741]]);
  });

  test("if the model only peeks at a table, the peek is what the reader is shown", async () => {
    const model = scripted(asks("sample_rows", { table: "customers" }), says("Here are three customers."));
    const run = await runAgent("show me three customers", { askModel: model.askModel, runSql });
    expect(run.sql).toBe("SELECT * FROM customers LIMIT 3");
    expect(run.result?.rows).toHaveLength(3);
  });

  test("a real query always wins over a peek, whichever came last", async () => {
    const model = scripted(
      asks("run_sql", { sql: "SELECT name FROM growers" }),
      asks("sample_rows", { table: "products" }),
      says("Eight growers.")
    );
    const run = await runAgent("list the growers", { askModel: model.askModel, runSql });
    expect(run.sql).toBe("SELECT name FROM growers");
    expect(run.result?.total).toBe(8);
  });

  test("stops after the turn limit, keeping whatever it found", async () => {
    const replies = Array.from({ length: MAX_MODEL_TURNS + 3 }, (_, i) => asks("run_sql", { sql: `SELECT ${i} AS n` }));
    const model = scripted(...replies);
    const run = await runAgent("loop", { askModel: model.askModel, runSql });
    expect(model.askModel).toHaveBeenCalledTimes(MAX_MODEL_TURNS);
    expect(run).toMatchObject({ answer: "", modelTurns: MAX_MODEL_TURNS });
    expect(run.result?.rows).toEqual([[MAX_MODEL_TURNS - 1]]);
  });

  test("a repeated call isn't run again; the model is told it already has the answer", async () => {
    const counted = vi.fn(runSql);
    const sql = "SELECT COUNT(*) AS n FROM orders";
    const model = scripted(asks("run_sql", { sql }), asks("run_sql", { sql }), says("1,741 orders."));
    let trace: TraceItem[] = [];
    const run = await runAgent("orders", { askModel: model.askModel, runSql: counted }, { onTrace: (t) => (trace = t) });

    expect(counted).toHaveBeenCalledTimes(1);
    expect(lastToolMessage(model.seen[2])).toMatch(/^You already ran this/);
    expect(trace[1]).toMatchObject({ state: "done", summary: "same as before" });
    expect(run.result?.rows).toEqual([[1741]]);
  });

  test("what the model reads from a tool is cut to size", async () => {
    const model = scripted(asks("run_sql", { sql: "SELECT printf('%.*c', 400, 'x') AS filler FROM orders" }), says("ok"));
    await runAgent("big", { askModel: model.askModel, runSql });
    expect(lastToolMessage(model.seen[1]).length).toBe(MAX_TOOL_OUTPUT_CHARS);
  });

  test("the previous exchange is passed along to the model on every turn", async () => {
    const previous = { question: "show me 3 orders", sql: "SELECT 1", answer: "Three orders." };
    const model = scripted(asks("list_tables"), says("ok"));
    await runAgent("who placed them?", { askModel: model.askModel, runSql }, { previous });
    expect(model.askModel.mock.calls.map((call) => call[1])).toEqual([previous, previous]);
  });

  test("can be stopped before it starts and between steps", async () => {
    const aborted = new AbortController();
    aborted.abort();
    const never = scripted();
    await expect(runAgent("q", { askModel: never.askModel, runSql }, { signal: aborted.signal })).rejects.toMatchObject({
      reason: "stopped",
    });
    expect(never.askModel).not.toHaveBeenCalled();

    const midway = new AbortController();
    const model = scripted(asks("list_tables"), asks("list_tables"), says("never reached"));
    const run = runAgent("q", { askModel: model.askModel, runSql }, {
      signal: midway.signal,
      onTrace: (trace) => trace[0].state === "done" && midway.abort(),
    });
    await expect(run).rejects.toBeInstanceOf(AgentError);
    expect(model.askModel).toHaveBeenCalledTimes(1);
  });

  test("a model that can't be reached is the caller's problem, not swallowed", async () => {
    const askModel = vi.fn().mockRejectedValue(new AgentError("unavailable"));
    await expect(runAgent("q", { askModel, runSql })).rejects.toMatchObject({ reason: "unavailable" });
  });
});
