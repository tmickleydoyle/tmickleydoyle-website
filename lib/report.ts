// Turns a query result into a small report: what kind of picture fits the
// rows, and one sentence about what they say. Plain rules, no model.

import type { QueryResult } from "@/lib/sql-engine";

export type Point = { label: string; value: number; text: string };

export type Report =
  | { kind: "empty" }
  | { kind: "number"; label: string; text: string }
  | { kind: "bars"; points: Point[]; hidden: number; takeaway: string }
  | { kind: "table" };

const MAX_BARS = 16;

export const isIdColumn = (name: string) => /(^|_)id$/i.test(name);
const isMoneyColumn = (name: string) => /sales|revenue|price|spend|spent|amount|income|cost|earn/i.test(name);
const looksLikeDate = (label: string) => /^\d{4}(-\d{2}){0,2}$/.test(label);

function formatter(column: string): (value: number) => string {
  return isMoneyColumn(column)
    ? (value) => `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : (value) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function buildReport({ columns, rows }: QueryResult): Report {
  if (!rows.length) return { kind: "empty" };

  const isNumeric = (column: number) => rows.every((row) => typeof row[column] === "number");
  const numeric = columns.map((_, i) => isNumeric(i));

  if (rows.length === 1 && columns.length === 1 && numeric[0]) {
    return {
      kind: "number",
      label: columns[0].replace(/_/g, " "),
      text: formatter(columns[0])(rows[0][0] as number),
    };
  }

  // The number to plot is the last numeric column that isn't an id; the label
  // is the first text column, or failing that the first column.
  const value = columns.findLastIndex((name, i) => numeric[i] && !isIdColumn(name));
  const firstText = columns.findIndex((_, i) => !numeric[i]);
  const label = firstText >= 0 ? firstText : 0;
  // One row with a name and a number ("who sold the most?") reads best as the number.
  if (rows.length === 1 && value >= 0 && columns.length <= 2) {
    const name = label !== value ? `${rows[0][label]}, ` : "";
    return {
      kind: "number",
      label: name + columns[value].replace(/_/g, " "),
      text: formatter(columns[value])(rows[0][value] as number),
    };
  }

  const plottable =
    rows.length >= 2 && value >= 0 && label !== value && rows.every((row) => (row[value] as number) >= 0);
  if (!plottable) return { kind: "table" };

  const format = formatter(columns[value]);
  const all: Point[] = rows.map((row) => ({
    label: String(row[label] ?? "(none)"),
    value: row[value] as number,
    text: format(row[value] as number),
  }));
  const ranked = [...all].sort((a, b) => b.value - a.value);
  const [highest, runnerUp] = ranked;
  const lowest = ranked[ranked.length - 1];

  let takeaway: string;
  if (all.every((point) => looksLikeDate(point.label))) {
    takeaway = `Highest in ${highest.label} (${highest.text}); lowest in ${lowest.label} (${lowest.text}).`;
  } else if (highest.value === lowest.value) {
    takeaway = `Every row comes to ${highest.text}.`;
  } else {
    // Rankings are often cut off with LIMIT, so "lowest" would only mean the
    // last one shown; the runner-up is true either way.
    takeaway = `${highest.label} is highest at ${highest.text}, ahead of ${runnerUp.label} at ${runnerUp.text}.`;
  }

  return { kind: "bars", points: all.slice(0, MAX_BARS), hidden: Math.max(0, all.length - MAX_BARS), takeaway };
}
