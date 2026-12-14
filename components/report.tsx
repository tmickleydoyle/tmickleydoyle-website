import { Fragment } from "react";
import { buildReport, isIdColumn } from "@/lib/report";
import type { QueryResult } from "@/lib/sql-engine";

const MAX_TABLE_ROWS = 8;

const rowCount = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "row" : "rows"}`;

/**
 * What came back from a query: a sentence, a picture when one fits, and how it
 * ran. `answer` is the analyst's own sentence; without one, the sentence is
 * worked out from the rows.
 */
export function ReportView({ result, answer, note }: { result: QueryResult; answer?: string; note?: string }) {
  const report = buildReport(result);
  const ran = `${rowCount(result.total)}, run in your tab in ${result.ms < 10 ? result.ms.toFixed(1) : Math.round(result.ms)} ms${note ? `; ${note}` : ""}`;
  const longest = report.kind === "bars" ? Math.max(...report.points.map((point) => point.value)) : 0;

  return (
    <div className="mt-3 border-l-2 border-term-border pl-2 sm:pl-4">
      {answer && <p className="mb-3 leading-relaxed text-term-strong">{answer}</p>}

      {report.kind === "empty" && <p className="text-term-strong">No rows came back.</p>}

      {report.kind === "number" && (
        <p>
          <span className="text-2xl text-term-strong">{report.text}</span>{" "}
          <span className="text-term-muted">{report.label}</span>
        </p>
      )}

      {report.kind === "bars" && (
        <>
          {!answer && <p className="mb-3 leading-relaxed text-term-strong">{report.takeaway}</p>}
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
            {report.points.map((point, i) => (
              <Fragment key={i}>
                <div className="max-w-[13ch] truncate text-term-muted sm:max-w-[24ch]">{point.label}</div>
                <div className="h-3" aria-hidden="true">
                  <div
                    className="term-bar h-full rounded-sm bg-term-prompt"
                    style={{ width: `${longest ? Math.max(1, (point.value / longest) * 100) : 1}%` }}
                  />
                </div>
                <div className="text-right tabular-nums text-term-strong">{point.text}</div>
              </Fragment>
            ))}
          </div>
          {report.hidden > 0 && (
            <p className="mt-2 text-term-muted">and {rowCount(report.hidden)} more, not drawn</p>
          )}
        </>
      )}

      {report.kind === "table" && (
        <div className="overflow-x-auto">
          <table className="text-left">
            <thead>
              <tr>
                {result.columns.map((column) => (
                  <th key={column} className="pr-6 font-normal text-term-accent">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.slice(0, MAX_TABLE_ROWS).map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className="whitespace-nowrap pr-6 text-term-strong">
                      {/* Ids are names, not amounts: no thousands separators. */}
                      {typeof cell === "number" && !isIdColumn(result.columns[j])
                        ? cell.toLocaleString("en-US")
                        : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {result.total > MAX_TABLE_ROWS && (
            <p className="mt-2 text-term-muted">first {MAX_TABLE_ROWS} shown</p>
          )}
        </div>
      )}

      <p className="mt-3 text-xs text-term-muted sm:text-sm">{ran}</p>
    </div>
  );
}
