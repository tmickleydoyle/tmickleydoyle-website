import { beforeAll, describe, expect, test } from "vitest";
import type { RunSql, ToolCall, ToolName } from "@/lib/agent-protocol";
import { describeCall, hasSecondStatement, runTool } from "@/lib/agent-tools";
import { createDatabase } from "./helpers/database";

let runSql: RunSql;
const call = (name: ToolName, args: object | string = {}): ToolCall => ({
  id: "call_1",
  name,
  arguments: typeof args === "string" ? args : JSON.stringify(args),
});

beforeAll(async () => {
  ({ runSql } = await createDatabase());
});

describe("list_tables", () => {
  test("gives exact column names and row counts", async () => {
    const outcome = await runTool(call("list_tables"), runSql);
    expect(outcome.summary).toBe("5 tables");
    expect(outcome.forModel.split("\n")).toContain("growers(id, name, plot_number, joined_on), 8 rows");
    expect(outcome.forModel).toContain("order_items(order_id, product_id, quantity, unit_price)");
    expect(outcome.result).toBeUndefined();
  });
});

describe("sample_rows", () => {
  test("returns three rows and tells the model the reader can't see them", async () => {
    const outcome = await runTool(call("sample_rows", { table: "customers" }), runSql);
    expect(outcome).toMatchObject({ summary: "3 rows", from: "sample", sql: "SELECT * FROM customers LIMIT 3" });
    expect(outcome.result?.rows).toHaveLength(3);
    expect(outcome.forModel).toContain("id | name | neighborhood | joined_on");
    expect(outcome.forModel).toContain("Only you can see these rows");
  });

  test("an unknown table fails and lists the real ones", async () => {
    const outcome = await runTool(call("sample_rows", { table: "invoices" }), runSql);
    expect(outcome.failed).toBe(true);
    expect(outcome.forModel).toContain("customers(id, name, neighborhood, joined_on)");
  });

  test("can't be used to read anything but the known tables", async () => {
    const outcome = await runTool(call("sample_rows", { table: "customers; DROP TABLE customers" }), runSql);
    expect(outcome.failed).toBe(true);
  });
});

describe("run_sql", () => {
  test("returns the rows, the query and a one-line summary", async () => {
    const sql = "SELECT name FROM growers ORDER BY id";
    const outcome = await runTool(call("run_sql", { sql }), runSql);
    expect(outcome).toMatchObject({ from: "query", sql });
    expect(outcome.failed).toBeUndefined();
    expect(outcome.summary).toMatch(/^8 rows in [\d.]+ ms$/);
    expect(outcome.forModel.split("\n").slice(0, 3)).toEqual(["8 rows", "name", "Marisol Ortega"]);
  });

  test("a wrong column name comes back with SQLite's error and the real schema", async () => {
    const outcome = await runTool(call("run_sql", { sql: "SELECT order_date FROM orders" }), runSql);
    expect(outcome.failed).toBe(true);
    expect(outcome.summary).toBe("SQLite said: no such column: order_date");
    expect(outcome.forModel).toContain("orders(id, customer_id, ordered_on)");
    expect(outcome.result).toBeUndefined();
  });

  test("a write is refused, explained, and changes nothing", async () => {
    const outcome = await runTool(call("run_sql", { sql: "DELETE FROM customers" }), runSql);
    expect(outcome.failed).toBe(true);
    expect(outcome.forModel).toContain("read-only");
    expect((await runSql("SELECT COUNT(*) FROM customers")).rows[0][0]).toBe(120);
  });

  test("the model sees 20 rows of a long result; the report gets up to 200", async () => {
    const outcome = await runTool(call("run_sql", { sql: "SELECT id FROM orders" }), runSql);
    expect(outcome.forModel.split("\n")[0]).toBe("1,741 rows, the first 20 shown");
    expect(outcome.forModel.split("\n")).toHaveLength(22);
    expect(outcome.result).toMatchObject({ total: 1741 });
    expect(outcome.result?.rows).toHaveLength(200);
  });

  test.each([
    ["no query", {}, "no query given"],
    ["an empty query", { sql: "   " }, "no query given"],
    ["arguments that aren't JSON", "SELECT 1", "no query given"],
    ["two statements", { sql: "SELECT 1; SELECT 2" }, "more than one statement"],
  ])("%s fails without touching the database", async (_, args, summary) => {
    expect(await runTool(call("run_sql", args), runSql)).toMatchObject({ failed: true, summary });
  });

  test("a trailing semicolon or one inside a string is fine", async () => {
    expect((await runTool(call("run_sql", { sql: "SELECT 1;  " }), runSql)).failed).toBeUndefined();
    expect((await runTool(call("run_sql", { sql: "SELECT 'a;b' AS text" }), runSql)).result?.rows).toEqual([["a;b"]]);
  });
});

test("an unknown tool fails and names the real ones", async () => {
  const outcome = await runTool({ id: "x", name: "shell" as ToolName, arguments: "{}" }, runSql);
  expect(outcome).toMatchObject({ failed: true, summary: "no such tool" });
});

test("hasSecondStatement", () => {
  expect(hasSecondStatement("SELECT 1")).toBe(false);
  expect(hasSecondStatement("SELECT 1;")).toBe(false);
  expect(hasSecondStatement("SELECT 1; -- done")).toBe(false);
  expect(hasSecondStatement("SELECT ';' AS semicolon")).toBe(false);
  expect(hasSecondStatement("SELECT 1; DROP TABLE orders")).toBe(true);
});

test("describeCall is how a call reads in the terminal", () => {
  expect(describeCall(call("list_tables"))).toEqual({ call: "list_tables()" });
  expect(describeCall(call("sample_rows", { table: "orders" }))).toEqual({ call: "sample_rows(orders)" });
  expect(describeCall(call("run_sql", { sql: " SELECT 1 " }))).toEqual({ call: "run_sql", sql: "SELECT 1" });
  expect(describeCall(call("run_sql", "not json"))).toEqual({ call: "run_sql", sql: "" });
});
