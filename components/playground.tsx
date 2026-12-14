"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { ReportView } from "@/components/report";
import { AgentError, askOverHttp, runAgent, type TraceItem } from "@/lib/agent";
import type { CompiledAutocomplete } from "@/lib/ghost-typer/autocomplete";
import { FARMSTAND_TABLES, MAX_QUESTION_CHARS } from "@/lib/farmstand";
import { usableAnswer } from "@/lib/report";
import { runSql, startEngine, type QueryResult } from "@/lib/sql-engine";

// The 10.7 MB browser build, pinned to one commit so it always matches the
// vendored runtime in lib/ghost-typer.
const MODEL_URL =
  "https://huggingface.co/tmickleydoyle/ghost-typer-web/resolve/c90e10f72699f4ef53bdab55ecfd77dff4d1d6f2/model.bin";
const MODEL_BYTES = 10_688_120;

// Questions the model completes well; a click types one out, guesses and all.
// Their SQL is built in, so they run instantly, for free, and without an API key.
const EXAMPLES = [
  {
    label: "orders per customer",
    question: "what is the total number of orders for each customer",
    sql: `SELECT c.name AS customer, COUNT(o.id) AS orders
FROM customers c
JOIN orders o ON o.customer_id = c.id
GROUP BY c.id
ORDER BY orders DESC
LIMIT 12;`,
  },
  {
    label: "average price by category",
    question: "what is the average price of the products in each category",
    sql: `SELECT category, ROUND(AVG(price), 2) AS average_price
FROM products
GROUP BY category
ORDER BY average_price DESC;`,
  },
  {
    label: "sales by month",
    question: "can you show me the total sales for each month",
    sql: `SELECT substr(o.ordered_on, 1, 7) AS month,
       ROUND(SUM(i.quantity * i.unit_price), 2) AS total_sales
FROM orders o
JOIN order_items i ON i.order_id = o.id
GROUP BY month
ORDER BY month;`,
  },
];

const normalize = (question: string) => question.trim().replace(/\s+/g, " ").toLowerCase();
const builtInSql = (question: string) => EXAMPLES.find((e) => e.question === normalize(question))?.sql;

type Load =
  | { state: "idle" }
  | { state: "loading"; progress: number }
  | { state: "ready"; summary: string }
  | { state: "failed" };

// What the model says about the text so far: its ghost text when it is
// confident, or the guess it kept to itself when it isn't.
type Hint = { ghost: string; prob: number; guess: string; guessProb: number; ms: number };

