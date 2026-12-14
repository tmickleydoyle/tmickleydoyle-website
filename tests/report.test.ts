import { describe, expect, test } from "vitest";
import type { QueryResult } from "@/lib/agent-protocol";
import { buildReport, formatCell, usableAnswer } from "@/lib/report";

const result = (columns: string[], rows: QueryResult["rows"], total = rows.length): QueryResult => ({
  columns,
  rows,
  total,
  ms: 1,
});

describe("buildReport", () => {
  test("no rows", () => {
    expect(buildReport(result(["name"], []))).toEqual({ kind: "empty", takeaway: "Nothing matched." });
  });

  test("a single count is a number", () => {
    expect(buildReport(result(["total_growers"], [[8]]))).toMatchObject({
      kind: "number",
      text: "8",
      label: "total growers",
    });
  });

  test("one row with a name and a figure is a number that keeps the name", () => {
    expect(buildReport(result(["grower", "earnings"], [["Ines Calloway", 434.5]]))).toMatchObject({
      kind: "number",
      text: "$434.50",
      label: "Ines Calloway, earnings",
    });
  });

  test("a label and a number per row is bars, with money formatted", () => {
    const report = buildReport(
      result(["category", "total_sales"], [["pantry", 15483], ["vegetables", 10937], ["herbs", 2652]])
    );
    expect(report).toMatchObject({ kind: "bars", hidden: 0 });
    if (report.kind !== "bars") throw new Error("expected bars");
    expect(report.points[0]).toEqual({ label: "pantry", value: 15483, text: "$15,483.00" });
    expect(report.takeaway).toBe("pantry is highest at $15,483.00, ahead of vegetables at $10,937.00.");
  });

  test("a series over time names its high and low points", () => {
    const report = buildReport(result(["month", "orders"], [["2026-06", 195], ["2026-07", 233], ["2026-08", 228]]));
    expect(report.takeaway).toBe("Highest in 2026-07 (233); lowest in 2026-06 (195).");
  });

  test("id columns don't count toward the shape", () => {
    const report = buildReport(result(["id", "name", "orders"], [[1, "Sam Abbott", 71], [2, "Jonah Bianchi", 55]]));
    expect(report.kind).toBe("bars");
    if (report.kind !== "bars") throw new Error("expected bars");
    expect(report.points.map((p) => p.label)).toEqual(["Sam Abbott", "Jonah Bianchi"]);
  });

  test("a year is a label, not a quantity", () => {
    const report = buildReport(result(["year", "total_sales"], [[2025, 4735.5], [2026, 35398]]));
    expect(report.kind).toBe("bars");
    if (report.kind !== "bars") throw new Error("expected bars");
    expect(report.points[0].label).toBe("2025");
  });

  test("rows with several things to read are a table, not a chart", () => {
    const report = buildReport(
      result(
        ["order_id", "ordered_on", "customer", "order_total"],
        [[1741, "2026-12-14", "Jonah Bianchi", 43], [1740, "2026-12-13", "Quinn Kowalski", 17.5]]
      )
    );
    expect(report).toEqual({
      kind: "table",
      takeaway: "Here are the 2 rows that came back.",
      columns: ["order id", "ordered on", "customer", "order total"],
      alignRight: [false, false, false, true],
      rows: [
        ["1741", "2026-12-14", "Jonah Bianchi", "$43.00"],
        ["1740", "2026-12-13", "Quinn Kowalski", "$17.50"],
      ],
      hidden: 0,
    });
  });

  test("ids and a date alone are a table", () => {
    expect(buildReport(result(["order_id", "ordered_on"], [[1, "2025-10-22"], [2, "2025-10-22"]])).kind).toBe("table");
  });

  test("two quantities are a table", () => {
    expect(buildReport(result(["name", "orders", "total_sales"], [["a", 1, 2], ["b", 3, 4]])).kind).toBe("table");
  });

  test("negative values are a table: bars can't show them", () => {
    expect(buildReport(result(["month", "change"], [["2026-01", -5], ["2026-02", 7]])).kind).toBe("table");
  });

  test("long results say how much is left out", () => {
    const many = Array.from({ length: 30 }, (_, i) => [`item ${i}`, 30 - i]);
    expect(buildReport(result(["name", "units"], many, 30))).toMatchObject({ kind: "bars", hidden: 14 });

    const wide = Array.from({ length: 25 }, (_, i) => [i, `2026-01-${i}`, "x"]);
    const table = buildReport(result(["id", "day", "note"], wide, 1741));
    expect(table).toMatchObject({ kind: "table", hidden: 1731, takeaway: "Here are the first 10 of 1,741 rows." });
    if (table.kind !== "table") throw new Error("expected a table");
    expect(table.rows).toHaveLength(10);
  });
});

describe("formatCell", () => {
  test.each([
    ["order_id", 1741, "1741"],
    ["year", 2026, "2026"],
    ["total_sales", 5469, "$5,469.00"],
    ["order_total", 22.5, "$22.50"],
    ["line_total", 9, "$9.00"],
    ["total", 22.5, "22.5"],
    ["orders", 1741, "1,741"],
    ["average_quantity", 1.98765, "1.99"],
    ["name", "Honey", "Honey"],
    ["joined_on", null, ""],
  ])("%s %s -> %s", (column, value, expected) => {
    expect(formatCell(column, value)).toBe(expected);
  });
});

describe("usableAnswer", () => {
  test("keeps a plain sentence", () => {
    expect(usableAnswer("  114 customers bought honey. ")).toBe("114 customers bought honey.");
  });

  test("drops markdown marks and collapses whitespace", () => {
    expect(usableAnswer("**Ines Calloway** earned\nthe most: `$434.50`.")).toBe("Ines Calloway earned the most: $434.50.");
  });

  test("turns typographic spaces and hyphens into plain ones", () => {
    expect(usableAnswer("Ines\u00a0Calloway on 2026\u201112\u201114")).toBe("Ines Calloway on 2026-12-14");
  });

  test.each([
    ["nothing", "   "],
    ["a table", "| month | sales |\n|---|---|\n| 2026-07 | 5469 |"],
    ["a bullet list", "The months were:\n- July: 5469\n- August: 5205"],
    ["a numbered list", "Top products:\n1. Honey\n2. Eggs"],
    ["an essay", "x".repeat(501)],
  ])("rejects %s", (_, answer) => {
    expect(usableAnswer(answer)).toBeUndefined();
  });
});
