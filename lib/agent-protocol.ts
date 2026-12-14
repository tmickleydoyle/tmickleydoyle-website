// What the browser and /api/agent agree on: the tools the model may call, the
// shape of the conversation, and how long it may run. The browser runs the
// tools (lib/agent-tools.ts) inside the loop (lib/agent.ts); the server talks
// to the model (lib/agent-server.ts).

export const AGENT_TOOLS = [
  {
    name: "list_tables",
    description: "List every table in farmstand.db with its exact column names and row count.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "sample_rows",
    description: "Show three sample rows of one table, to see what its values look like.",
    parameters: { type: "object", properties: { table: { type: "string" } }, required: ["table"] },
  },
  {
    name: "run_sql",
    description: "Run one read-only SQLite query. Returns the first 20 rows.",
    parameters: { type: "object", properties: { sql: { type: "string" } }, required: ["sql"] },
  },
] as const;

export type ToolName = (typeof AGENT_TOOLS)[number]["name"];

export type ToolCall = { id: string; name: ToolName; arguments: string };

export type AssistantMessage = { role: "assistant"; content: string; tool_calls?: ToolCall[] };

export type AgentMessage =
  | { role: "user"; content: string }
  | AssistantMessage
  | { role: "tool"; tool_call_id: string; content: string };

/** What a query returned. `rows` holds at most MAX_RESULT_ROWS of the `total`. */
export type QueryResult = {
  columns: string[];
  rows: (string | number | null)[][];
  total: number;
  ms: number;
};

export type RunSql = (sql: string) => Promise<QueryResult>;

/**
 * The question before this one, so "who placed them?" can mean something. It
 * travels with each request and is cut to these lengths on the server.
 */
export type PreviousExchange = { question: string; sql?: string; answer?: string };
export const PREVIOUS_LIMITS = { question: 200, sql: 800, answer: 400 };

// One question may take this many turns of the model, each with a few tool calls.
export const MAX_MODEL_TURNS = 6;
export const MAX_TOOL_CALLS_PER_TURN = 4;
// Tool output is cut to this length before the model sees it.
export const MAX_TOOL_OUTPUT_CHARS = 2500;
// Rows kept from a query for the report; the model itself sees fewer.
export const MAX_RESULT_ROWS = 200;
