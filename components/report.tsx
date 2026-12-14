import { Fragment } from "react";
import type { QueryResult } from "@/lib/agent-protocol";
import { buildReport } from "@/lib/report";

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
      <p className="leading-relaxed text-term-strong">{answer ?? report.takeaway}</p>

      {report.kind === "number" && (
        <p className="mt-3">
          <span className="text-2xl text-term-strong">{report.text}</span>{" "}
          <span className="text-term-muted">{report.label}</span>
        </p>
      )}

      {report.kind === "bars" && (
        <>
          <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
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
        <div className="mt-3 overflow-x-auto">
          <table className="text-left">
            <thead>
              <tr>
                {report.columns.map((column, i) => (
                  <th
                    key={i}
                    className={`whitespace-nowrap pr-6 font-normal text-term-accent ${report.alignRight[i] ? "text-right" : ""}`}
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      className={`whitespace-nowrap pr-6 text-term-strong ${report.alignRight[j] ? "text-right tabular-nums" : ""}`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {report.hidden > 0 && (
            <p className="mt-2 text-term-muted">and {rowCount(report.hidden)} more, not shown</p>
          )}
        </div>
      )}

      <p className="mt-3 text-xs text-term-muted sm:text-sm">{ran}</p>
    </div>
  );
}