// One question's trip: the tool calls made along the way, then what came of them.
type Run = {
  id: number;
  question: string;
  state: "working" | "done" | "failed" | "slow-down" | "stopped";
  trace: TraceItem[];
  /** The analyst's own sentence, when it gave a usable one. */
  answer?: string;
  /** The rows behind the answer, and the query that produced them. */
  sql?: string;
  result?: QueryResult;
  note?: string;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// The uneven gap between a person's keystrokes.
const keystrokePause = () => sleep(30 + Math.random() * 45);
const percent = (p: number) => `${Math.round(p * 100)}%`;

async function fetchModel(onProgress: (fraction: number) => void): Promise<ArrayBuffer> {
  // Keep the model across visits; the download URL redirects to a signed
  // address, so the browser's own HTTP cache never reuses it.
  const cache = "caches" in window ? await caches.open("ghost-typer").catch(() => null) : null;
  const cached = await cache?.match(MODEL_URL);
  if (cached) return cached.arrayBuffer();

  const res = await fetch(MODEL_URL);
  if (!res.ok || !res.body) throw new Error(`Model download failed: ${res.status}`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(Math.min(received / MODEL_BYTES, 1));
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  cache?.put(MODEL_URL, new Response(bytes)).catch(() => {});
  return bytes.buffer;
}

function describe(model: CompiledAutocomplete, text: string): Hint | null {
  if (!text) return null;
  const start = performance.now();
  const { ghost, prob, steps } = model.suggest(text);
  const ms = performance.now() - start;
  const first = steps.findIndex((step) => step.text);
  if (first < 0) return { ghost, prob, guess: "", guessProb: 0, ms };
  const rest = steps
    .slice(0, first + 1)
    .map((step) => step.text)
    .join("");
  // Show the guess as a whole word: what was typed of it plus the rest.
  const partial = rest.startsWith(" ") ? "" : (/\S+$/.exec(text)?.[0] ?? "");
  return { ghost, prob, guess: partial + rest.trim(), guessProb: steps[first].prob, ms };
}

export function Playground({ agentEnabled }: { agentEnabled: boolean }) {
  const [load, setLoad] = useState<Load>({ state: "idle" });
  const [value, setValue] = useState("");
  const [hint, setHint] = useState<Hint | null>(null);
  const [accepted, setAccepted] = useState("");
  const [counts, setCounts] = useState({ typed: 0, saved: 0 });
  const [focused, setFocused] = useState(false);
  const [runs, setRuns] = useState<Run[]>([]);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const modelRef = useRef<CompiledAutocomplete | null>(null);
  const loadingRef = useRef<Promise<CompiledAutocomplete | null> | null>(null);
  const valueRef = useRef("");
  const playRef = useRef(0);
  // What was asked before, newest last: Up and Down walk through it, as in a shell.
  const historyRef = useRef<{ asked: string[]; at: number }>({ asked: [], at: 0 });
  // The run in progress, so Escape can stop it.
  const stopRef = useRef<AbortController | null>(null);
  const acceptedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const runIdRef = useRef(0);

  const ensureModel = useCallback(() => {
    loadingRef.current ??= (async () => {
      try {
        setLoad({ state: "loading", progress: 0 });
        const started = performance.now();
        const [{ CompiledAutocomplete }, buffer] = await Promise.all([
          import("@/lib/ghost-typer/autocomplete"),
          fetchModel((progress) => setLoad({ state: "loading", progress })),
        ]);
        const model = await CompiledAutocomplete.load(buffer);
        modelRef.current = model;
        const words = model.vocab.length.toLocaleString("en-US");
        const ms = Math.round(performance.now() - started);
        setLoad({ state: "ready", summary: `${(model.bytes / 1e6).toFixed(1)} MB, ${words} words, loaded in ${ms} ms` });
        if (valueRef.current) setHint(describe(model, valueRef.current));
        return model;
      } catch {
        setLoad({ state: "failed" });
        return null;
      }
    })();
    return loadingRef.current;
  }, []);

  // Start the download shortly before the playground scrolls into view, so it
  // is ready when the reader arrives. On a data-saver connection, wait until
  // they actually reach for it.
  useEffect(() => {
    const root = rootRef.current;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!root || connection?.saveData) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        ensureModel();
      },
      { rootMargin: "800px 0px" }
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [ensureModel]);

  const show = (text: string, justAccepted = "") => {
    valueRef.current = text;
    setValue(text);
    setAccepted(justAccepted);
    // The highlight on a taken guess is a flash, not a permanent mark.
    clearTimeout(acceptedTimer.current);
    if (justAccepted) acceptedTimer.current = setTimeout(() => setAccepted(""), 700);
    setHint(modelRef.current ? describe(modelRef.current, text) : null);
  };

  const accept = () => {
    if (!hint?.ghost) return;
    playRef.current += 1;
    // One key instead of typing the ghost text out.
    setCounts((c) => ({ typed: c.typed + 1, saved: c.saved + hint.ghost.length - 1 }));
    show(valueRef.current + hint.ghost, hint.ghost);
  };

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    playRef.current += 1; // typing takes over from a running example
    const text = event.target.value.replace(/\n/g, " ");
    const added = text.length - valueRef.current.length;
    if (added > 0) setCounts((c) => ({ ...c, typed: c.typed + added }));
    show(text);
  };

  // Type an example the way a person would, taking the model's guess whenever
  // it matches what comes next.
  const play = async (question: string) => {
    const turn = (playRef.current += 1);
    inputRef.current?.focus({ preventScroll: true });
    const model = await ensureModel();
    if (playRef.current !== turn) return;
    if (!model || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      show(question);
      return;
    }
    let text = "";
    show(text);
    while (text.length < question.length) {
      const { ghost } = model.suggest(text);
      if (ghost && question.startsWith(text + ghost)) {
        await sleep(420);
        if (playRef.current !== turn) return;
        text += ghost;
        setCounts((c) => ({ typed: c.typed + 1, saved: c.saved + ghost.length - 1 }));
        show(text, ghost);
        await sleep(260);
      } else {
        text += question[text.length];
        setCounts((c) => ({ ...c, typed: c.typed + 1 }));
        show(text);
        await keystrokePause();
      }
      if (playRef.current !== turn) return;
    }
  };

  const busy = runs.some((run) => run.state === "working");

  // Question in, small report out. With a model configured, the analyst in
  // lib/agent.ts works it out with tools, and each tool call is shown as it
  // happens. The examples also carry their own SQL, so they still run when no
  // model is available.
  const answer = async () => {
    const question = valueRef.current.trim();
    const builtIn = builtInSql(question);
    if (!question || (!builtIn && !agentEnabled) || busy) return;
    playRef.current += 1;
    const id = (runIdRef.current += 1);
    const update = (change: Partial<Run>) =>
      setRuns((all) => all.map((run) => (run.id === id ? { ...run, ...change } : run)));
    // The last finished answer goes along, so a follow-up ("who placed them?") makes sense.
    const last = runs.findLast((run) => run.state === "done" && (run.sql || run.answer));
    const previous = last && { question: last.question, sql: last.sql, answer: last.answer };
    setRuns((all) => [...all.slice(-1), { id, question, state: "working", trace: [] }]);
    historyRef.current.asked = [...historyRef.current.asked.filter((q) => q !== question), question].slice(-20);
    historyRef.current.at = historyRef.current.asked.length;
    show("");
    // Load the database while the model reads the question, so neither waits on the other.
    startEngine().catch(() => {});
    const finish = (change: Partial<Run>) => {
      update({ ...change, state: "done" });
      inputRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };

    if (agentEnabled) {
      try {
        stopRef.current = new AbortController();
        const done = await runAgent(
          question,
          { askModel: askOverHttp, runSql },
          { onTrace: (trace) => update({ trace }), previous, signal: stopRef.current.signal }
        );
        return finish({
          answer: usableAnswer(done.answer),
          sql: done.sql,
          result: done.result,
          note: `${done.modelTurns} turns of the model, ${(done.ms / 1000).toFixed(1)} s in all`,
        });
      } catch (error) {
        if (error instanceof AgentError && error.reason === "stopped") return update({ state: "stopped" });
        if (error instanceof AgentError && error.reason === "slow-down") return update({ state: "slow-down" });
        if (!builtIn) return update({ state: "failed" });
      }
    }

    const step: TraceItem = { id: "built-in", call: "run_sql", sql: builtIn, state: "running", summary: "" };
    update({ trace: [step] });
    try {
      const result = await runSql(builtIn ?? "");
      const ms = result.ms < 10 ? result.ms.toFixed(1) : Math.round(result.ms);
      finish({ trace: [{ ...step, state: "done", summary: `${result.total} rows in ${ms} ms` }], sql: builtIn, result });
    } catch (error) {
      finish({ trace: [{ ...step, state: "failed", summary: (error as Error).message }] });
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const atEnd = event.currentTarget.selectionStart === value.length;
    if (hint?.ghost && (event.key === "Tab" || (event.key === "ArrowRight" && atEnd))) {
      event.preventDefault();
      accept();
    } else if (event.key === "Enter") {
      event.preventDefault();
      answer();
    } else if (event.key === "Escape") {
      playRef.current += 1;
      if (busy) stopRef.current?.abort();
      else show("");
    } else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !value.includes("\n")) {
      // Up and Down recall earlier questions, but only from an empty prompt or
      // one that is already showing a recalled question, so typing isn't lost.
      const history = historyRef.current;
      if (!history.asked.length || (value && value !== history.asked[history.at])) return;
      event.preventDefault();
      history.at = Math.max(0, Math.min(history.asked.length, history.at + (event.key === "ArrowUp" ? -1 : 1)));
      playRef.current += 1;
      show(history.asked[history.at] ?? "");
    }
  };

  const placeholder =
    load.state === "loading"
      ? `loading ghost-typer ${percent(load.progress)}`
      : load.state === "failed"
        ? "ghost-typer didn't load. Reload the page to try again."
        : "type a question";

  let status = "";
  if (load.state === "loading") status = `downloading the model, ${percent(load.progress)} of 10.7 MB`;
  else if (load.state === "ready" && !value) status = `ready: ${load.summary}`;
  else if (hint?.ghost) status = `${percent(hint.prob)} sure, ${hint.ms.toFixed(1)} ms`;
  else if (hint?.guess) status = `quiet: best guess "${hint.guess}" is only ${percent(hint.guessProb)}`;
  else if (hint) status = "quiet: no guess";

  const total = counts.typed + counts.saved;
  const head = accepted ? value.slice(0, value.length - accepted.length) : value;
  const canAnswer = Boolean(value.trim()) && !busy && (agentEnabled || Boolean(builtInSql(value)));

  return (
    <div ref={rootRef}>
      <p className="leading-relaxed">
        This is ghost-typer, running in your browser tab. Type a question for the farm stand&apos;s
        database: the gray text is its guess, and it only guesses when it&apos;s confident.{" "}
        <span className="text-term-strong">Tab</span> takes the guess.{" "}
        {agentEnabled ? (
          <>
            <span className="text-term-strong">Enter</span> hands your question to a bigger model
            with three tools. It looks at the tables, writes SQL, runs it right here on made-up
            data, and reports back. Each tool call prints as it happens.
          </>
        ) : (
          <>
            Pick an example and press <span className="text-term-strong">Enter</span>: its SQL runs
            right here on made-up data and you get a small report.
          </>
        )}
      </p>

      <details className="mt-3">
        <summary className="cursor-pointer text-term-link underline-offset-4 hover:underline">
          farmstand.db: {FARMSTAND_TABLES.length} tables
        </summary>
        <div className="mt-2 space-y-1 border-l-2 border-term-border pl-2 sm:pl-4">
          {FARMSTAND_TABLES.map((table) => (
            <div key={table.name}>
              <span className="text-term-accent">{table.name}</span>
              <span className="text-term-muted"> ({table.columns})</span>
            </div>
          ))}
        </div>
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-term-muted">watch it type:</span>
        {EXAMPLES.map((example) => (
          <button
            key={example.label}
            type="button"
            onClick={() => play(example.question)}
            className="text-term-link underline-offset-4 transition-colors hover:text-term-accent hover:underline"
          >
            [{example.label}]
          </button>
        ))}
      </div>

      {runs.length > 0 && (
        <div className="mt-4 space-y-4 text-base" aria-live="polite">
          {runs.map((run) => (
            <div key={run.id}>
              <div className="leading-relaxed">
                <span className="text-term-prompt">farmstand.db&gt;</span>{" "}
                <span className="text-term-muted">{run.question}</span>
              </div>

              {run.trace.map((step) => (
                <div key={step.id} className="mt-1 leading-relaxed">
                  <span className="text-term-faint" aria-hidden="true">
                    →{" "}
                  </span>
                  <span className="text-term-accent">{step.call}</span>{" "}
                  <span
                    className={
                      step.state === "running"
                        ? "animate-pulse text-term-muted"
                        : step.state === "failed"
                          ? "text-term-strong"
                          : "text-term-muted"
                    }
                  >
                    {step.state === "running" ? "running..." : step.summary}
                  </span>
                  {step.sql && (
                    <pre className="whitespace-pre-wrap break-words pl-[2ch] font-mono text-term-strong [font-variant-ligatures:none]">
                      {step.sql}
                    </pre>
                  )}
                </div>
              ))}

              {run.state === "working" && !run.trace.some((step) => step.state === "running") && (
                <p className="mt-1 animate-pulse text-term-muted">thinking...</p>
              )}
              {run.state === "failed" && (
                <p className="mt-1 leading-relaxed text-term-muted">
                  The analyst didn&apos;t answer. Press <span className="text-term-strong">↑</span> then{" "}
                  <span className="text-term-strong">Enter</span> to ask again; the autocomplete and the
                  examples work either way.
                </p>
              )}
              {run.state === "stopped" && <p className="mt-1 text-term-muted">Stopped.</p>}
              {run.state === "slow-down" && (
                <p className="mt-1 leading-relaxed text-term-muted">
                  That&apos;s a lot of questions. Give it a minute and ask again.
                </p>
              )}
              {run.state === "done" &&
                (run.result ? (
                  <ReportView result={run.result} answer={run.answer} note={run.note} />
                ) : (
                  <p className="mt-2 leading-relaxed text-term-strong">
                    {run.answer ?? "It couldn't settle on an answer. Try asking it another way."}
                  </p>
                ))}
            </div>
          ))}
        </div>
      )}

      {/* 16px text here: iOS zooms the page when a smaller input takes focus. */}
      <div
        className="mt-4 flex cursor-text items-start gap-[1ch] text-base leading-relaxed"
        onClick={() => inputRef.current?.focus()}
      >
        <span className="whitespace-nowrap text-term-prompt">farmstand.db&gt;</span>
        <div className="relative min-w-0 flex-1">
          {/* This layer sets the height and draws what a textarea can't:
              the ghost text, the idle cursor and the gray prompt. */}
          <div className="whitespace-pre-wrap break-words" aria-hidden="true">
            {value ? (
              <>
                <span className="invisible">{head}</span>
                {accepted && <span className="rounded-sm bg-term-chrome text-transparent">{accepted}</span>}
                <span className="text-term-faint">{hint?.ghost}</span>
              </>
            ) : (
              <>
                {/* The idle cursor sits on the first letter, as a terminal's block
                    cursor does, so typing starts exactly where the gray text does. */}
                {!focused && <span className="term-cursor absolute left-0 top-1 !ml-0 opacity-60" />}
                <span className="text-term-faint">{placeholder}</span>
              </>
            )}
            {"\u200b"}
          </div>
          <textarea
            ref={inputRef}
            rows={1}
            value={value}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onFocus={() => {
              setFocused(true);
              ensureModel();
            }}
            onBlur={() => setFocused(false)}
            maxLength={MAX_QUESTION_CHARS}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            enterKeyHint={agentEnabled ? "send" : "done"}
            aria-label="Type a question for the farm stand database"
            aria-describedby="playground-status"
            className="absolute inset-0 h-full w-full resize-none overflow-hidden whitespace-pre-wrap break-words bg-transparent text-term-strong caret-term-prompt outline-none"
          />
        </div>
      </div>

      <div className="mt-2 flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-term-muted sm:text-sm">
        {hint?.ghost && (
          <button
            type="button"
            // Keep the focus (and a phone's keyboard) in the input.
            onMouseDown={(event) => event.preventDefault()}
            onClick={accept}
            className="rounded border border-term-border px-1.5 text-term-strong transition-colors hover:border-term-accent hover:text-term-accent"
          >
            tab ⇥
          </button>
        )}
        <span id="playground-status">{status}</span>
        {total > 0 && (
          <span>
            saved {counts.saved} of {total} keystrokes ({percent(counts.saved / total)})
          </span>
        )}
        {canAnswer && <span>enter ↵ to ask</span>}
        {busy && agentEnabled && <span>esc to stop</span>}
      </div>
    </div>
  );
}
