// Runs every case in cases.ts through the real loop (lib/agent.ts) with a real
// model and the real tools, against the same database the site uses.
//
//   npm run eval                          the default provider
//   EVAL_PROVIDER=deepseek npm run eval   another one

import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, test } from "vitest";
import { runAgent, type TraceItem } from "@/lib/agent";
import type { RunSql } from "@/lib/agent-protocol";
import { nextTurn, providers } from "@/lib/agent-server";
import { createDatabase } from "@/tests/helpers/database";
import { CASES, type Run } from "./cases";

if (existsSync(".env")) process.loadEnvFile(".env");

const configured = providers();
const wanted = process.env.EVAL_PROVIDER?.toLowerCase();
const provider = configured.find((p) => p.name.toLowerCase() === wanted) ?? configured[0];

type Outcome = { name: string; passed: boolean; turns: number; seconds: number; calls: string };
const outcomes: Outcome[] = [];
let runSql: RunSql;

beforeAll(async () => {
  // Today's date, as on the site, so questions about "last month" find rows.
  ({ runSql } = await createDatabase(new Date()));
});

afterAll(() => {
  if (!outcomes.length) return;
  const passed = outcomes.filter((o) => o.passed).length;
  const mean = (pick: (o: Outcome) => number) => outcomes.reduce((sum, o) => sum + pick(o), 0) / outcomes.length;
  const lines = outcomes.map(
    (o) => `  ${o.passed ? "pass" : "FAIL"}  ${o.name.padEnd(34)} ${o.turns} turns  ${o.seconds.toFixed(1)}s  ${o.calls}`
  );
  console.log(
    [
      `\n${provider.name} (${provider.model}): ${passed}/${outcomes.length} passed, ${mean((o) => o.turns).toFixed(1)} turns and ${mean((o) => o.seconds).toFixed(1)}s per question on average`,
      ...lines,
    ].join("\n")
  );
});

describe.skipIf(!provider)(`agent evals`, () => {
  test.concurrent.each(CASES)("$name: $question", async ({ name, question, previous, check }) => {
    let trace: TraceItem[] = [];
    const answer = await runAgent(
      question,
      {
        askModel: async (messages, before) => {
          const message = await nextTurn(messages, before, [provider]);
          if (!message) throw new Error(`${provider.name} gave no turn`);
          return message;
        },
        runSql,
      },
      { onTrace: (latest) => (trace = latest), previous }
    );
    const run: Run = { ...answer, trace };
    const outcome: Outcome = {
      name,
      passed: false,
      turns: run.modelTurns,
      seconds: run.ms / 1000,
      calls: trace.map((t) => t.call + (t.state === "failed" ? "!" : "")).join(" > "),
    };
    outcomes.push(outcome);
    try {
      await check(run, runSql);
      outcome.passed = true;
    } catch (error) {
      // Enough to see what went wrong without rerunning.
      console.log(
        `\nFAIL ${name}: ${question}\n  answer: ${JSON.stringify(run.answer.slice(0, 300))}\n  sql: ${(run.sql ?? "(none)").replace(/\s+/g, " ").slice(0, 300)}\n  result: ${run.result ? `${run.result.total} rows, columns ${run.result.columns.join(", ")}` : "(none)"}`
      );
      throw error;
    }
  });
});
