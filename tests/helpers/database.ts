// The farm stand database for tests and evals: the same SQLite build and the
// same generated rows the browser uses, loaded in Node.

import initSqlJs from "sql.js";
import { MAX_RESULT_ROWS, type QueryResult, type RunSql } from "@/lib/agent-protocol";
import { farmstandSetupSql } from "@/lib/farmstand-data";

/** A fixed "today" for tests, so the generated rows never change. */
export const TEST_TODAY = new Date("2026-12-14T12:00:00Z");

export async function createDatabase(today: Date = TEST_TODAY): Promise<{ runSql: RunSql }> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(farmstandSetupSql(today));
  db.run("PRAGMA query_only = ON");

  // Mirrors public/farmstand-worker.js: one statement, rows capped.
  const runSql: RunSql = async (sql) => {
    const started = performance.now();
    let statement;
    try {
      statement = db.prepare(sql);
      const columns = statement.getColumnNames();
      const rows: QueryResult["rows"] = [];
      let total = 0;
      while (statement.step()) {
        total += 1;
        if (rows.length < MAX_RESULT_ROWS) rows.push(statement.get() as QueryResult["rows"][number]);
      }
      return { columns, rows, total, ms: performance.now() - started };
    } catch (error) {
      throw new Error(`SQLite said: ${(error as Error).message}`);
    } finally {
      statement?.free();
    }
  };
  return { runSql };
}
