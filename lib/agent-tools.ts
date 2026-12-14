// The agent's tools. Each one takes a tool call from the model, does the work
// against the farm stand database, and returns two things: what the model will
// read next, and a short line for the terminal.

import type { QueryResult, RunSql, ToolCall } from "@/lib/agent-protocol";
import { FARMSTAND_TABLES } from "@/lib/farmstand";

export type ToolOutcome = {
  forModel: string;
  summary: string;
  failed?: boolean;
  /**
   * Rows the reader could be shown, with the SQL that produced them. "query"
   * rows come from run_sql; "sample" rows are a peek at a table, shown only if
   * the model never runs a query of its own.
   */
  result?: QueryResult;
  sql?: string;
  from?: "query" | "sample";
};

const ROWS_FOR_THE_MODEL = 20;

export const rowCount = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "row" : "rows"}`;
const schema = () => FARMSTAND_TABLES.map((t) => `${t.name}(${t.columns})`).join("\n");
const asText = ({ columns, rows }: QueryResult, limit: number) =>
  [columns.join(" | "), ...rows.slice(0, limit).map((row) => row.join(" | "))].join("\n");
const failure = (forModel: string, summary: string): ToolOutcome => ({ forModel, summary, failed: true });

function parseArguments(call: ToolCall): { table?: unknown; sql?: unknown } {
  try {
    const parsed = JSON.parse(call.arguments || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** True when the text holds a second statement after a semicolon (quotes respected). */
export function hasSecondStatement(sql: string): boolean {
  let quote = "";
  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === ";") {
      return /\S/.test(sql.slice(i + 1).replace(/--.*$/gm, ""));
    }
  }
  return false;
}

/** How a call reads in the terminal, e.g. "sample_rows(orders)". */
export function describeCall(call: ToolCall): { call: string; sql?: string } {
  const args = parseArguments(call);
  if (call.name === "run_sql") return { call: "run_sql", sql: String(args.sql ?? "").trim() };
  if (call.name === "sample_rows") return { call: `sample_rows(${String(args.table ?? "")})` };
  return { call: `${call.name}()` };
}

export async function runTool(call: ToolCall, runSql: RunSql): Promise<ToolOutcome> {
  const args = parseArguments(call);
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
      if (!table) return failure(`No such table. The tables are:\n${schema()}`, "no such table");
      const sql = `SELECT * FROM ${table.name} LIMIT 3`;
      const sample = await runSql(sql);
      return {
        // Said plainly, because models tend to assume the reader saw this too.
        forModel: `${asText(sample, 3)}\n(Only you can see these rows. To show the reader anything, use run_sql.)`,
        summary: rowCount(sample.rows.length),
        result: sample,
        sql,
        from: "sample",
      };
    }

    if (call.name === "run_sql") {
      const sql = String(args.sql ?? "").trim();
      if (!sql) return failure('run_sql needs a query, like {"sql": "SELECT ..."}.', "no query given");
      if (hasSecondStatement(sql)) {
        return failure("Send one statement at a time; only the first would have run.", "more than one statement");
      }
      const result = await runSql(sql);
      const shown =
        result.total > ROWS_FOR_THE_MODEL
          ? `${rowCount(result.total)}, the first ${ROWS_FOR_THE_MODEL} shown`
          : rowCount(result.total);
      return {
        forModel: `${shown}\n${asText(result, ROWS_FOR_THE_MODEL)}`,
        summary: `${rowCount(result.total)} in ${result.ms < 10 ? result.ms.toFixed(1) : Math.round(result.ms)} ms`,
        result,
        sql,
        from: "query",
      };
    }

    return failure(`No such tool. The tools are: list_tables, sample_rows, run_sql.`, "no such tool");
  } catch (error) {
    // A failed query isn't the end: the model gets the error and the real
    // column names, and usually fixes its own mistake on the next turn.
    const message = (error as Error).message;
    const hint = /readonly/i.test(message) ? "This database is read-only; only SELECT queries work.\n" : "";
    return failure(`${message}\n${hint}The tables are:\n${schema()}`, message);
  }
}
