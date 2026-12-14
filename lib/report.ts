// Turns a query result into a small report: what kind of picture fits the
// rows, and one sentence about what they say. Plain rules, no model.

import type { QueryResult } from "@/lib/agent-protocol";

export type Point = { label: string; value: number; text: string };

/** Every report has a `takeaway`: the sentence to show when the model didn't give a usable one. */
export type Report =
  | { kind: "empty"; takeaway: string }
  | { kind: "number"; takeaway: string; label: string; text: string }
  | { kind: "bars"; takeaway: string; points: Point[]; hidden: number }
  | { kind: "table"; takeaway: string; columns: string[]; alignRight: boolean[]; rows: string[][]; hidden: number };

const MAX_BARS = 16;
const MAX_TABLE_ROWS = 10;

export const isIdColumn = (name: string) => /(^|_)id$/i.test(name);
// "total" alone could be a count, so it takes a money word to get a dollar sign.
const isMoneyColumn = (name: string) =>
  /sales|revenue|price|spend|spent|amount|income|cost|earn|paid|(order|line|sub|basket)_?total/i.test(name);
// A number that names a point in time (2026, month 7) is a label, not a quantity.
const isTimeColumn = (name: string) => /(^|_)(year|month|week|weekday|day|hour|quarter)$/i.test(name);
const looksLikeDate = (label: string) => /^\d{4}(-\d{2}){0,2}$/.test(label);
const title = (column: string) => column.replace(/_/g, " ");
const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** One value, written the way a person would read it. */
export function formatCell(column: string, value: string | number | null): string {
  if (value === null) return "";
  if (typeof value !== "number") return value;
  // Ids and years are names, not amounts: no thousands separators.
  if (isIdColumn(column) || isTimeColumn(column)) return String(value);
  if (isMoneyColumn(column)) {
    return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function buildReport({ columns, rows, total }: QueryResult): Report {
  if (!rows.length) return { kind: "empty", takeaway: "Nothing matched." };

  const numeric = columns.map((_, i) => rows.every((row) => row[i] === null || typeof row[i] === "number"));
  // Ids say which row, not anything about it, so they don't count toward the shape.
  const meaningful = columns.map((_, i) => i).filter((i) => !isIdColumn(columns[i]));
  const quantities = meaningful.filter((i) => numeric[i] && !isTimeColumn(columns[i]));
  const labels = meaningful.filter((i) => !quantities.includes(i));

  // A single figure: one row holding one number, with at most a name beside it.
  const onlyCell = rows.length === 1 && columns.length === 1 && numeric[0];
  if (onlyCell || (rows.length === 1 && quantities.length === 1 && labels.length <= 1 && columns.length <= 2)) {
    const value = onlyCell ? 0 : quantities[0];
    const text = formatCell(columns[value], rows[0][value]);
    const name = !onlyCell && labels.length ? `${rows[0][labels[0]]}, ` : "";
    return { kind: "number", label: name + title(columns[value]), text, takeaway: `${title(columns[value])}: ${text}.` };
  }

  // A label and a number on every row: that is a bar chart.
  const [label, value] = [labels[0], quantities[0]];
  if (
    rows.length >= 2 &&
    labels.length === 1 &&
    quantities.length === 1 &&
    rows.every((row) => typeof row[value] === "number" && (row[value] as number) >= 0)
  ) {
    const all: Point[] = rows.map((row) => ({
      label: formatCell(columns[label], row[label]) || "(none)",
      value: row[value] as number,
      text: formatCell(columns[value], row[value]),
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
    return { kind: "bars", takeaway, points: all.slice(0, MAX_BARS), hidden: Math.max(0, total - MAX_BARS) };
  }

  // Anything else is rows to read: a table.
  const shown = rows.slice(0, MAX_TABLE_ROWS);
  return {
    kind: "table",
    takeaway:
      total > shown.length
        ? `Here are the first ${shown.length} of ${plural(total, "row")}.`
        : `Here ${total === 1 ? "is the 1 row" : `are the ${plural(total, "row")}`} that came back.`,
    columns: columns.map(title),
    alignRight: numeric.map((isNumber, i) => isNumber && !isIdColumn(columns[i])),
    rows: shown.map((row) => row.map((cell, i) => formatCell(columns[i], cell))),
    hidden: total - shown.length,
  };
}

/**
 * The model is asked for a sentence or two. If it sends a table or a list
 * anyway, this returns undefined and the report uses its own sentence.
 */
export function usableAnswer(answer: string): string | undefined {
  const text = answer
    .replace(/\*\*|`/g, "")
    // Models like typographic spaces and hyphens; the page and the tests want plain ones.
    .replace(/[\u00a0\u2007\u2009\u202f]/g, " ")
    .replace(/[\u2010\u2011]/g, "-")
    .trim();
  if (!text || text.length > 500 || text.includes("|") || /\n\s*([-*•]|\d+[.)])\s/.test(text)) return undefined;
  return text.replace(/\s+/g, " ");
}
