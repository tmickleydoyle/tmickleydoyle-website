import { beforeAll, describe, expect, test } from "vitest";
import type { RunSql } from "@/lib/agent-protocol";
import { FARMSTAND_TABLES } from "@/lib/farmstand";
import { farmstandSetupSql } from "@/lib/farmstand-data";
import { TEST_TODAY, createDatabase } from "./helpers/database";

let runSql: RunSql;
const scalar = async (sql: string) => (await runSql(sql)).rows[0][0];

beforeAll(async () => {
  ({ runSql } = await createDatabase());
});

describe("the made-up farm stand", () => {
  test("is the same every time for the same day", () => {
    expect(farmstandSetupSql(TEST_TODAY)).toBe(farmstandSetupSql(TEST_TODAY));
  });

  test("has every table in the published schema, filled", async () => {
    const counts: Record<string, unknown> = {};
    for (const table of FARMSTAND_TABLES) counts[table.name] = await scalar(`SELECT COUNT(*) FROM ${table.name}`);
    expect(counts).toMatchInlineSnapshot(`
      {
        "customers": 120,
        "growers": 8,
        "order_items": 4069,
        "orders": 1741,
        "products": 24,
      }
    `);
    for (const table of FARMSTAND_TABLES) {
      expect((await runSql(`SELECT * FROM ${table.name} LIMIT 1`)).columns.join(", ")).toBe(table.columns);
    }
  });

  test("ends today and goes back about fourteen months", async () => {
    expect(await scalar("SELECT MAX(ordered_on) FROM orders")).toBe("2026-12-14");
    expect(await scalar("SELECT MIN(ordered_on) FROM orders")).toMatch(/^2025-1[01]/);
  });

  test("every reference points at a real row", async () => {
    expect(await scalar("SELECT COUNT(*) FROM orders WHERE customer_id NOT IN (SELECT id FROM customers)")).toBe(0);
    expect(await scalar("SELECT COUNT(*) FROM order_items WHERE order_id NOT IN (SELECT id FROM orders)")).toBe(0);
    expect(await scalar("SELECT COUNT(*) FROM order_items WHERE product_id NOT IN (SELECT id FROM products)")).toBe(0);
    expect(await scalar("SELECT COUNT(*) FROM products WHERE grower_id NOT IN (SELECT id FROM growers)")).toBe(0);
  });

  test("customers have distinct names and join no later than their first order", async () => {
    expect(await scalar("SELECT COUNT(*) - COUNT(DISTINCT name) FROM customers")).toBe(0);
    expect(
      await scalar(
        "SELECT COUNT(*) FROM customers c WHERE c.joined_on > (SELECT MIN(ordered_on) FROM orders o WHERE o.customer_id = c.id)"
      )
    ).toBe(0);
  });

  test("is busiest in summer and on market days", async () => {
    const byMonth = await runSql("SELECT substr(ordered_on, 6, 2) AS month, COUNT(*) FROM orders GROUP BY 1 ORDER BY 2 DESC");
    expect(["06", "07", "08"]).toContain(byMonth.rows[0][0]);
    const byWeekday = await runSql("SELECT strftime('%w', ordered_on), COUNT(*) FROM orders GROUP BY 1 ORDER BY 2 DESC");
    expect(byWeekday.rows[0][0]).toBe("6"); // Saturday
  });

  test("can't be changed", async () => {
    await expect(runSql("DELETE FROM customers")).rejects.toThrow(/readonly/);
    expect(await scalar("SELECT COUNT(*) FROM customers")).toBe(120);
  });
});
